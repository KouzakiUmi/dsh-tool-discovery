#!/usr/bin/env node
// 离线宿主核心工具扫描器 —— 对照「已核验的核心 composition 清单」流程自动取证。
//
// 数据源 = 安装根（解包的 app 目录，含 cordis.patch.yml / presets/*.patch.yml）。
// 扫描规则：
//   1. 递归发现 node_modules 下所有 cordis.patch.yml / presets/*.patch.yml
//      （跳过 */skills/ 目录：那些是技能模板，不是运行时 composition）；
//   2. YAML 里的 `!!js` 求值只处理 `disabled:` 行的少数已知形态：
//      `process.platform === 'win32'` / `!== 'win32'` / 字面 'win32' / 'linux' 等；
//      其它 `!!js` 标量替换为占位字符串并计入 warnings，不执行宿主代码；
//   3. 插件按 name 解析成包路径（@deepseek-ai/* 视作 core，其余标记 nonCore）。
//      在包的 lib/ 下找工具名：
//        - `ctx.tools.register(defineTool({ name: 'x' ... }))` 字面名；
//        - `name: toolName` + `toolName: z.string()...default("x")` 配置驱动名
//          （按每条声明的 config.toolName 覆盖默认值，如 subagent/subagent_fork；
//          兼容 z.string().min(1).default(...) 等链式校验）；
//        - `name: <常量>` 尝试同文件常量解析；
//        - `ctx.tools.register({...deployment, execute})` 等动态展开计入 warnings；
//   4. 输出 schemaVersion=1 清单（check-core-tools.mjs 可直接消费），
//      标记 complete=false，供人工核验；扫描器只生成候选，不写入基线。
//
// 用法：
//   node scripts/scan-core-tools.mjs --root <安装根> [--out <清单.json>]
//   node scripts/scan-core-tools.mjs --root <安装根> --include-external
import { readFileSync, readdirSync, statSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CORE_TOOL_NAMES } from '../plugin/domain/core-tools.mjs';

const CORE_PREFIX = '@deepseek-ai/';

const PATCH_BASENAMES = new Set(['cordis.patch.yml']);
const VERSION = /^\d+\.\d+\.\d+(?:-[a-z\d.-]+)?(?:\+[a-z\d.-]+)?$/i;

function inside(root, path) {
  const dist = relative(root, path);
  return !isAbsolute(dist) && dist !== '..' && !dist.startsWith('..' + sep);
}

function containedPath(root, path, type) {
  if (!inside(root, path)) return null;
  try {
    const real = realpathSync(path);
    if (!inside(root, real)) return null;
    const stat = statSync(real);
    return (type === 'file' ? stat.isFile() : stat.isDirectory()) ? real : null;
  } catch { return null; }
}

export function discoverPatchFiles(root) {
  const found = [];
  const visit = (dir, segments) => {
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const parts = [...segments, entry.name];
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'skills') continue;
        if (entry.name === 'node_modules' || segments[0] === 'node_modules' || entry.name === 'presets') {
          visit(path, parts);
        }
      } else if (entry.isFile() && (PATCH_BASENAMES.has(entry.name)
        || (segments.at(-1) === 'presets' && entry.name.endsWith('.patch.yml')))) {
        if (containedPath(root, path, 'file')) found.push(parts.join('/'));
      }
    }
  };
  visit(root, []);
  return found.sort();
}

// --------------------------------------------------------------- !!js 求值

const PLATFORM_EXPR = /process\.platform\s*([!=]==?)\s*'win32'|process\.platform\s*([!=]==?)\s*"win32"/;

/**
 * 预处理 `!!js`：只把 disabled: 后面的已知平台/真值表达式折叠成布尔；
 * 其余 !!js 标量一律替换为占位字符串 "<expr:…>"。
 * @param {string} text
 * @returns {string}
 */
