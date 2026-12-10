// Portable: inspect the real, shipped ModuleLoader factory. No host, React or render claims here.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadClient } from './client-loader.mjs'
import { ENTRY_TOOL_NAMES } from '../../domain/constants.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))

test('C-U01: wrapper 以 dsh-tool-discovery 注册，且只 require 已注册的 module id', () => {
  const { requested } = loadClient()
  assert.deepEqual(requested, ['react'], '随包 factory 只从宿主模块表读取 React')
})

test('C-U02: 随包 factory 筛选、增删、恢复与分组遵守集合语义', () => {
  const { exports: mod } = loadClient()
  const t = mod.__test
  const rows = [{ name: 'ReadFile' }, { name: 'glob' }, { name: 'pwsh' }]
  // 跨 vm realm：vm 里造的数组原型与宿主不同，deepEqual(strict) 会误判；
  // 用宿主 realm 的 [...r] 摊平后再比内容。
  const names = (r) => [...r].map((x) => x.name)
  assert.deepEqual(names(t.filterRows(rows, 're')), ['ReadFile'])
  assert.equal(t.filterRows(rows, '  '), rows)
  assert.deepEqual([...t.toggleName(['a'], 'b')], ['a', 'b'])
  assert.deepEqual([...t.toggleName(['a', 'b'], 'a')], ['b'])
  assert.equal(t.isDefaultSelection(['b', 'a'], ['a', 'b']), true)
  const meta = { choices: [{ name: 'read' }, { name: 'gone_tool' }], default: ['read'] }
  assert.deepEqual(names(t.buildRows(meta, ['read']).rows), ['gone_tool', 'read'])
  assert.equal(t.buildRows(meta, ['read']).missingCount, 0)
  assert.deepEqual([...t.setMembership(['a'], ['b', 'c'], true)], ['a', 'b', 'c'])
  assert.deepEqual([...t.setMembership(['a', 'b'], ['a'], false)], ['b'])
  assert.deepEqual([...t.setMembership(['a', 'a', 'b'], ['a'], false)], ['b'], '清空必须删掉每一次出现，否则集合比较会跳过写入')
  assert.equal(t.isDefaultSelection(t.setMembership(['read', 'read'], ['read'], false), ['read', 'read']), false)
  const groupInput = [{ name: 'read', selected: true }, { name: 'mcp__srv__do', selected: false }, { name: 'fixture_x', selected: false }]
  const grouped = t.groupRows(groupInput, ['read'])
  assert.deepEqual([...grouped].map(g => names(g.rows)), [['read'], ['mcp__srv__do'], ['fixture_x']])
  assert.deepEqual([...grouped].map((g) => g.key), ['core', 'mcp', 'plugin'])
  assert.equal(grouped[0].selectedCount, 1)
  assert.deepEqual([...t.groupRows([], ['read'])], [], '空清单不产生任何分组')
})

// 回归守卫：client 包声明必须与官方 dsh-client-modules 扫描契约一致。
// 依据安装 SDK 0.2.1-alpha.1 的 parseDshClient（lib/index.js:61-75）与装饰模板
// package.json：dsh.client 缺 platform 会在宿主启动扫描时 loud-throw（FAILED fiber）。
test('C-U10: 包声明契约 —— dsh.client.platform/exports/files 符合官方扫描器要求', () => {
  const pkgPath = path.resolve(HERE, '..', '..', '..', 'package.json')
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))

  assert.equal(pkg.name, 'dsh-tool-discovery')
  // parseDshClient 要求 platform 为字符串；官方模板与全部官方包均为 "web"
  assert.equal(pkg.dsh?.client?.platform, 'web', 'dsh.client.platform 缺失或非法：真实 Loader 扫描会 loud-throw')
  // 扫描器要求 exports["./client"] 存在（lib/index.js:719）
  const clientExport = pkg.exports?.['./client']
  assert.equal(typeof clientExport, 'string', '必须导出 ./client bundle')
  assert.ok(fs.existsSync(path.resolve(path.dirname(pkgPath), clientExport)),
    'exports["./client"] 必须指向真实存在的文件')
  // factory 注册 id 已在 C-U01 验证为 'dsh-tool-discovery'，此处不再重复
  const { exports: mod } = loadClient()
  assert.ok(Array.isArray(pkg.files) && pkg.files.includes('plugin/client/'),
    'files 必须覆盖 plugin/client/（npm pack 后 bundle 不丢）')
  assert.equal(typeof mod.apply, 'function', 'factory 产物必须带 Cordis 形态的 apply')
  assert.ok(Array.isArray(mod.inject), 'factory 产物必须声明 inject 服务键')
})

