// 宿主解析锚点的选择逻辑：环境变量优先，其次仓库内最高 Core 版本的完整私有锚点。
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync as write, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path, { join } from 'node:path'
import {
  HOST_MODULES, anchorHasModules, compareCoreVersions, localInstallAnchors,
  pickInstallRoot, probeHost,
} from '../../contracts/install-resolver.mjs'

/** 在锚点内写一个可解析的最小包（package.json + main 文件）。 */
function writePackage(anchor, specifier, version) {
  const parts = specifier.split('/')
  const isPackageJson = parts.at(-1) === 'package.json'
  const packageParts = isPackageJson ? parts.slice(0, -1) : parts
  const dir = join(anchor, 'node_modules', ...packageParts)
  mkdirSync(dir, { recursive: true })
  write(join(dir, 'package.json'), JSON.stringify({
    name: packageParts.join('/'), version, main: 'index.js',
  }))
  write(join(dir, 'index.js'), 'export {}\n')
}

/** complete=false 时只写 Core 的 package.json，用于覆盖残缺锚点。 */
function writeAnchor(repo, name, version, { complete = true } = {}) {
  const dir = join(repo, '.probe', name)
  if (complete) {
    for (const specifier of HOST_MODULES) writePackage(dir, specifier, version)
  } else {
    const pkgDir = join(dir, 'node_modules', '@deepseek-ai', 'dsh')
    mkdirSync(pkgDir, { recursive: true })
    write(join(pkgDir, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh', version, main: 'index.js' }))
    write(join(pkgDir, 'index.js'), 'export {}\n')
  }
  return dir
}

test('IR1: compareCoreVersions 按数字段与预发布后缀排序', () => {
  assert.ok(compareCoreVersions('0.2.3-alpha.3', '0.2.2-rc.1') > 0)
  assert.ok(compareCoreVersions('0.2.10', '0.2.9') > 0)
  assert.ok(compareCoreVersions('0.2.2-rc.1', '0.2.2-rc.1') === 0)
  assert.ok(compareCoreVersions('0.2.2', '0.2.2-rc.1') > 0)
  assert.ok(compareCoreVersions('0.2.3-alpha.10', '0.2.3-alpha.3') > 0)
})

test('IR2: localInstallAnchors 只收完整锚点并按 Core 版本降序', t => {
  const repo = mkdtempSync(join(tmpdir(), 'install-resolver-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  const rc1 = writeAnchor(repo, 'install-root-rc1', '0.2.2-rc.1')
  const alpha3 = writeAnchor(repo, 'install-root-alpha3', '0.2.3-alpha.3')
  writeAnchor(repo, 'install-root-partial', '0.2.4-alpha.1', { complete: false })
  mkdirSync(join(repo, '.probe', 'install-root-empty'), { recursive: true })
  const anchors = localInstallAnchors(repo)
  assert.deepEqual(anchors.map(anchor => anchor.dir), [alpha3, rc1])
})

test('IR3: pickInstallRoot 优先环境变量并解析为绝对路径', t => {
  const repo = mkdtempSync(join(tmpdir(), 'install-resolver-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  writeAnchor(repo, 'install-root-alpha3', '0.2.3-alpha.3')
  assert.equal(pickInstallRoot('relative/anchor', repo), join(process.cwd(), 'relative', 'anchor'))
})

test('IR4: 无环境变量时选择最高版本的完整私有锚点', t => {
  const repo = mkdtempSync(join(tmpdir(), 'install-resolver-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  writeAnchor(repo, 'install-root-rc1', '0.2.2-rc.1')
  const alpha3 = writeAnchor(repo, 'install-root-alpha3', '0.2.3-alpha.3')
  assert.equal(pickInstallRoot('', repo), alpha3)
})

test('IR5: 没有可用锚点时回落到旧安装路径', t => {
  const repo = mkdtempSync(join(tmpdir(), 'install-resolver-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  mkdirSync(join(repo, '.probe'), { recursive: true })
  assert.equal(pickInstallRoot('', repo), path.resolve('C:/Program Files/DSH NEXT/resources/app'))
})

test('IR6: 只有 Core package.json 的残缺锚点不算完整', t => {
  const repo = mkdtempSync(join(tmpdir(), 'install-resolver-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  const partial = writeAnchor(repo, 'install-root-alpha3', '0.2.3-alpha.3', { complete: false })
  assert.equal(anchorHasModules(partial), false)
  assert.deepEqual(localInstallAnchors(repo), [])
})

test('IR7: probeHost 报告缺失的宿主包，完整锚点返回空数组', t => {
  const repo = mkdtempSync(join(tmpdir(), 'install-resolver-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  const partial = writeAnchor(repo, 'install-root-partial', '0.2.3-alpha.3', { complete: false })
  const complete = writeAnchor(repo, 'install-root-alpha3', '0.2.3-alpha.3')
  const { missing } = probeHost(partial)
  assert.ok(missing.includes('@deepseek-ai/dsh-tools'))
  assert.equal(missing.includes('@deepseek-ai/dsh/package.json'), false)
  assert.deepEqual(probeHost(complete).missing, [])
})
