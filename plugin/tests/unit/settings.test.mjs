// 单元：初始工具设置面（Config 形状 / 替换语义 / 活目录 meta / 面板纯逻辑）。
//
// schemastery 走测试 resolver 从安装里取（工作区没有 node_modules）；产品代码不含
// 任何机器绝对路径，机器差异只出现在 contracts/install-resolver.mjs。
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildConfig, resolveAlwaysVisible, publishToolChoices,
  INITIAL_TOOL_CHOICES, DEFAULT_ALWAYS_VISIBLE, FIXED_ENTRY_NAMES,
} from '../../adapters/dsh/config.mjs'
import { globalToolInventory } from '../../adapters/dsh/tool-inventory.mjs'
import { loadClient } from './client-loader.mjs'
import { Schema, rehydrate, realSchemaEnvelope, fakeCtx } from './client-host-fixture.mjs'
import { validateConfig } from '../../adapters/dsh/index.mjs'
import { CORE_TOOL_NAMES } from '../../domain/core-tools.mjs'
import { DEFAULT_BUDGETS, OPTIONAL_LIMIT_KEYS, resolveBudgets } from '../../domain/index.mjs'

const model = loadClient().exports.__test

test('S-U01: Config.alwaysVisible 是 volatile 的 string[]，默认值是 DSH 自带工具', () => {
  const config = buildConfig(Schema)
  const node = config.dict.alwaysVisible
  assert.equal(node.type, 'array')
  assert.equal(node.inner.type, 'string')
  assert.equal(node.meta.volatile, true)
  assert.deepEqual(node.meta.default, [...DEFAULT_ALWAYS_VISIBLE])
  assert.deepEqual(node.meta.default, [...CORE_TOOL_NAMES])
})

test('S-U02: budgets 默认 null 且显式 null 合法（关闭覆盖）', () => {
  const config = buildConfig(Schema)
  assert.equal(config.dict.budgets.meta.default, null)
  // budgets 现在是 volatile（设置页热改不重挂载插件）：解析后是 `{get()}` 引用而不是普通值，
  // .get() 拿到当前值。validateConfig 负责解包，见 CP/PS 系列与真实宿主路径探针。
  assert.equal(config.dict.budgets.meta.volatile, true)
  assert.equal(config({ budgets: null }).budgets.get(), null)
  assert.deepEqual(config({ budgets: { maxActiveTools: 3 } }).budgets.get(), { maxActiveTools: 3 })
})

test('S-U03: 既有的 categoryConfig / frameworkRetained 仍在 Config 里，不会被吞掉', () => {
  const config = buildConfig(Schema)
  for (const key of ['alwaysVisible', 'frameworkRetained', 'budgets', 'categoryConfig']) {
    assert.ok(config.dict[key] !== undefined, `Config 缺少 ${key}`)
  }
  // categoryConfig 同样是 volatile：解析后按引用取值。
  assert.equal(config.dict.categoryConfig.meta.volatile, true)
  const resolved = config({ categoryConfig: { files: { title: 'F' } } })
  assert.equal(resolved.categoryConfig.get().files.title, 'F')
})

test('S-U04: 三个发现入口不在 alwaysVisible 字段里（配置改不动它们）', () => {
  const config = buildConfig(Schema)
  assert.ok(!config.dict.alwaysVisible.meta.default.includes('tool_load'))
  assert.ok(!config.dict.alwaysVisible.meta.default.includes('tool_list'))
  assert.ok(!config.dict.alwaysVisible.meta.default.includes('tool_search'))
  assert.deepEqual([...FIXED_ENTRY_NAMES], ['tool_list', 'tool_search', 'tool_load'])
})

test('S-U05: resolveAlwaysVisible —— 替换不是并集，显式 [] 真的清空', () => {
  assert.deepEqual(resolveAlwaysVisible(['read']), ['read'])
  assert.deepEqual(resolveAlwaysVisible([]), [])
  assert.deepEqual(resolveAlwaysVisible(undefined), [...DEFAULT_ALWAYS_VISIBLE])
  assert.deepEqual(resolveAlwaysVisible(null), [...DEFAULT_ALWAYS_VISIBLE])
  // 去重但保序
  assert.deepEqual(resolveAlwaysVisible(['b', 'a', 'b']), ['b', 'a'])
})

