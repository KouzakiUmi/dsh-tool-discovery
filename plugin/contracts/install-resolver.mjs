// 阶段0 合同门禁专用 resolver（测试代码，不是产品入口）。
// 以消费安装解析锚点 <install>/package.json 为 createRequire 基点，把安装内公共包
// 解析成显式模块 URL，再用动态 import 取用；不修改任何依赖树，也不把机器绝对路径
// 写进未来产品代码。机器差异只出现在这里与 DSH_INSTALL_ROOT 环境变量覆盖中。
import { createRequire } from 'node:module'
import { readdirSync, readFileSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

// 旧版 DSH NEXT 桌面壳把应用解包在 resources/app；新版只有 resources/app.asar。
// 因此默认先找仓库私有 .probe/install-root-* 解包锚点，再回落到旧路径。
const LEGACY_INSTALL_ROOT = 'C:/Program Files/DSH NEXT/resources/app'

// 组合测试真正依赖的最小宿主包集合。只读到 Core 的 package.json 不代表锚点可用：
// 解包中断或依赖树被清空时，目录可能只剩一个版本声明。
//
// `@deepseek-ai/dsh` 是纯 CLI 包（只有 bin，没有 main/exports 入口），直接解析包名会
// 抛 ERR_PACKAGE_PATH_NOT_EXPORTED；因此这里解析它的 package.json 文件本身，再解析
// 组合测试实际 import 的运行时包。
export const HOST_MODULES = Object.freeze([
  '@deepseek-ai/dsh/package.json',
  '@deepseek-ai/dsh-tools',
  '@deepseek-ai/dsh-system-prompt',
  '@deepseek-ai/dsh-agent',
  '@deepseek-ai/dsh-session',
])

function canResolveFrom(dir, specifier) {
  try {
    resolveInsideAnchor(dir, specifier)
    return true
  } catch {
    return false
  }
}

/**
 * 只在锚点内部解析。
 *
 * Node 的 createRequire 会沿父目录向上找 node_modules；仓库根一旦装过 DSH peer 包，
 * 残缺锚点就会“借到”根目录的同名包，测试便会在错误的宿主上运行。这里把解析结果
 * 限制在锚点目录内，越界即视为不可解析。
 */
function resolveInsideAnchor(dir, specifier) {
  // The install root (or its parent, e.g. /tmp) can itself be a symlink.
  // Compare physical paths on both sides, including links inside node_modules.
  const root = realpathSync(path.resolve(dir))
  const resolved = realpathSync(createRequire(path.join(root, 'package.json')).resolve(specifier))
  const relative = path.relative(root, resolved)
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    const error = new Error(`${specifier} resolved outside install root: ${resolved}`)
    error.code = 'MODULE_NOT_FOUND'
    throw error
  }
  return resolved
}

// Alpha 4 保留 dsh-session 的库入口，但它不再是可挂载插件。按锚点自身的 Core
// 版本选择，不能把缺了拆包的 Alpha 4 残缺安装误判为尚未拆包的旧版。
export function sessionServiceModules(dir = installRoot()) {
  let version
  try {
    version = JSON.parse(readFileSync(resolveInsideAnchor(dir, '@deepseek-ai/dsh/package.json'), 'utf8')).version
  } catch { /* 残缺锚点仍由 probeHost 报缺包 */ }
  return typeof version === 'string' && compareCoreVersions(version, '0.2.3-alpha.4') >= 0
    ? { sessions: '@deepseek-ai/dsh-session-store', sessionData: '@deepseek-ai/dsh-session-data-persisted' }
    : { sessions: '@deepseek-ai/dsh-session' }
}

function requiredHostModules(dir) {
  return [...new Set([...HOST_MODULES, ...Object.values(sessionServiceModules(dir))])]
}

/** 锚点是否具备组合测试所需的宿主包（只做解析探测，不 import、不执行宿主代码）。 */
export function anchorHasModules(dir, modules = requiredHostModules(dir)) {
  return modules.every((specifier) => canResolveFrom(dir, specifier))
}

/** 报告某个锚点缺少哪些宿主包；空数组表示可用。 */
export function probeHost(dir, modules = requiredHostModules(dir)) {
  return { root: path.resolve(dir), missing: modules.filter((specifier) => !canResolveFrom(dir, specifier)) }
}