test('C-U14: fixed entries never become editable even when present in metadata', () => {
  const t = loadClient().exports.__test
  const meta = { choices: [...ENTRY_TOOL_NAMES, 'read'].map(name => ({ name })) }
  const built = t.buildRows(meta, ENTRY_TOOL_NAMES)
  assert.deepEqual([...built.fixed], ['tool_list', 'tool_search', 'tool_load'])
  assert.deepEqual([...built.fixed], [...ENTRY_TOOL_NAMES])
  assert.deepEqual([...built.rows].map(r => r.name), ['read'])
  assert.equal(built.selectedCount, 0)
  for (const copy of [t.zh, t.en]) {
    assert.doesNotMatch(Object.values(copy).join(' '), /tool_unload|four discovery entries|四个入口/i)
    assert.match(copy.hero, /tool_list/)
    assert.match(copy.budgetsHelp, /maxInitialCategories/)
    assert.match(copy.budgetsHelp, /maxActiveTools/)
  }
})

test('C-U17: active badge uses separate foreground and background tokens', () => {
  const { exports: mod } = loadClient()
  const active = mod.__test.S.badge(true)
  assert.notEqual(active.background, active.color)
  assert.ok(!active.background.includes('--dsw-alias-state-business-primary'))
  assert.ok(active.color.includes('--dsw-alias-state-business-primary'))
})

test('C-U19: effect badges cover every feature switch with a real effect kind', () => {
  const { exports: mod } = loadClient()
  const t = mod.__test
  const featureKeys = t.featureChoices({}).map(([key]) => key)
  // 每个功能开关都必须有生效类别，且取值在已知集合内（未知值会渲染成 fxUndefined）。
  for (const key of featureKeys) {
    assert.ok(t.FEATURE_EFFECT[key] !== undefined, `${key} missing from FEATURE_EFFECT`)
    assert.ok(['reload', 'session', 'turn'].includes(t.FEATURE_EFFECT[key]), `${key} has unknown effect kind`)
  }
  // 保存不重载，不表示每个字段能被已有运行时采用。
  for (const key of featureKeys) {
    assert.notEqual(t.FEATURE_EFFECT[key], 'reload', `${key} 已 volatile 化，不应再声明为重载生效`)
  }
  assert.deepEqual({ ...t.FEATURE_EFFECT }, { initialToolsEnabled: 'turn', alwaysAllowPresetTools: 'turn',
    gateOwnScopeTools: 'session', tolerantLoadProtected: 'turn', respectAlwaysVisible: 'turn' })
  // 已删除的旧开关不得回到面板或生效类别表里。
  for (const key of ['ptcCompatibility', 'compactBuiltinToolDescriptions', 'compactBuiltinToolOverrides',
    'requireTrustedEpoch', 'requireTrustedEpochForSubagents']) {
    assert.equal(t.FEATURE_EFFECT[key], undefined, `${key} 已删除，不应再有生效类别`)
  }
  // 徽标文案键（fxReload/fxSession/fxTurn + *Title）在两个语言表里都要齐。
  for (const kind of ['Reload', 'Session', 'Turn']) {
    assert.equal(typeof t.zh[`fx${kind}`], 'string')
    assert.equal(typeof t.en[`fx${kind}`], 'string')
    assert.equal(typeof t.zh[`fx${kind}Title`], 'string')
    assert.equal(typeof t.en[`fx${kind}Title`], 'string')
  }
})