test('S-U06: resolveAlwaysVisible 读 volatile 引用的当前值（即时生效的前提）', () => {
  let current = ['read']
  const ref = { get: () => current }
  assert.deepEqual(resolveAlwaysVisible(ref), ['read'])
  current = ['write', 'glob']
  assert.deepEqual(resolveAlwaysVisible(ref), ['write', 'glob'], 'volatile 引用必须读到更新后的值')
})

test('S-U07: 发布给设置页的应用级活目录排除三个入口，按名字典序', () => {
  const registry = names => ({ layers: { global: { tools: new Map(names.map(name => [name, {}])) }, scoped: new Map() } })
  assert.deepEqual(globalToolInventory(registry(['tool_load', 'zeta', 'tool_search', 'tool_list', 'alpha'])),
    { names: ['alpha', 'zeta'], complete: true })
  assert.deepEqual(globalToolInventory(registry([])), { names: [], complete: true })
})

test('S-U08: publishToolChoices 写进 meta 且纯 JSON（能随 schema.toJSON 过线）', () => {
  const config = buildConfig(Schema)
  assert.equal(publishToolChoices(config, ['alpha', 'alpha', 5, 'beta']), true)
  const choices = config.dict.alwaysVisible.meta[INITIAL_TOOL_CHOICES]
  assert.deepEqual(choices, [{ name: 'alpha', available: true }, { name: 'beta', available: true }])
  const round = JSON.parse(JSON.stringify(config.toJSON()))
  assert.ok(round.refs !== undefined, 'toJSON 必须是可序列化的 refs 信封')
  // 重投影后仍在
  const rehydrated = new Schema(config.toJSON())
  assert.deepEqual(rehydrated.dict.alwaysVisible.meta[INITIAL_TOOL_CHOICES], choices)
})

test('S-U09: 真实设置投影将完整目录里缺失的已选项标为未登记，仍可取消勾选', () => {
  const config = buildConfig(Schema)
  publishToolChoices(config, ['alpha'], { complete: true })
  const meta = model.readMeta(model.alwaysVisibleNode({ schema: config.toJSON() }, { rehydrate }))
  const selected = ['alpha', 'gone_tool']
  const view = model.buildRows(meta, selected)
  assert.deepEqual([...view.fixed], [...FIXED_ENTRY_NAMES])
  const gone = view.rows.find((r) => r.name === 'gone_tool')
  assert.equal(gone.status, 'unregistered')
  assert.equal(gone.available, false)
  assert.equal(gone.selected, true)
  assert.ok(view.rows.some((r) => r.name === 'alpha' && r.available && r.selected))
  assert.deepEqual([...model.toggleName(selected, gone.name)], ['alpha'])
})

test('S-U10: model.toggleName 加/删不改原数组', () => {
  const base = ['a']
  const added = model.toggleName(base, 'b')
  assert.deepEqual([...added], ['a', 'b'])
  assert.deepEqual(base, ['a'])
  const removed = model.toggleName(added, 'a')
  assert.deepEqual([...removed], ['b'])
})

test('S-U11: model.filterRows 大小写不敏感，空查询返回全部', () => {
  const rows = [{ name: 'ReadFile' }, { name: 'glob' }, { name: 'pwsh' }]
  assert.deepEqual(model.filterRows(rows, 're').map((r) => r.name), ['ReadFile'])
  assert.deepEqual(model.filterRows(rows, '  ').length, 3)
  assert.deepEqual(model.filterRows(rows, 'zzz'), [])
})

