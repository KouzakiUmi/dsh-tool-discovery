// Render the shipped component with actual React hooks, effects and unmount semantics.
// Host instances are an object tree, not a browser DOM. Missing renderer dependencies fail the suite.
import test from 'node:test'
import assert from 'node:assert/strict'
import { dshModule, installRoot, probeHost } from '../../contracts/install-resolver.mjs'
import { loadClient as loadShipped } from './client-loader.mjs'
import { realSchemaEnvelope, fakeCtx } from './client-host-fixture.mjs'

const { root, missing } = probeHost(installRoot(), ['react', 'react-reconciler', 'react-reconciler/constants'])
if (missing.length) throw new Error(`Real React rendering requires these modules in DSH_INSTALL_ROOT (${root}): ${missing.join(', ')}. No render assertions ran.`)
const React = (await import(dshModule('react'))).default
const Reconciler = (await import(dshModule('react-reconciler'))).default
const constants = (await import(dshModule('react-reconciler/constants'))).default
const loadClient = options => loadShipped({ ...options, react: React })

function createHostConfig (DefaultEventPriority) {
  let updatePriority = DefaultEventPriority
  return {
    supportsMutation: true,
    supportsPersistence: false,
    supportsHydration: false,
    isPrimaryRenderer: true,
    noTimeout: -1,
    scheduleTimeout: setTimeout,
    cancelTimeout: clearTimeout,
    scheduleMicrotask: queueMicrotask,
    supportsMicrotasks: true,
    createInstance (type, props) { return { type, props, children: [] } },
    createTextInstance (text) { return { text } },
    appendInitialChild (parent, child) { parent.children.push(child) },
    appendChild (parent, child) { parent.children.push(child) },
    appendChildToContainer (container, child) { container.children.push(child) },
    insertBefore (parent, child, before) {
      const index = parent.children.indexOf(before)
      parent.children.splice(index < 0 ? parent.children.length : index, 0, child)
    },
    insertInContainerBefore (container, child, before) {
      const index = container.children.indexOf(before)
      container.children.splice(index < 0 ? container.children.length : index, 0, child)
    },
    removeChild (parent, child) {
      const index = parent.children.indexOf(child)
      if (index >= 0) parent.children.splice(index, 1)
    },
    removeChildFromContainer (container, child) {
      const index = container.children.indexOf(child)
      if (index >= 0) container.children.splice(index, 1)
    },
    clearContainer (container) { container.children.length = 0 },
    detachDeletedInstance () {},
    commitTextUpdate (textInstance, _oldText, newText) { textInstance.text = newText },
    resetTextContent (textInstance) { textInstance.text = '' },
    commitMount () {},
    commitUpdate () {},
    hideInstance () {},
    unhideInstance () {},
    hideTextInstance () {},
    unhideTextInstance () {},
    finalizeInitialChildren () { return false },
    shouldSetTextContent () { return false },
    getRootHostContext () { return {} },
    getChildHostContext (parentContext) { return parentContext },
    getPublicInstance (instance) { return instance },
    prepareForCommit () { return null },
    resetAfterCommit () {},
    preparePortalMount () {},
    getCurrentEventPriority () { return DefaultEventPriority },
    getCurrentUpdatePriority () { return updatePriority },
    setCurrentUpdatePriority (next) { updatePriority = next },
    resolveUpdatePriority () { return updatePriority || DefaultEventPriority },
    shouldAttemptEagerTransition () { return false },
    requestPostPaintCallback () {},
    trackSchedulerEvent () {},
    resolveEventType () { return null },
    resolveEventTimeStamp () { return -1.1 },
    maySuspendCommit () { return false },
    preloadInstance () { return true },
    startSuspendingCommit () {},
    suspendInstance () {},
    waitForCommitToBeReady () { return null },
    NotPendingTransition: null,
    HostTransitionContext: React.createContext(null),
    resetFormInstance () {},
  }
}