/** 最小 document 桩：只实现 getElementById / createElement / head.appendChild。 */
function fakeDocument (existing = []) {
  const head = {
    children: [...existing],
    appendChild (element) { this.children.push(element) },
  }
  return {
    head,
    getElementById (id) { return head.children.find((element) => element.id === id) ?? null },
    createElement () {
      return {
        id: '',
        textContent: '',
        remove () { head.children = head.children.filter((element) => element !== this) },
      }
    },
  }
}

test('C-U20: panel interaction styles are shared by reference count and released by the last owner', () => {
  const { exports: mod } = loadClient()
  const t = mod.__test
  // 无 document 的环境（vm 单测）必须安全退化为 no-op 清理函数。
  const noopCleanup = t.ensurePanelStyles(undefined)
  assert.equal(typeof noopCleanup, 'function')
  noopCleanup()

  // 最小 document 桩：验证幂等注入、head 挂载与引用计数释放。
  const doc = fakeDocument()
  const cleanup1 = t.ensurePanelStyles(doc)
  assert.equal(doc.head.children.length, 1, '样式表恰好注入一次')
  assert.ok(doc.head.children[0].textContent.includes('.dtd-panel'), '规则必须限定在 .dtd-panel 命名空间内')
  assert.ok(doc.head.children[0].textContent.includes('prefers-reduced-motion'), '动效偏好降级规则必须在场')
  const cleanup2 = t.ensurePanelStyles(doc)
  assert.equal(doc.head.children.length, 1, '重复调用不得重复注入')
  // 两个所有者（两个面板实例）：先清理一个不得拆掉另一个仍在用的样式。
  cleanup1()
  assert.equal(doc.head.children.length, 1, '仍有所有者时不得移除共享样式')
  cleanup1() // 幂等：重复清理只释放一次
  assert.equal(doc.head.children.length, 1, '重复 cleanup 必须幂等')
  cleanup2()
  assert.equal(doc.head.children.length, 0, '最后一个所有者清理时才移除样式')
})

test('C-U25: 外部已存在的同 ID 样式只借用、绝不误删', () => {
  const { exports: mod } = loadClient()
  const t = mod.__test
  const foreign = { id: 'dsh-tool-discovery-panel-styles', textContent: '/* 不是本插件创建的样式 */' }
  const doc = fakeDocument([foreign])
  const cleanup = t.ensurePanelStyles(doc)
  assert.equal(doc.head.children.length, 1, '不得重复注入')
  assert.equal(doc.head.children[0], foreign, '外部样式不得被替换')
  cleanup()
  assert.equal(doc.head.children.length, 1, '外部已有的样式不得被误删')
  cleanup() // 幂等
  assert.equal(doc.head.children.length, 1)
})

test('C-U26: 两个所有者交错清理 —— 任一顺序下都要等最后一个所有者才移除', () => {
  const { exports: mod } = loadClient()
  const t = mod.__test
  // 顺序 A：后注册的先清理。
  const docA = fakeDocument()
  const cleanupA1 = t.ensurePanelStyles(docA)
  const cleanupA2 = t.ensurePanelStyles(docA)
  assert.equal(docA.head.children.length, 1)
  cleanupA2()
  assert.equal(docA.head.children.length, 1, '仍有所有者时样式必须留着')
  cleanupA1()
  assert.equal(docA.head.children.length, 0, '最后一个所有者清理时才移除')

  // 顺序 B：先注册的先清理（旧实现正是这里拆掉了别人仍在用的样式）。
  const docB = fakeDocument()
  const cleanupB1 = t.ensurePanelStyles(docB)
  const cleanupB2 = t.ensurePanelStyles(docB)
  cleanupB1()
  assert.equal(docB.head.children.length, 1, '先注册的清理不得拆掉第二个实例仍在用的样式')
  cleanupB2()
  assert.equal(docB.head.children.length, 0, '最后一个所有者清理时才移除')
})