test('S-U12: 恢复默认 —— 无序比较，未变化时不产生多余写入', () => {
  const defaults = ['a', 'b']
  assert.equal(model.isDefaultSelection(['b', 'a'], defaults), true)
  assert.equal(model.isDefaultSelection(['a'], defaults), false)
  const same = model.restoreDefaults(['b', 'a'], defaults)
  assert.equal(same.changed, false)
  const changed = model.restoreDefaults(['a'], defaults)
  assert.equal(changed.changed, true)
  assert.deepEqual([...changed.names], ['a', 'b'])
})

test('S-U13: model.buildRows 目录 + 选择合成面板行，固定入口不进行', () => {
  const meta = { choices: [{ name: 'read' }, { name: 'glob' }], catalogComplete: true }
  const built = model.buildRows(meta, ['read', 'tool_load', 'missing_one'])
  assert.deepEqual([...built.fixed], ['tool_list', 'tool_search', 'tool_load'])
  assert.ok(!built.rows.some((r) => r.name === 'tool_load'), '固定入口不得成为可勾选行')
  assert.equal(built.rows.find((r) => r.name === 'missing_one').available, false)
  assert.equal(built.missingCount, 1)
  assert.equal(built.selectedCount, 2)
})

// 已删除：S-U00 针对 compactBuiltinToolOverrides（内置描述精简）——rc.1 上该功能
// 不再实现，兼容键也在本轮从 Config 中移除；"旧键不得复活"由 CP3 与 client C-U19 钉住。

// --- budgets 的 null 语义：校验层与 resolveBudgets 必须同源 -------------------------
//
// 背景：`buildConfig` 把 budgets 的默认值定为 null（"关闭覆盖"），用户把"关闭覆盖"
// 显式写成 null 是**文档内**的合法写法；`resolveBudgets` 也对 null 回落 DEFAULT_BUDGETS。
// 但形状校验曾把 null 当"非对象"拒掉，于是走真实 Loader 的显式 null 会让整个
// adapter 激活失败。下面这组断言锁定两个层面的**同一条判据**：
//   * budgets 缺省 / null / {} / 有效显式预算 → 校验通过；
//   * 字符串 / 数组 / 其他非对象 → 仍然拒绝（INCOMPATIBLE_COMPOSITION）；
//   * 通过校验后 resolveBudgets 也必须能吃下同一个值（不允许两层判据漂移）。
const BUDGETS_ACCEPTED = [
  { label: 'undefined（缺省）', value: undefined },
  { label: 'null（关闭覆盖）', value: null },
  { label: '空对象', value: {} },
  { label: '显式正整数', value: { maxActiveTools: 3 } },
  { label: '显式 null 限额', value: { maxListLimit: null } },
]
const BUDGETS_REJECTED = [
  { label: '字符串', value: '8' },
  { label: '数组', value: [8] },
  { label: '数字', value: 8 },
  { label: '布尔', value: true },
]

test('S-U14: validateConfig 接受 budgets 的 undefined / null / {} / 有效显式预算', () => {
  for (const { label, value } of BUDGETS_ACCEPTED) {
    const raw = value === undefined ? {} : { budgets: value }
    assert.doesNotThrow(() => validateConfig(raw), `必须接受 budgets ${label}`)
  }
  assert.equal(validateConfig({}).budgets, undefined, '缺省不得凭空造出 budgets')
  assert.equal(validateConfig({ budgets: null }).budgets, null, 'null 必须原样透传给 resolveBudgets')
  assert.deepEqual(validateConfig({ budgets: { maxActiveTools: 3 } }).budgets, { maxActiveTools: 3 })
})

test('S-U15: budgets 是字符串 / 数组 / 其他非对象时仍被拒（INCOMPATIBLE_COMPOSITION）', () => {
  for (const { label, value } of BUDGETS_REJECTED) {
    assert.throws(() => validateConfig({ budgets: value }),
      (error) => error?.code === 'INCOMPATIBLE_COMPOSITION',
      `budgets 为 ${label} 时必须拒绝`)
  }
})