export function preProcessJsTags(text) {
  return text.split('\n').map((line) => {
    const m = line.match(/^(.*?:)\s*!!js\s*(.*)$/);
    if (!m) return line;
    const [, head, expr] = m;
    const trimmed = expr.trim();
    const bare = trimmed.replace(/^['"](.*)['"]$/, '$1');
    // 平台条件：不按本机平台折叠——基线是跨平台并集，这类声明按"条件启用"保留。
    if (PLATFORM_EXPR.test(bare)) {
      return `${head} "<js>${bare.replace(/"/g, '\\"')}</js>"`;
    }
    if (/^['"]?(true|false)['"]?$/.test(bare)) {
      return `${head} ${bare === 'true' || bare === '"true"' || bare === "'true'"}`;
    }
    if (bare === "''" || bare === '""') return `${head} false`;
    // 未知表达式：保留为字符串占位，解析后由调用侧决定含/不含
    return `${head} "<js>${bare.replace(/"/g, '\\"')}</js>"`;
  }).map((line) => {
    // `- !!js expr` 列表项：同样折叠成占位字符串
    const m = line.match(/^(\s*-\s*)!!js\s*(.*)$/);
    return m ? `${m[1]}"<js>${m[2].trim().replace(/"/g, '\\"')}</js>"` : line;
  }).join('\n');
}

// ------------------------------------------------------- patch 声明提取

export function extractDeclarations(text, patchRel, yaml) {
  const warnings = [];
  let doc;
  try {
    doc = yaml.parse(text, { uniqueKeys: false, strict: false });
  } catch {
    return { decls: [], warnings: [patchRel + ': YAML 解析失败'] };
  }
  if (!Array.isArray(doc)) return { decls: [], warnings: [patchRel + ': 顶层不是列表'] };
  const decls = [];
  const visit = (node) => {
    if (!node || typeof node !== 'object' || node.disabled === true) return;
    if (node.disabled !== undefined && typeof node.disabled !== 'boolean') {
      warnings.push(patchRel + ': 存在需要核验的条件禁用声明');
    }
    if (Array.isArray(node.insert)) {
      node.insert.forEach(visit);
      return;
    }
    if (typeof node.name === 'string') {
      const toolName = typeof node.config?.toolName === 'string' && /^[a-z][a-z0-9_]*$/.test(node.config.toolName)
        ? node.config.toolName : null;
      decls.push({ name: node.name, toolName, patch: patchRel });
    }
    if (Array.isArray(node.config)) node.config.forEach(visit);
  };
  doc.forEach(visit);
  return { decls, warnings: [...new Set(warnings)] };
}

// --------------------------------------------------------- 包级工具名提取

const TOOL_NAME_RE = /ctx\.tools\.register\s*\(\s*(?:defineTool\s*\(\s*)?\{[^}]*?\bname:\s*["']([a-z][a-z0-9_]*)["']/gs;
const DEFINE_TOOL_NAME_RE = /\bname:\s*["']([a-z][a-z0-9_]*)["']/;
const TOOL_NAME_VAR_RE = /\bname:\s*toolName\b/;
const ZOD_TOOL_NAME_RE = /toolName\s*:\s*z\.string\(\)[^,\n]*?\.default\(['"]([a-z][a-z0-9_]*)['"]\)/g;
const CONST_NAME_RE = /\bname:\s*([A-Z_]+)\b/;
const REGISTER_DYNAMIC_RE = /tools\.register\s*\(\s*\{[^}]*\.\.\./;

/**
 * @param {string} js 源文件内容
 * @param {string} declToolName 声明 config.toolName（若有）
 * @returns {{ names: string[]; unresolved: string[] }}
 */
export function extractToolNames(js, declToolName) {
  const names = new Set();
  const unresolved = [];
  for (const m of js.matchAll(TOOL_NAME_RE)) names.add(m[1]);
  // defineTool 单独调用（可能在函数内）
  for (const m of js.matchAll(/defineTool\s*\(\s*\{/g)) {
    const block = js.slice(m.index, m.index + 4000);
    const lm = block.match(DEFINE_TOOL_NAME_RE);
    if (lm) names.add(lm[1]);
    else if (TOOL_NAME_VAR_RE.test(block)) names.add(declToolName ?? extractZodDefault(js) ?? '<unresolved:toolName>');
    else {
      const cm = block.match(CONST_NAME_RE);
      if (cm) {
        const cv = resolveConst(js, cm[1]);
        if (cv) names.add(cv); else unresolved.push(`name:${cm[1]} unresolved`);
      }
    }
  }
  for (const m of js.matchAll(ZOD_TOOL_NAME_RE)) {
    if (declToolName && declToolName !== '<unresolved:toolName>') names.add(declToolName);
    else names.add(m[1]);
  }
  // zod default 已解析出名字时去掉占位标记
  if (names.size > 1 || (names.size === 1 && !names.has('<unresolved:toolName>'))) {
    names.delete('<unresolved:toolName>');
  }
  // 动态 spread 注册
  if (REGISTER_DYNAMIC_RE.test(js)) unresolved.push('dynamic spread register');
  return { names: [...names], unresolved };
}

function extractZodDefault(block) {
  const m = block.matchAll(ZOD_TOOL_NAME_RE).next().value;
  return m ? m[1] : null;
}

function resolveConst(js, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*['"]([a-z][a-z0-9_]*)['"]`);
  const m = js.match(re);
  return m ? m[1] : null;
}

// ------------------------------------------------------------------ 包解析

/**
 * 包名 → 包目录 + 入口文件候选。
 * @param {string} root
 * @param {string} name 包名或 `pkg/sub` 形式
 * @returns {{ dir: string; pkgName: string; entryRel: string[] } | null}
 */
export function resolvePackage(root, name) {
  const spec = splitPkgName(name);
  if (!spec) return null;
  const { pkgName, sub: subpath } = spec;
  const dir = containedPath(root, join(root, 'node_modules', pkgName), 'directory');
  if (!dir) return null;
  const pkg = readPackage(dir, join(dir, 'package.json'));
  if (pkg?.name !== pkgName) return null;
  const candidates = [];
  if (subpath) {
    const key = `./${subpath}`;
    const e = pkg.exports?.[key];
    const candidatesFromExport = (exp) => {
      if (typeof exp === 'string') candidates.push(exp);
      else if (exp && typeof exp === 'object') {
        const ordered = [exp.default, exp.node, exp.import, exp.require, exp.types];
        for (const v of ordered) if (typeof v === 'string') candidates.push(v);
      }
    };
    candidatesFromExport(e);
    // 无 export 映射时的常见物理路径
    candidates.push(`lib/${subpath}.js`, `lib/${subpath}/index.js`);
  } else {
    const main = pkg.exports?.['.'] ?? pkg.main;
    if (typeof main === 'string') candidates.push(main);
    else if (main && typeof main === 'object') {
      for (const v of [main.default, main.node, main.import, main.require]) {
        if (typeof v === 'string') candidates.push(v);
      }
    }
    candidates.push('lib/index.js', 'index.js');
  }
  const entryRel = [];
  const seen = new Set();
  for (const rel of candidates) {
    const clean = rel.replace(/^\.\//, '');
    if (isAbsolute(clean) || !clean.endsWith('.js')) continue;
    const path = containedPath(dir, resolve(dir, clean), 'file');
    if (!path) continue;
    const normalized = relative(dir, path).split(sep).join('/');
    if (!seen.has(normalized)) {
      seen.add(normalized);
      entryRel.push(normalized);
    }
  }
  return { dir, pkgName, version: typeof pkg.version === 'string' && VERSION.test(pkg.version) ? pkg.version : null, entryRel };
}

// ------------------------------------------------------------------- 扫描

/**
 * @param {string} root
 * @param {{parse(text: string, options?: object): unknown}} yaml
 * @param {{ includeExternal?: boolean }} [opts]
 * @returns {{
 *   schemaVersion: 1,
 *   core: { package: '@deepseek-ai/dsh'; version: string },
 *   composition: string,
 *   complete: boolean,
 *   tools: { name:string; source:{package:string;version:string;kind:'preset'|'dynamic';evidence:string} }[],
 *   nonCore: { name:string; source:any }[],
 *   warnings: string[],
 *   patchFiles: string[]
 * }}
 */
export function scanRoot(root, yaml, { includeExternal = false } = {}) {
  root = realpathSync(root);
  const patchFiles = discoverPatchFiles(root);
  if (!patchFiles.length) throw new Error('未发现可读取的 patch 文件');

  const warnings = [];
  const coreMap = new Map();   // toolName -> { package, version, evidence }
  const nonCoreMap = new Map();

  // 读核心包版本（清单契约要求）
  const dshPkg = resolvePackage(root, '@deepseek-ai/dsh');
  if (!dshPkg?.version) throw new Error('安装根缺少可核验的 @deepseek-ai/dsh 版本');
  const coreVersion = dshPkg.version;

  // 按包聚合声明：同一包可能被多个 patch/子声明引用（toolName 不同）
  /** @type {Map<string, { decls: Decl[] }>} */
  const byPkg = new Map();

  for (const rel of patchFiles) {
    const full = containedPath(root, join(root, rel), 'file');
    if (!full) continue;
    const text = preProcessJsTags(readFileSync(full, 'utf8'));
    const { decls, warnings: w } = extractDeclarations(text, rel, yaml);
    warnings.push(...w);
    for (const d of decls) {
      if (!splitPkgName(d.name)) continue;
      const bucket = byPkg.get(d.name) ?? [];
      bucket.push(d);
      byPkg.set(d.name, bucket);
    }
  }

  for (const [declared, decls] of byPkg) {
    const { pkgName } = splitPkgName(declared);
    const isCore = pkgName.startsWith(CORE_PREFIX);
    if (!isCore && !includeExternal) {
      // 非核心包工具不进入基线清单，只报告
      continue;
    }
    const resolved = resolvePackage(root, declared);
    if (!resolved?.version) {
      warnings.push(`无法解析包 ${pkgName}`);
      continue;
    }
    const { version } = resolved;
    const fileSet = new Set(resolved.entryRel);
    // 追加 lib/types/*.js —— 部分包（plugin-manager）把 tools 放这里
    for (const extra of ['types/tools.js', 'tools.js']) {
      const rel = `lib/${extra}`;
      if (containedPath(resolved.dir, join(resolved.dir, rel), 'file')) fileSet.add(rel);
    }
    // 若入口找不到任何文件，退到 lib 顶层
    if (!fileSet.size) {
      const libDir = containedPath(resolved.dir, join(resolved.dir, 'lib'), 'directory');
      if (libDir) {
        for (const f of readdirSync(libDir)) if (f.endsWith('.js')) fileSet.add(`lib/${f}`);
      }
    }
    if (!fileSet.size) {
      warnings.push(`包 ${pkgName} 找不到可扫描的入口文件`);
      continue;
    }
    for (const decl of decls) {
      for (const rel of fileSet) {
        const full = containedPath(resolved.dir, join(resolved.dir, rel), 'file');
        if (!full) continue;
        const js = readFileSync(full, 'utf8');
        const { names, unresolved } = extractToolNames(js, decl.toolName);
        for (const name of names) {
          if (name === '<unresolved:toolName>') continue;
          const evidence = `${decl.patch} → ${rel}`;
          const target = isCore ? coreMap : nonCoreMap;
          const prev = target.get(name);
          if (!prev) target.set(name, { package: pkgName, version, evidence });
          else if (prev.package !== pkgName) warnings.push(`同名候选需核验：${name}（${prev.package}, ${pkgName}）`);
        }
        for (const u of unresolved) {
          warnings.push(`${pkgName} ${rel}: ${u}`);
        }
      }
    }
  }

  const tools = [...coreMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, v]) => ({
      name,
      source: { package: v.package, version: v.version, kind: 'preset', evidence: v.evidence },
    }));
  const nonCore = includeExternal
    ? [...nonCoreMap.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, v]) => ({ name, source: v }))
    : [];

  const patchList = patchFiles.length > 8
    ? `${patchFiles.length} patch files`
    : patchFiles.join(', ');
  const composition = `union:${patchList}`;

  return {
    schemaVersion: 1,
    core: { package: '@deepseek-ai/dsh', version: coreVersion },
    composition,
    complete: false,
    tools,
    nonCore,
    warnings: [...new Set(warnings)],
    patchFiles,
  };
}

function splitPkgName(name) {
  const matched = /^(?:(@[a-z\d_.-]+)\/)?([a-z\d][a-z\d_.-]*)(?:\/([a-z\d_.-]+(?:\/[a-z\d_.-]+)*))?$/.exec(name);
  if (!matched || matched[3]?.split('/').some(part => part === '.' || part === '..')) return null;
  return { pkgName: [matched[1], matched[2]].filter(Boolean).join('/'), sub: matched[3] ?? '' };
}

function readPackage(root, file) {
  const path = containedPath(root, file, 'file');
  if (!path) return null;
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return null; }
}

export async function main(argv) {
  const usage = () => {
    console.error('用法：node scripts/scan-core-tools.mjs --root <已核验的解包安装根> [--out <候选清单.json>] [--include-external]');
    return 2;
  };
  const options = new Map();
  let includeExternal = false;
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--include-external') { includeExternal = true; continue; }
    if (!['--root', '--out'].includes(flag) || options.has(flag) || !argv[i + 1] || argv[i + 1].startsWith('--')) return usage();
    options.set(flag, argv[++i]);
  }
  if (!options.has('--root')) return usage();
  let yaml;
  try { yaml = await import('yaml'); } catch {
    console.error('无法加载项目开发依赖 yaml，请先安装本项目开发依赖');
    return 2;
  }
  let inventory;
  try {
    const root = realpathSync(resolve(options.get('--root')));
    inventory = scanRoot(root, yaml, { includeExternal });
    if (options.has('--out')) {
      const requested = resolve(options.get('--out'));
      const out = join(realpathSync(dirname(requested)), basename(requested));
      if (inside(root, out)) {
        console.error('请在安装根目录之外创建新的候选报告');
        return 2;
      }
      writeFileSync(out, JSON.stringify(inventory, null, 2) + '\n', { flag: 'wx' });
    }
  } catch {
    console.error('无法生成候选清单，请检查安装根、核心 manifest 和输出路径');
    return 2;
  }
  const found = new Set(inventory.tools.map(tool => tool.name));
  const baseline = new Set(CORE_TOOL_NAMES);
  const diff = {
    missingFromBaseline: [...found].filter(name => !baseline.has(name)).sort(),
    absentFromComposition: [...baseline].filter(name => !found.has(name)).sort(),
  };
  console.log(JSON.stringify({ core: inventory.core, composition: inventory.composition, diff, warnings: inventory.warnings }, null, 2));
  return diff.missingFromBaseline.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