/** 渲染器：render/unmount 都同步落盘，flush() 负责跑完 passive effects。 */
function createRenderer () {
  const reconciler = Reconciler(createHostConfig(constants.DefaultEventPriority))
  const container = { type: 'root', children: [] }
  const root = reconciler.createContainer(
    container,
    constants.ConcurrentRoot,
    null,
    false,
    null,
    'dsh-tool-discovery-test',
    (error) => { throw error },
    null,
    (error) => { throw error },
    null,
    null,
  )
  return {
    container,
    reconciler,
    render (element) {
      reconciler.flushSyncFromReconciler(() => { reconciler.updateContainer(element, root, null, null) })
      reconciler.flushPassiveEffects()
    },
    unmount () {
      reconciler.flushSyncFromReconciler(() => { reconciler.updateContainer(null, root, null, null) })
      reconciler.flushPassiveEffects()
    },
    flush () { reconciler.flushPassiveEffects() },
  }
}

/** 让 React 默认优先级的更新真正落盘（调度器走 MessageChannel，需要几轮宏任务）。 */
async function settle () {
  for (let i = 0; i < 5; i++) {
    await new Promise((resolve) => setImmediate(resolve))
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

/** 假定时器：只装进 vm sandbox，宿主全局定时器不受影响。 */
function fakeClock () {
  let seq = 0
  const pending = new Map()
  return {
    setTimeout (fn, ms) {
      const id = ++seq
      pending.set(id, { fn, ms })
      return id
    },
    clearTimeout (id) { pending.delete(id) },
    pending,
    count () { return pending.size },
    tick (ms) {
      for (const [id, timer] of [...pending.entries()]) {
        if (timer.ms <= ms) { pending.delete(id); timer.fn() }
      }
    },
  }
}

/** 可控 Promise：保存通道未决时用来制造"卸载后 Promise 才落地"的窗口。 */
function deferredPromise () {
  let resolve
  let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

/** 宿主树遍历：按谓词找第一个节点。 */
function findNode (root, predicate) {
  let hit
  const visit = (node) => {
    if (hit !== undefined || node == null || typeof node !== 'object') return
    if (predicate(node)) { hit = node; return }
    for (const child of node.children ?? []) visit(child)
  }
  visit(root)
  return hit
}

/** 节点文本（递归拼接文本子节点）。 */
function textOf (node) {
  if (node == null || typeof node !== 'object') return ''
  if (typeof node.text === 'string') return node.text
  return (node.children ?? []).map(textOf).join('')
}

/** 每个 JSON 设置区块的可见状态：保存按钮是否禁用、是否给出 jsonInvalidNow。 */
function jsonSections (root) {
  const found = []
  const visit = (node) => {
    if (node == null || typeof node !== 'object') return
    if (node.type === 'section') {
      const textarea = node.children.find((child) => child?.type === 'textarea')
      if (textarea !== undefined) {
        const buttons = []
        const collect = (current) => {
          if (current == null || typeof current !== 'object') return
          if (current.type === 'button') buttons.push(current)
          for (const child of current.children ?? []) collect(child)
        }
        collect(node)
        found.push({
          name: String(textarea.props.id).replace('tool-discovery-', ''),
          invalid: textarea.props['aria-invalid'] === 'true',
          applyDisabled: buttons.map((button) => button.props.disabled === true),
          alerts: node.children.filter((child) => child?.props?.role === 'alert').map(textOf),
        })
      }
    }
    for (const child of node.children ?? []) visit(child)
  }
  visit(root)
  return found
}

test('C-U27: rendered effect badge titles resolve in both dictionaries', () => {
  const { exports: mod } = loadClient()
  const t = mod.__test
  for (const dictionary of [t.zh, t.en]) {
    const renderer = createRenderer()
    const seen = new Set()
    renderer.render(React.createElement(t.SettingsPanel, {
      t: (key) => { assert.equal(typeof dictionary[key], 'string', `missing translation: ${key}`); seen.add(key); return dictionary[key] },
      snapshot: { status: 'ready', writable: true, value: {}, meta: { choices: [], default: [], constraints: {} } },
      error: null, notice: null, busy: false,
      onToggle () {}, onBulk () {}, onRestore () {}, onFeature () {}, onDescriptionTool () {}, onSetting () {},
      draftStore: t.createDraftStore(),
    }))
    for (const kind of ['Reload', 'Session', 'Turn']) assert.ok(seen.has(`fx${kind}Title`))
    renderer.unmount()
  }
})

// ---------------------------------------------------------------------------
// 组件树回归（真实 React 渲染）：JSON 草稿形状校验 + 保存生命周期守卫
// ---------------------------------------------------------------------------

/** 渲染面板并返回每个 JSON 设置区块的可见状态。 */
function renderJsonSections (t, drafts) {
  const constraints = { budgetKeys: ['maxActiveTools'], optionalLimitKeys: [], categoryKeys: ['files'] }
  const snapshot = {
    status: 'ready',
    writable: true,
    value: { alwaysVisible: [], budgets: null, categoryConfig: {} },
    meta: { choices: [], default: [], constraints },
  }
  const draftStore = t.createDraftStore()
  for (const [name, text] of Object.entries(drafts)) {
    draftStore.write(name, snapshot.value[name] ?? (name === 'budgets' ? null : {}), text)
  }
  const renderer = createRenderer()
  renderer.render(React.createElement(t.SettingsPanel, {
    t: (key) => key,
    snapshot,
    error: null,
    notice: null,
    busy: false,
    onToggle () {},
    onBulk () {},
    onRestore () {},
    onFeature () {},
    onDescriptionTool () {},
    onSetting () {},
    draftStore,
  }))
  const sections = jsonSections(renderer.container)
  renderer.unmount()
  return sections
}

test('C-U22: JSON 草稿的形状错与语法错一样禁用保存并给出 jsonInvalidNow', () => {
  const { exports: mod } = loadClient()
  const t = mod.__test

  // 形状错：budgets=[]（数组）。此前 parseDraft 返回 null，saveBlocked 只认 undefined，
  // 结果按钮可点且没有实时错误 —— 用户要点保存后才被后续校验拒绝。
  let sections = renderJsonSections(t, { budgets: '[]' })
  const budgetsArray = sections.find((section) => section.name === 'budgets')
  assert.deepEqual(budgetsArray.applyDisabled, [true], '数组形状必须禁用保存')
  assert.deepEqual(budgetsArray.alerts, ['jsonInvalidNow'], '形状错必须给出实时错误')
  assert.equal(budgetsArray.invalid, true, '形状错必须标出 aria-invalid')
  const categoryOk = sections.find((section) => section.name === 'categoryConfig')
  assert.deepEqual(categoryOk.applyDisabled, [false], '另一个合法字段不受牵连')
  assert.deepEqual(categoryOk.alerts, [])

  // 形状错：categoryConfig=null
  sections = renderJsonSections(t, { categoryConfig: 'null' })
  const categoryNull = sections.find((section) => section.name === 'categoryConfig')
  assert.deepEqual(categoryNull.applyDisabled, [true], 'categoryConfig=null 必须禁用保存')
  assert.deepEqual(categoryNull.alerts, ['jsonInvalidNow'], 'categoryConfig=null 必须给出实时错误')

  // 语法错：同样禁用保存并报错
  sections = renderJsonSections(t, { budgets: '{oops' })
  const budgetsBroken = sections.find((section) => section.name === 'budgets')
  assert.deepEqual(budgetsBroken.applyDisabled, [true], '语法错必须禁用保存')
  assert.deepEqual(budgetsBroken.alerts, ['jsonInvalidNow'], '语法错必须给出实时错误')

  // budgets=null 合法（关闭覆盖）：不得禁用、不得报错。
  sections = renderJsonSections(t, { budgets: 'null' })
  const budgetsNull = sections.find((section) => section.name === 'budgets')
  assert.deepEqual(budgetsNull.applyDisabled, [false], 'budgets=null 合法：保存不得禁用')
  assert.deepEqual(budgetsNull.alerts, [], 'budgets=null 不得报错')

  // 最终防线不变：合法形状之外的深层校验仍由 validAdvancedSetting 兜底。
  const constraints = { budgetKeys: ['maxActiveTools'], optionalLimitKeys: [], categoryKeys: ['files'] }
  assert.equal(t.validAdvancedSetting('budgets', null, constraints), true)
  assert.equal(t.validAdvancedSetting('categoryConfig', null, constraints), false)
  assert.equal(t.validAdvancedSetting('budgets', [], constraints), false)
})

/** 装一个真实 Root：面板 + 保存通道（mutate 由可控 Promise 驱动）。 */
function mountRoot (mod, mutate) {
  const envelope = realSchemaEnvelope(['fixture_alpha'])
  const { ctx } = fakeCtx(envelope, ['fixture_alpha'], mutate)
  const Root = mod.__test.createTabRoot(ctx, (key) => key)
  const renderer = createRenderer()
  renderer.render(React.createElement(Root))
  const toggle = findNode(renderer.container, (node) => node?.props?.role === 'switch')
  assert.ok(toggle !== undefined, '面板必须有可触发的功能开关')
  return { renderer, toggle }
}

test('C-U23: 保存 Promise 未决时卸载 —— 不得新建定时器，也不得再更新已卸载的组件', async () => {
  // 成功路径：Promise 落地时组件已卸载。
  const clock = fakeClock()
  const { exports: mod } = loadClient({ globals: { setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout } })
  const deferred = deferredPromise()
  const { renderer, toggle } = mountRoot(mod, () => deferred.promise)
  toggle.props.onClick() // → write → mutate 挂起
  renderer.unmount() // 卸载：清定时器 + 标记未挂载
  deferred.resolve(true) // 保存结果此刻才落地
  await settle()
  assert.equal(clock.count(), 0, '卸载后不得新建 3 秒自动消失定时器')
  clock.tick(3000) // 若定时器被创建，这里会回调到已卸载的组件
  assert.equal(clock.count(), 0)

  // 失败路径：同样不得在卸载后更新状态。
  const clock2 = fakeClock()
  const { exports: mod2 } = loadClient({ globals: { setTimeout: clock2.setTimeout, clearTimeout: clock2.clearTimeout } })
  const deferred2 = deferredPromise()
  const second = mountRoot(mod2, () => deferred2.promise)
  second.toggle.props.onClick()
  second.renderer.unmount()
  deferred2.resolve(false)
  await settle()
  assert.equal(clock2.count(), 0, '卸载后的失败路径也不得留下定时器')
})

test('C-U24: 挂载时的保存仍给出提示并自动消失；卸载清掉已有定时器', async () => {
  const clock = fakeClock()
  const { exports: mod } = loadClient({ globals: { setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout } })
  const deferred = deferredPromise()
  const { renderer, toggle } = mountRoot(mod, () => deferred.promise)

  toggle.props.onClick()
  deferred.resolve(true)
  await settle()
  assert.equal(clock.count(), 1, '保存成功后应有一个 3 秒自动消失定时器')
  assert.ok(textOf(renderer.container).includes('saved'), '保存成功后必须显示已保存提示')

  clock.tick(3000)
  await settle()
  assert.equal(clock.count(), 0, '定时器触发后不应残留')
  assert.ok(!textOf(renderer.container).includes('saved'), '3 秒后提示必须自动消失')

  // 再保存一次并卸载：卸载必须清掉已存在的定时器。
  const again = findNode(renderer.container, (node) => node?.props?.role === 'switch')
  again.props.onClick()
  await settle()
  assert.equal(clock.count(), 1)
  renderer.unmount()
  assert.equal(clock.count(), 0, '卸载时必须清掉已有定时器')
})