test('S-U16: 校验层与 resolveBudgets 判据同源 —— 通过校验的值都能被 resolveBudgets 吃下', () => {
  for (const { label, value } of [...BUDGETS_ACCEPTED, ...BUDGETS_REJECTED]) {
    const accepted = BUDGETS_ACCEPTED.some((item) => item.value === value && item.label === label)
    let validationPassed = true
    try {
      validateConfig(value === undefined ? {} : { budgets: value })
    } catch {
      validationPassed = false
    }
    assert.equal(validationPassed, accepted, `validateConfig 对 budgets ${label} 的判定与预期不符`)

    let resolved = true
    try {
      resolveBudgets(value)
    } catch {
      resolved = false
    }
    assert.equal(resolved, accepted, `resolveBudgets 对 budgets ${label} 的判定与校验层漂移`)
  }
})

test('S-U17: budgets 为 null / {} 时硬限额仍默认关闭（不是"被清零"也不是"被启用"）', () => {
  for (const budgets of [null, {}]) {
    const resolved = resolveBudgets(budgets)
    for (const key of OPTIONAL_LIMIT_KEYS) {
      assert.equal(resolved[key], null, `budgets=${JSON.stringify(budgets)} 时 ${key} 应保持关闭`)
    }
    assert.deepEqual(resolved, { ...DEFAULT_BUDGETS }, '缺省覆盖必须精确回落 DEFAULT_BUDGETS')
  }
  // 正控制：显式正整数确实启用同一项，避免上面在空转
  assert.equal(resolveBudgets({ maxActiveTools: 3 }).maxActiveTools, 3)
  assert.equal(resolveBudgets({}).maxActiveTools, null)
})

// Real describe envelope, schema metadata and form controller seam (no rendering).
test('C-U03: 活目录接缝 —— 未选中的第三方工具必须成行且可勾（端到端真实 metadata）', () => {
  const { exports: mod } = loadClient()
  const t = mod.__test
  // 真实 Config → toJSON（describe 发的就是它）→ rehydrate
  const envelope = realSchemaEnvelope(['fixture_alpha', 'fixture_beta'])
  const node = t.alwaysVisibleNode({ schema: envelope }, { rehydrate })
  assert.ok(node !== undefined, 'alwaysVisible 节点必须能从 describe 信封重投影出来')
  assert.deepEqual(node.meta.initialToolChoices.map((c) => c.name), ['fixture_alpha', 'fixture_beta'])

  // 接缝一次归一：宿主的 initialToolChoices/default → 面板的 choices/default
  const meta = t.readMeta(node)
  assert.equal(meta.choices.length, 2)
  assert.ok(meta.default.includes('read'), 'DSH 默认名单来自 meta.default')

  const built = t.buildRows(meta, ['fixture_alpha'])
  const beta = built.rows.find((r) => r.name === 'fixture_beta')
  assert.ok(beta !== undefined, '未选中的目录项不得丢失（否则无法添加第三方工具）')
  assert.equal(beta.selected, false)
  assert.equal(beta.available, true)
  assert.equal(built.missingCount, 0)
})

test('C-U04: 勾选未选中的工具会把它加进名单', () => {
  const { exports: mod } = loadClient()
  const t = mod.__test
  const node = t.alwaysVisibleNode({ schema: realSchemaEnvelope(['fixture_alpha', 'fixture_beta']) }, { rehydrate })
  const meta = t.readMeta(node)
  const current = ['fixture_alpha']
  const next = t.toggleName(current, 'fixture_beta')
  assert.deepEqual([...next], ['fixture_alpha', 'fixture_beta'])
  const built = t.buildRows(meta, next)
  assert.equal(built.rows.find((r) => r.name === 'fixture_beta').selected, true)
})