/** 比较两个 Core 版本；只用于在本机多个私有锚点间选择较高版本。 */
export function compareCoreVersions(a, b) {
  const parse = (value) => {
    const withoutBuild = String(value).split('+')[0]
    const dash = withoutBuild.indexOf('-')
    const core = dash === -1 ? withoutBuild : withoutBuild.slice(0, dash)
    const prerelease = dash === -1 ? '' : withoutBuild.slice(dash + 1)
    const numbers = core.split('.').map((part) => Number.parseInt(part, 10) || 0)
    while (numbers.length < 3) numbers.push(0)
    return { numbers, prerelease }
  }
  const left = parse(a)
  const right = parse(b)
  for (let i = 0; i < 3; i += 1) {
    if (left.numbers[i] !== right.numbers[i]) return left.numbers[i] - right.numbers[i]
  }
  if (left.prerelease === right.prerelease) return 0
  if (left.prerelease === '') return 1
  if (right.prerelease === '') return -1
  const leftParts = left.prerelease.split('.')
  const rightParts = right.prerelease.split('.')
  for (let i = 0; i < Math.max(leftParts.length, rightParts.length); i += 1) {
    if (leftParts[i] === undefined) return -1
    if (rightParts[i] === undefined) return 1
    const leftNumeric = /^\d+$/.test(leftParts[i])
    const rightNumeric = /^\d+$/.test(rightParts[i])
    if (leftNumeric && rightNumeric) {
      const difference = Number(leftParts[i]) - Number(rightParts[i])
      if (difference !== 0) return difference
    } else if (leftNumeric !== rightNumeric) {
      return leftNumeric ? -1 : 1
    } else {
      const difference = leftParts[i].localeCompare(rightParts[i])
      if (difference !== 0) return difference
    }
  }
  return 0
}

/** 列出仓库 .probe 下带完整 Core 依赖的私有解包锚点，按 Core 版本降序。 */
export function localInstallAnchors(repoRoot = REPO_ROOT) {
  let entries
  try {
    entries = readdirSync(path.join(repoRoot, '.probe'), { withFileTypes: true })
  } catch {
    return []
  }
  const anchors = []
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith('install-root-')) continue
    const dir = path.join(repoRoot, '.probe', entry.name)
    if (!anchorHasModules(dir)) continue
    try {
      const pkg = JSON.parse(readFileSync(
        path.join(dir, 'node_modules', '@deepseek-ai', 'dsh', 'package.json'), 'utf8'))
      if (typeof pkg.version === 'string' && pkg.version.trim() !== '') {
        anchors.push({ dir, version: pkg.version })
      }
    } catch {
      // 不完整/已清空的旧锚点不参与选择。
    }
  }
  return anchors.sort((left, right) => compareCoreVersions(right.version, left.version))
}

/** 环境变量优先；否则选择仓库内 Core 版本最高的私有锚点；最后回落旧安装路径。 */
export function pickInstallRoot(envRoot = process.env.DSH_INSTALL_ROOT, repoRoot = REPO_ROOT) {
  if (typeof envRoot === 'string' && envRoot.trim() !== '') return path.resolve(envRoot)
  const [best] = localInstallAnchors(repoRoot)
  if (best !== undefined) return best.dir
  return path.resolve(LEGACY_INSTALL_ROOT)
}

export function installRoot() {
  return pickInstallRoot()
}

/** 解析安装内公共包为显式 file URL（如 @deepseek-ai/dsh-tools）。 */
export function dshModule (specifier) {
  return pathToFileURL(resolveInsideAnchor(installRoot(), specifier)).href
}

/** 该安装内是否存在可解析的包（只做解析探测，不 import、不抛错）。 */
export function hasDshModule (specifier) {
  return canResolveFrom(installRoot(), specifier)
}

/**
 * 工具侧宿主能力（两版兼容）。
 *
 *   * `defineTool` 一直由 `@deepseek-ai/dsh-tools` 提供；
 *   * PTC SDK 渲染器（renderToolsSdk / renderToolsSdkPy）在 0.2.2 迁到
 *     `@deepseek-ai/dsh-tool-executor-ptc`，旧宿主仍在 dsh-tools 上，且新包在旧宿主
 *     不存在 —— 因此先取 dsh-tools 的导出，缺哪个再按包存在性去新包补。
 */
export async function dshToolCapabilities () {
  const tools = await import(dshModule('@deepseek-ai/dsh-tools'))
  let { renderToolsSdk, renderToolsSdkPy } = tools
  if ((typeof renderToolsSdk !== 'function' || typeof renderToolsSdkPy !== 'function')
    && hasDshModule('@deepseek-ai/dsh-tool-executor-ptc')) {
    const ptc = await import(dshModule('@deepseek-ai/dsh-tool-executor-ptc'))
    if (typeof renderToolsSdk !== 'function') renderToolsSdk = ptc.renderToolsSdk
    if (typeof renderToolsSdkPy !== 'function') renderToolsSdkPy = ptc.renderToolsSdkPy
  }
  return { defineTool: tools.defineTool, renderToolsSdk, renderToolsSdkPy }
}

/** 读取安装内包的 package.json（版本取证用）。 */
export function dshPackageJson (specifier) {
  const modulePath = fileURLToPath(dshModule(specifier))
  const pkgRoot = path.dirname(path.dirname(modulePath))
  return JSON.parse(readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'))
}

/** Loader 解析基：安装锚点目录 URL（裸包名在此解析域内导入）。 */
export function installBaseUrl () {
  return pathToFileURL(installRoot() + path.sep).href
}

/** 工作区内 fixture 模块的运行时 file URL（entry 树用绝对 file URL 导入）。 */
export function fixtureFileUrl (absolutePath) {
  return pathToFileURL(absolutePath).href
}
