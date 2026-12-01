// 跟版扫描器（scripts/scan-core-tools.mjs）的纯函数契约。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  preProcessJsTags,
  extractDeclarations,
  extractToolNames,
  scanRoot,
  main,
} from '../../../scripts/scan-core-tools.mjs';

const yaml = { parse: JSON.parse };

test('SC1: preProcessJsTags 平台表达式折叠为条件占位，不按本机平台求值', () => {
  const out = preProcessJsTags("            disabled: !!js process.platform === 'win32'\n");
  assert.match(out, /<js>process\.platform === 'win32'<\/js>/);
});

test('SC2: preProcessJsTags 字面 true/false 折叠为布尔', () => {
  assert.match(preProcessJsTags('disabled: !!js "true"\n'), /disabled:\s*true/);
  assert.match(preProcessJsTags('disabled: !!js "false"\n'), /disabled:\s*false/);
});

test('SC3: preProcessJsTags 未知表达式与 - !!js 列表项折叠为占位字符串', () => {
  const out = preProcessJsTags("  disabled: !!js \"!ctx.get('profileContext')\"\n      - !!js process.env.X\n");
  assert.match(out, /<js>!ctx\.get\('profileContext'\)<\/js>/);
  assert.match(out, /- "<js>process\.env\.X<\/js>"/);
});

test('SC4: extracts nested declarations and excludes an unconditionally disabled branch', () => {
  const patch = [{ insert: [
    { name: '@deepseek-ai/dsh-tool-a' },
    { name: 'cordis:group', config: [
      { name: '@deepseek-ai/dsh-tool-b', config: { toolName: 'subagent_fork' } },
      { name: '@deepseek-ai/dsh-tool-c', disabled: '<js>opaque expression</js>' },
    ] },
    { name: 'cordis:group', disabled: true, config: [{ name: '@deepseek-ai/dsh-hidden' }] },
  ] }];
  const { decls, warnings } = extractDeclarations(JSON.stringify(patch), 'fixture.patch.yml', yaml);
  const byName = new Map(decls.map(d => [d.name, d]));
  assert.ok(byName.has('@deepseek-ai/dsh-tool-a'));
  assert.equal(byName.get('@deepseek-ai/dsh-tool-b').toolName, 'subagent_fork');
  assert.ok(byName.has('@deepseek-ai/dsh-tool-c'));
  assert.equal(byName.has('@deepseek-ai/dsh-hidden'), false);
  assert.deepEqual(warnings, ['fixture.patch.yml: 存在需要核验的条件禁用声明']);
});

test('SC5: extractToolNames 提取 defineTool 字面名与 register 名', () => {
  const js = `ctx.tools.register(defineTool({\n  name: "alpha",\n}));\nctx.tools.register(defineTool({ name: 'beta' }));`;
  const { names } = extractToolNames(js, null);
  assert.deepEqual(names.sort(), ['alpha', 'beta']);
});

test('SC6: extractToolNames 用声明 config.toolName 覆盖 zod default', () => {
  const js = `toolName: z.string().default("subagent"),\nconst definition = defineTool({\n  name: toolName,\n});`;
  assert.deepEqual(extractToolNames(js, 'subagent_fork').names, ['subagent_fork']);
  assert.deepEqual(extractToolNames(js, null).names.sort(), ['subagent']);
});

test('SC6b: extractToolNames 支持链式 zod 默认值（如 min(1).default）', () => {
  const js = `toolName: z.string().min(1).default("subagent_oar"),\nconst definition = defineTool({\n  name: toolName,\n});`;
  assert.deepEqual(extractToolNames(js, null).names, ['subagent_oar']);
});

test('SC7: extractToolNames 解析同文件大写常量名', () => {
  const js = `const EXIT_PLAN_MODE = "exit_plan_mode";\nctx.tools.register(defineTool({\n  name: EXIT_PLAN_MODE,\n}));`;
  const { names } = extractToolNames(js, null);
  assert.ok(names.includes('exit_plan_mode'));
});

test('SC8: extractToolNames 动态 spread register 记 unresolved', () => {
  const js = `context.tools.register({\n  ...deployment,\n  execute\n});`;
  const { unresolved } = extractToolNames(js, null);
  assert.ok(unresolved.some((u) => /spread/.test(u)));
});

test('SC9: YAML parser errors omit source text and parser diagnostics', () => {
  const broken = { parse() { throw new Error('private fixture input'); } };
  assert.deepEqual(extractDeclarations('unprinted fixture', 'fixture.patch.yml', broken), {
    decls: [], warnings: ['fixture.patch.yml: YAML 解析失败'],
  });
});

test('SC10: scans contained artifact files and reports incomplete, separate candidates', t => {
  const fixture = mkdtempSync(join(tmpdir(), 'core-tools-scan-'));
  t.after(() => rmSync(fixture, { recursive: true, force: true }));
  const root = join(fixture, 'artifact');
  function write(path, data) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, typeof data === 'string' ? data : JSON.stringify(data));
  }
  function pack(base, name, main, tool) {
    write(join(base, 'package.json'), { name, main, version: '1.0.0' });
    if (tool) write(join(base, 'lib', 'index.js'), 'defineTool({ name: '+JSON.stringify(tool)+' });');
  }
  for (const [name, tool] of [
    ['@deepseek-ai/dsh', null], ['@deepseek-ai/fixture-tool', 'fixture_core'],
    ['@deepseek-ai/fixture-duplicate', 'fixture_core'], ['external-fixture-tool', 'fixture_external'],
  ]) pack(join(root, 'node_modules', name), name, './lib/index.js', tool);
  write(join(fixture, 'outside.js'), 'defineTool({ name: "fixture_outside" });');
  pack(join(root, 'node_modules', '@deepseek-ai/fixture-escape'), '@deepseek-ai/fixture-escape', '../../../../outside.js');
  const outsideDir = join(fixture, 'real-outside');
  pack(outsideDir, '@deepseek-ai/fixture-link', './lib/index.js', 'fixture_through_link');
  symlinkSync(outsideDir, join(root, 'node_modules', '@deepseek-ai/fixture-link'), process.platform === 'win32' ? 'junction' : 'dir');
  const names = ['@deepseek-ai/fixture-tool', '@deepseek-ai/fixture-duplicate', 'external-fixture-tool',
    '@deepseek-ai/fixture-escape', '@deepseek-ai/fixture-link', '@deepseek-ai/../invalid'];
  write(join(root, 'presets', 'desktop.patch.yml'), [{ insert: names.map(name => ({ name })) }]);
  const result = scanRoot(root, yaml, {includeExternal: true});
  assert.equal(result.complete, false);
  assert.deepEqual(result.tools.map(tool => tool.name), ['fixture_core']);
  assert.deepEqual(result.nonCore.map(tool => tool.name), ['fixture_external']);
  assert.match(result.tools[0].source.evidence, /^presets\/desktop\.patch\.yml → lib\/index\.js$/);
  assert.ok(result.warnings.some(warning => warning.includes('同名候选')));
  assert.ok(!JSON.stringify(result).includes(fixture));
});

test('SC11: the reporting CLI rejects the old baseline-write option', async () => {
  assert.equal(await main(['--root', 'unused', '--apply']), 2);
});