test('C-U05: 恢复默认取 Config.alwaysVisible.meta.default（完整 CORE），不按当前筛选', () => {
  const { exports: mod } = loadClient()
  const t = mod.__test
  const node = t.alwaysVisibleNode({ schema: realSchemaEnvelope(['fixture_alpha']) }, { rehydrate })
  // 目录里没有 read（它没注册），但它仍是 DSH 默认项，删掉后必须能恢复
  const meta = t.readMeta(node)
  assert.deepEqual([...meta.default], [...DEFAULT_ALWAYS_VISIBLE], '默认名单必须来自 meta.default，而不是目录交集')
  assert.ok(meta.default.includes('read'))
  assert.ok(!meta.choices.some((c) => c.name === 'read'), '目录里确实没有 read（正控制）')
  // 用户把 read 删掉之后，恢复默认仍会把完整的 CORE 写回去
  const reduced = meta.default.filter((n) => n !== 'read')
  assert.equal(t.isDefaultSelection(reduced, meta.default), false)
  assert.ok(t.isDefaultSelection(meta.default, meta.default))
})

test('C-U12: 目录完整性随真实 schema 元数据传递，未确认状态不误报不可用', () => {
  const { exports: mod } = loadClient()
  const t = mod.__test
  const schema = buildConfig(Schema)
  publishToolChoices(schema, ['registered'], { complete: true })
  const node = t.alwaysVisibleNode({ schema: schema.toJSON() }, { rehydrate })
  const meta = t.readMeta(node)
  assert.equal(meta.catalogComplete, true)
  const actual = t.buildRows(meta, ['registered', 'missing'])
  assert.equal(actual.selectedCount, 2)
  assert.equal(actual.missingCount, 1)
  assert.equal(actual.unknownCount, 0)
  assert.equal(actual.rows.find(row => row.name === 'registered').status, 'registered')
  assert.equal(actual.rows.find(row => row.name === 'missing').status, 'unregistered')
  publishToolChoices(schema, ['registered'], { complete: false })
  const partialMeta = t.readMeta(t.alwaysVisibleNode({ schema: schema.toJSON() }, { rehydrate }))
  const partial = t.buildRows(partialMeta, ['missing'])
  assert.equal(partial.rows.find(row => row.name === 'missing').status, 'unknown')
  assert.equal(partial.missingCount, 0)
  assert.equal(actual.rows.filter(row => row.available).length, 1, '未登记的已选项不属于目录计数')
  assert.equal(partial.rows.filter(row => row.available).length, 1, '未确认的已选项不属于目录计数')
  assert.equal(t.readMeta(undefined).catalogComplete, false)
})

test('C-U11: 可选功能默认值与 Config 一致，保存只修改指定字段', async () => {
  const { exports: mod } = loadClient()
  const t = mod.__test
  const config = buildConfig(Schema)
  assert.equal(config.dict.initialToolsEnabled.meta.default, true)
  assert.equal(config.dict.alwaysAllowPresetTools.meta.default, true)
  assert.equal(config.dict.gateOwnScopeTools.meta.default, true)
  const states = Object.fromEntries(t.featureChoices({}).map(([key, _label, _help, checked]) => [key, checked]))
  assert.deepEqual(states, { initialToolsEnabled: true, alwaysAllowPresetTools: true, gateOwnScopeTools: true, tolerantLoadProtected: true, respectAlwaysVisible: false })
  // 已删除的旧开关不得回到 Config（面板与 schema 同源）。
  for (const key of ['ptcCompatibility', 'compactBuiltinToolDescriptions', 'compactBuiltinToolOverrides',
    'requireTrustedEpoch', 'requireTrustedEpochForSubagents']) {
    assert.equal(config.dict[key], undefined, `${key} 已删除，不应再出现在 Config 里`)
  }
  const enabled = t.featureChoices({ initialToolsEnabled: false })
  assert.equal(enabled.find(row => row[0] === 'initialToolsEnabled')[3], false)
  const calls = []
  const form = { mutate: async ops => { calls.push(JSON.parse(JSON.stringify(ops))); return true } }
  assert.equal(await t.saveSetting(form, 'tolerantLoadProtected', false), true)
  assert.deepEqual(calls, [[{ op: 'set', path: ['tolerantLoadProtected'], value: false }]])
  assert.equal(await t.saveSetting(form, 'frameworkRetained', []), false)
  assert.equal(calls.length, 1, '页面不得写可信框架字段')
  assert.equal(await t.saveSetting(form, 'alwaysAllowPresetTools', false), true)
  assert.deepEqual(calls[1], [{ op: 'set', path: ['alwaysAllowPresetTools'], value: false }])
  // 已删除的旧键不再有保存通道：页面写不了，也不会被当成新字段。
  assert.equal(await t.saveSetting(form, 'requireTrustedEpoch', true), false)
  assert.equal(await t.saveSetting(form, 'compactBuiltinToolOverrides', { read: true }), false)
  assert.equal(calls.length, 2, '已删除的键不得产生写入')
  assert.equal(await t.saveSetting({ mutate: async () => false }, 'initialToolsEnabled', false), false)
  await assert.rejects(() => t.saveSetting({ mutate: async () => { throw new Error('write rejected') } }, 'tolerantLoadProtected', false), /write rejected/)
})