test('C-U21: match count copy and restore-default gate use localized helpers', () => {
  const { exports: mod } = loadClient()
  const t = mod.__test
  assert.equal(t.zh.matchCount(1), '匹配 1 项')
  assert.equal(t.zh.matchCount(3), '匹配 3 项')
  assert.equal(t.en.matchCount(1), '1 match')
  assert.equal(t.en.matchCount(3), '3 matches')
  // 恢复默认的禁用判据与 onRestore 的跳过判据共用 isDefaultSelection：已默认则禁用。
  const meta = { choices: [{ name: 'x' }], default: ['read'] }
  assert.equal(t.isDefaultSelection(['read'], meta.default), true)
  assert.equal(t.isDefaultSelection(['read', 'x'], meta.default), false)
})

test('C-U18: JSON drafts survive editor recreation, reset on saved changes, and stay activation-local', () => {
  const { exports: mod } = loadClient()
  const store = mod.__test.createDraftStore()
  assert.equal(store.read('budgets', null), 'null')
  store.write('budgets', null, '{unfinished')
  store.write('categoryConfig', {}, '{"files":')
  assert.equal(store.read('budgets', null), '{unfinished')
  assert.equal(store.read('categoryConfig', {}), '{"files":')
  assert.equal(store.read('budgets', { maxActiveTools: 3 }), JSON.stringify({ maxActiveTools: 3 }, null, 2))
  assert.equal(store.read('categoryConfig', {}), '{"files":')
  assert.equal(mod.__test.createDraftStore().read('budgets', null), 'null')
})

test('C-U28: budget editor metadata controls projection, validation, timing and lossless writes', async () => {
  const t = loadClient().exports.__test
  // The read-only lists must take precedence even if a key also appears in budgetKeys.
  const constraints = { budgetKeys: ['maxActiveTools', 'listCursorTtlMs', 'candidateTtlMs', 'legacy', 'domainOnly'],
    optionalLimitKeys: ['maxActiveTools'], deprecatedBudgetKeys: ['legacy'], domainOnlyBudgetKeys: ['domainOnly'] }
  const hidden = { legacy: 17, domainOnly: null }
  let saved = { ...hidden, maxActiveTools: 1 }
  const snapshot = () => ({ meta: { constraints }, value: { budgets: saved } })
  const writes = []
  const form = { mutate: async ([edit]) => { writes.push(JSON.parse(JSON.stringify(edit))); saved = writes.at(-1).value; return true } }
  assert.deepEqual({ ...t.budgetEditorValue(saved, constraints) }, { maxActiveTools: 1 })
  assert.equal(t.budgetEditorValue(saved, undefined), null, 'metadata not ready: never expose legacy values')
  assert.deepEqual(JSON.parse(JSON.stringify(t.budgetKeyGroups(constraints))), [
    ['turn', ['maxActiveTools']], ['session', ['listCursorTtlMs', 'candidateTtlMs']],
  ])
  for (const bad of [{ legacy: 18 }, { domainOnly: null }, { unknown: 1 }, JSON.parse('{"__proto__":1}')]) {
    assert.equal(t.validAdvancedSetting('budgets', bad, constraints), false)
    assert.equal(await t.saveSetting(form, 'budgets', bad, snapshot()), false)
  }
  assert.equal(writes.length, 0)
  assert.equal(await t.saveSetting(form, 'budgets', { maxActiveTools: 3 }, snapshot()), true)
  assert.deepEqual(writes[0], { op: 'set', path: ['budgets'], value: { ...hidden, maxActiveTools: 3 } })
  assert.equal(await t.saveSetting(form, 'budgets', null, snapshot()), true)
  assert.deepEqual(saved, hidden, 'clearing editable fields must not delete stored compatibility values')
  assert.deepEqual({ ...t.budgetEditorValue(saved, constraints) }, {})
  saved = { maxActiveTools: 2 }
  assert.equal(await t.saveSetting(form, 'budgets', null, snapshot()), true)
  assert.equal(saved, null, 'without compatibility fields a plain null remains null')
})