test('C-U06: getSnapshot 身份稳定 —— 同输入必须返回同一引用（否则 useSyncExternalStore 无限重渲染）', () => {
  const { exports: mod } = loadClient()
  const envelope = realSchemaEnvelope(['fixture_alpha'])
  const { ctx, setMirror } = fakeCtx(envelope, ['fixture_alpha'], async () => true)
  const source = mod.__test.createSnapshotSource(ctx)

  const a = source.getSnapshot()
  assert.equal(a.writable, true, '保留宿主可写状态供功能开关禁用判据使用')
  const b = source.getSnapshot()
  assert.equal(a, b, '连续两次 getSnapshot 必须是同一对象')

  // 上游换了快照引用 → 必须产出新对象（否则面板永远不更新）
  setMirror(2)
  const c = source.getSnapshot()
  assert.notEqual(a, c, '上游快照引用变化后必须换新对象')
  assert.equal(source.getSnapshot(), c, '换过之后又要稳定下来')
})

test('C-U07: 订阅函数稳定绑定，装配时只订阅一次', () => {
  const { exports: mod } = loadClient()
  const envelope = realSchemaEnvelope(['fixture_alpha'])
  let subscribes = 0
  const formState = { status: 'ready', value: { alwaysVisible: [] }, revision: 1, writable: true }
  const mirrorState = { view: { namespaces: [{ ns: 'tool-search', schema: envelope, value: { alwaysVisible: [] }, revision: 1, writable: true }] } }
  const ctx = {
    configForms: {
      describe: () => ({ getSnapshot: () => mirrorState, subscribe: () => { subscribes += 1; return () => {} } }),
      get: () => ({ getSnapshot: () => formState, subscribe: () => { subscribes += 1; return () => {} }, mutate: async () => true }),
    },
    settingsSchema: { rehydrate },
  }
  const source = mod.__test.createSnapshotSource(ctx)
  assert.equal(subscribes, 0, '创建快照源本身不订阅')
  const off = source.subscribe(() => {})
  assert.equal(subscribes, 2, '一次 subscribe 同时挂镜像与表单两条')
  off()
  const Root = mod.__test.createTabRoot(ctx, (k) => k)
  assert.equal(typeof Root, 'function')
  assert.equal(subscribes, 2, '组件装配不应额外订阅（服务在组件函数外已固定）')
})

test('C-U08: 面板叶子把目录里的可选项折成可勾选行（含未选中的第三方工具）', () => {
  const { exports: mod } = loadClient()
  const t = mod.__test
  const envelope = realSchemaEnvelope(['fixture_alpha', 'fixture_beta'])
  const { ctx } = fakeCtx(envelope, ['fixture_alpha'], async () => true)
  const source = t.createSnapshotSource(ctx)
  const snapshot = source.getSnapshot()
  const built = t.buildRows(snapshot.meta, snapshot.value.alwaysVisible)
  assert.equal(built.rows.length, 2)
  assert.ok(built.rows.some((r) => r.name === 'fixture_beta' && !r.selected),
    '未选中的第三方工具必须可勾')
  assert.deepEqual([...built.fixed], [...FIXED_ENTRY_NAMES])
  // 这里只测元数据接线；组件渲染的独立门禁需要真实 React。
  assert.equal(typeof t.SettingsPanel, 'function')
})

test('C-U13: all editable Config fields have a save path; trusted framework stays read-only', async () => {
  const { exports: mod } = loadClient()
  const t = mod.__test
  const calls = []
  const form = { mutate: async ops => { calls.push(ops); return true } }
  const values = { alwaysVisible: [], initialToolsEnabled: false, alwaysAllowPresetTools: false, gateOwnScopeTools: false,
    tolerantLoadProtected: false,
    respectAlwaysVisible: true, locale: 'zh', budgets: { maxActiveTools: 3 }, categoryConfig: {},
    disabledPresets: ['minimal'] }
  const schema = buildConfig(Schema)
  assert.deepEqual(Object.keys(schema.dict).sort(), [...Object.keys(values), 'frameworkRetained'].sort())
  const snapshot = t.createSnapshotSource(fakeCtx(schema.toJSON(), [], form.mutate).ctx).getSnapshot()
  for (const [key, value] of Object.entries(values)) {
    assert.equal(await t.saveSetting(form, key, value, snapshot), true, `${key} missing from settings save path`)
  }
  assert.equal(await t.saveSetting(form, 'frameworkRetained', ['read']), false)
  assert.equal(calls.length, Object.keys(values).length)
})

test('C-U15: omitted alwaysVisible renders real schema default, not an empty list', () => {
  const { exports: mod } = loadClient()
  const { ctx } = fakeCtx(realSchemaEnvelope(['read']), undefined, async () => true)
  const snapshot = mod.__test.createSnapshotSource(ctx).getSnapshot()
  assert.deepEqual([...snapshot.value.alwaysVisible], [...DEFAULT_ALWAYS_VISIBLE])
  assert.equal(snapshot.metaAvailable, true)
})

test('C-U15b: omitted disabledPresets renders the schema default, not an empty list', () => {
  const { exports: mod } = loadClient()
  const t = mod.__test
  const { ctx } = fakeCtx(realSchemaEnvelope(['read']), undefined, async () => true)
  const snapshot = mod.__test.createSnapshotSource(ctx).getSnapshot()
  // 空数组有明确语义（所有 preset 恢复发现），不能当"未设置"：显式写成 [] 才显示 []。
  assert.deepEqual([...snapshot.value.disabledPresets], ['minimal'], '未设置时显示 Config 默认值')
  assert.deepEqual([...snapshot.disabledPresetsDefault], ['minimal'])
  assert.deepEqual([...t.schemaDefaultOf(t.rehydratedDict({ schema: realSchemaEnvelope([]) }, { rehydrate }), 'disabledPresets')], ['minimal'])
  assert.deepEqual([...t.schemaDefaultOf(undefined, 'disabledPresets')], [], '拿不到 schema 时不猜默认值')
})

test('C-U16: advanced validation follows real host metadata and blocks invalid activation config', () => {
  const { exports: mod } = loadClient()
  const t = mod.__test
  const node = t.alwaysVisibleNode({ schema: realSchemaEnvelope([]) }, { rehydrate })
  const constraints = t.readMeta(node).constraints
  assert.ok(constraints.budgetKeys.includes('maxActiveTools'))
  for (const value of [{ maxActiveTools: 2 }, { maxLoadBatch: null }, null, {}]) assert.equal(t.validAdvancedSetting('budgets', value, constraints), true)
  for (const value of [{ unknown: 1 }, { maxActiveTools: 0 }, { maxActiveTools: 1.5 }, { defaultSearchLimit: null }, [], 'bad']) assert.equal(t.validAdvancedSetting('budgets', value, constraints), false)
  assert.equal(t.validAdvancedSetting('categoryConfig', { files: { title: 'Files', capabilitySummary: 'Read' } }, constraints), true)
  for (const value of [{ bad: { title: 'Bad', capabilitySummary: 'Bad' } }, { files: { title: 'Files' } }, null]) assert.equal(t.validAdvancedSetting('categoryConfig', value, constraints), false)
  assert.equal(t.validAdvancedSetting('locale', 'zh', constraints), true)
  assert.equal(t.validAdvancedSetting('locale', 'invalid', constraints), false)
  // disabledPresets：只校验"非空字符串数组"，不猜宿主有哪些 preset。
  for (const value of [[], ['minimal'], ['minimal', 'ptc']]) assert.equal(t.validAdvancedSetting('disabledPresets', value, constraints), true)
  for (const value of [[''], ['  '], [1], 'minimal', {}, null]) assert.equal(t.validAdvancedSetting('disabledPresets', value, constraints), false)
})

test('S-U18: 宿主已保存的三个兼容键在编辑框不可见；只改按需限额后仍逐值回写', async () => {
  const node = model.alwaysVisibleNode({ schema: realSchemaEnvelope([]) }, { rehydrate })
  const meta = model.readMeta(node)
  const hidden = { initialSchemaTargetTokens: 900, maxInitialBytes: 1900, maxSkillBytesPerLoad: null }
  let budgets = { ...hidden, maxActiveTools: 7 }
  const snapshot = () => ({ meta, value: { budgets } })
  const form = { mutate: async ([edit]) => { budgets = JSON.parse(JSON.stringify(edit.value)); return true } }
  assert.deepEqual([...meta.constraints.deprecatedBudgetKeys].sort(), ['initialSchemaTargetTokens', 'maxInitialBytes'])
  assert.deepEqual([...meta.constraints.domainOnlyBudgetKeys], ['maxSkillBytesPerLoad'])
  const groups = Object.fromEntries(model.budgetKeyGroups(meta.constraints))
  assert.deepEqual([...groups.session].sort(), ['candidateTtlMs', 'listCursorTtlMs'])
  assert.ok(groups.turn.includes('maxActiveTools'))
  assert.ok(groups.turn.includes('maxInitialCategories'))
  for (const key of Object.keys(hidden)) {
    assert.equal([...groups.turn, ...groups.session].includes(key), false)
    assert.equal(model.validAdvancedSetting('budgets', { [key]: 42 }, meta.constraints), false)
  }
  const draft = model.budgetEditorValue(budgets, meta.constraints)
  assert.deepEqual({ ...draft }, { maxActiveTools: 7 })
  assert.equal(await model.saveSetting(form, 'budgets', { ...draft, maxActiveTools: 2 }, snapshot()), true)
  assert.deepEqual(budgets, { ...hidden, maxActiveTools: 2 })
  assert.deepEqual(validateConfig({ budgets }).budgets, budgets)
  assert.equal(resolveBudgets(budgets).maxInitialBytes, hidden.maxInitialBytes)
})

test('C-U09: 快照源不吞错误 —— mutate 的两条失败路径都不产生未处理拒绝', async () => {
  const envelope = realSchemaEnvelope(['fixture_alpha'])
  let unhandled = false
  const onUnhandled = () => { unhandled = true }
  process.on('unhandledRejection', onUnhandled)
  try {
    // 返回 false：装配点如实呈现"未保存"
    const ok1 = fakeCtx(envelope, [], async () => false)
    assert.equal(await ok1.ctx.configForms.get('tool-search').mutate([]), false)
    // 抛错：createTabRoot 的 write() 内部 try/catch 兜住并记 logSaveFailure；
    // 这里验证 controller 契约本身不静默吞错（错误确实冒到调用方，由上层处理）。
    const boom = fakeCtx(envelope, [], async () => { throw new Error('boom') })
    await assert.rejects(
      () => boom.ctx.configForms.get('tool-search').mutate([]),
      /boom/,
      'mutate 的拒绝必须能被上层捕获，而不是变成未处理拒绝',
    )
    await new Promise((r) => setImmediate(r))
    assert.equal(unhandled, false, '不得产生未处理拒绝')
  } finally {
    process.off('unhandledRejection', onUnhandled)
  }
})
