// rc.1 mask.mjs 等价契约：安装、admitted 披露、撤权遮蔽、第三方限制与会话隔离。
// 已删的逐字冻结 wire、epoch 屏障、SDK/provider 注入拦截无 rc.1 等价目标；
// 宿主拥有声明，本插件只控制 registry 掩码与 admission，不拦截任意 provider 声明。
import test from 'node:test'
import assert from 'node:assert/strict'
import { executeToolCall } from './harness.mjs'
import { dshModule, hasDshModule } from '../../contracts/install-resolver.mjs'
import { setup, agentFor, turn, call, queueResponse, store, namesAt, resultFor, textOf, registerTool, entries } from './rc1-helpers.mjs'

test('rc.1 mask: global 隐藏、own 可见但未 admission 拒绝、load 下一步披露', async t => {
  const boot = await setup(t)
  const agent = await agentFor(t, boot, 'mask-admission')
  queueResponse({ toolCalls: [call('guess-global', 'fixture_hidden_inherited', { text: 'no' }), call('guess-own', 'fixture_hidden_scope', { text: 'no' })] })
  queueResponse({ toolCalls: [call('load-global', 'tool_load', { names: ['fixture_hidden_inherited'] }), call('same-step', 'fixture_hidden_inherited', { text: 'no' })] })
  queueResponse({ toolCalls: [call('next-step', 'fixture_hidden_inherited', { text: 'yes' })] })
  queueResponse({ text: 'done' })
  await turn(agent)
  assert.equal(store.requests.length, 4)
  assert.deepEqual(namesAt(0).sort(), [...entries, 'fixture_hidden_scope'].sort())
  assert.equal(namesAt(1).includes('fixture_hidden_inherited'), false)
  assert.equal(namesAt(2).includes('fixture_hidden_inherited'), true)
  for (const id of ['guess-global', 'guess-own', 'same-step']) assert.equal(store.bodyCount(id), 0, id)
  assert.match(textOf(resultFor(agent, 'guess-own')), /not admitted/)
  assert.equal(store.bodyCount('next-step'), 1)
  const discovery = boot.ctx.get('progressiveDiscovery')
  const filters = discovery.mask.filtersFor(agent)
  const installed = [...boot.ctx.tools.layers.peek(agent).restrictions.values()].filter(filter => filters.has(filter))
  assert.equal(installed.length, 1, 'exactly one current owned restriction remains installed after replacement')
  assert.ok(discovery.mask.ownedFilters().includes(installed[0]))
  assert.ok(discovery.tracker.get(agent.session.id, 'fixture_hidden_inherited'))
})

test('own-scope admission during one model step only applies on the next step', async t => {
  const boot = await setup(t)
  const agent = await agentFor(t, boot, 'mask-own-step')
  queueResponse({ toolCalls: [
    call('load-own', 'tool_load', { names: ['fixture_hidden_scope'] }),
    call('same-step-own', 'fixture_hidden_scope', { text: 'no' }),
  ] })
  queueResponse({ toolCalls: [call('next-step-own', 'fixture_hidden_scope', { text: 'yes' })] })
  queueResponse({ text: 'done' })
  await turn(agent)
  assert.ok(namesAt(0).includes('fixture_hidden_scope'), 'own-scope tools are declared by the host')
  assert.equal(store.bodyCount('same-step-own'), 0)
  assert.match(textOf(resultFor(agent, 'same-step-own')), /loaded during this request/)
  assert.equal(store.bodyCount('next-step-own'), 1)
})

test('Alpha 3: an included registry is discoverable and remains subject to peer restrictions',
  { skip: !hasDshModule('@deepseek-ai/dsh-tool-registry-native') }, async t => {
    const boot = await setup(t)
    const { defineTool } = await import(dshModule('@deepseek-ai/dsh-tools'))
    const included = defineTool({
      name: 'fixture_included', description: 'Included test tool', parameters: {},
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      execute: async () => 'included result',
    })
    const remove = boot.ctx.tools.include({
      get: name => name === included.name ? included : undefined,
      getAll: () => [included],
      include() { throw new Error('Fixture does not support adding registry sources') },
    })
    t.after(remove)
    const admitted = await agentFor(t, boot, 'include-load')
    const restricted = await agentFor(t, boot, 'include-peer-restriction')
    t.after(restricted.ctx.tools.restrict({ deny: [included.name] }))
    const discovery = boot.ctx.get('progressiveDiscovery')
    const catalog = agent => discovery.sessions.get(agent.session.id).engine.getCatalog()
    assert.ok(catalog(admitted).byName.has(included.name))
    assert.equal(catalog(restricted).byName.has(included.name), false)
    queueResponse({ toolCalls: [call('load-included', 'tool_load', { names: [included.name] })] })
    queueResponse({ toolCalls: [call('call-included', included.name)] })
    queueResponse({ text: 'done' })
    await turn(admitted)
    assert.equal(namesAt(0).includes(included.name), false)
    assert.equal(namesAt(1).includes(included.name), true)
    assert.equal(textOf(resultFor(admitted, 'call-included')), 'included result')
    assert.equal(boot.ctx.tools.get(included.name, restricted), undefined)
  })

test('Alpha 3: per-Agent registry entries become discoverable as host availability changes',
  { skip: !hasDshModule('@deepseek-ai/dsh-tool-registry-native') }, async t => {
    const boot = await setup(t)
    const { AgentToolRegistry } = await import(dshModule('@deepseek-ai/dsh-tools/pipeline'))
    const { defineTool } = await import(dshModule('@deepseek-ai/dsh-tools'))
    const source = new AgentToolRegistry()
    const spec = {
      name: 'fixture_dynamic', description: 'Tool supplied when the fixture is ready', parameters: {},
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      execute: async () => 'fixture was available',
    }
    const tool = defineTool(spec)
    let removeTool = source.register(tool)
    t.after(() => removeTool())
    t.after(boot.ctx.tools.include(source))
    const agent = await agentFor(t, boot, 'available-when-ready')
    const other = await agentFor(t, boot, 'never-ready')
    const discovery = boot.ctx.get('progressiveDiscovery')
    const catalog = target => discovery.sessions.get(target.session.id).engine.getCatalog()
    assert.equal(catalog(agent).byName.has(tool.name), false)
    source.set(agent, [tool.name])
    queueResponse({ toolCalls: [call('load-dynamic', 'tool_load', { names: [tool.name] })] })
    queueResponse({ toolCalls: [call('use-dynamic', tool.name)] })
    queueResponse({ text: 'done' })
    await turn(agent)
    assert.equal(namesAt(0).includes(tool.name), false)
    assert.equal(namesAt(1).includes(tool.name), true)
    assert.equal(textOf(resultFor(agent, 'use-dynamic')), 'fixture was available')
    assert.equal(catalog(other).byName.has(tool.name), false)
    removeTool()
    let calls = 0
    removeTool = source.register(defineTool({ ...spec, execute: async () => {
      calls++
      return 'fixture version two'
    } }))
    const stale = await executeToolCall(boot.ctx, { agent, name: tool.name, callId: 'before-reload',
      signal: new AbortController().signal })
    assert.equal(stale.isError, true, 'new definition cannot use earlier admission')
    assert.match(textOf(stale), /changed after admission/)
    assert.equal(calls, 0)
    queueResponse({ toolCalls: [call('reload-dynamic', 'tool_load', { names: [tool.name] })] })
    queueResponse({ toolCalls: [call('use-new-dynamic', tool.name)] })
    queueResponse({ text: 'reloaded' })
    await turn(agent)
    assert.equal(calls, 1)
    assert.equal(textOf(resultFor(agent, 'use-new-dynamic')), 'fixture version two')
    source.set(agent, [])
    queueResponse({ text: 'availability ended' })
    await turn(agent)
    assert.equal(catalog(agent).byName.has(tool.name), false)
    assert.equal(discovery.tracker.get(agent.session.id, tool.name), undefined)
  })

test('rc.1 mask: 宿主撤销可见权后不再披露或执行，解除限制仍须重新 load', async t => {
  const boot = await setup(t)
  const name = 'fixture_hidden_inherited', agent = await agentFor(t, boot, 'mask-revoke')
  queueResponse({ toolCalls: [call('load', 'tool_load', { names: [name] })] })
  queueResponse({ toolCalls: [call('before', name, { text: 'yes' })] })
  queueResponse({ text: 'done' })
  await turn(agent)
  assert.equal(namesAt(1).includes(name), true)
  assert.equal(store.bodyCount('before'), 1)
  const lift = agent.ctx.tools.restrict({ deny: [name] })
  t.after(lift)
  const offset = store.requests.length
  queueResponse({ toolCalls: [call('blocked-load', 'tool_load', { names: [name] }), call('revoked', name, { text: 'no' })] })
  queueResponse({ text: 'denied' })
  await turn(agent)
  assert.equal(namesAt(offset).includes(name), false)
  assert.equal(store.bodyCount('revoked'), 0)
  assert.equal(JSON.parse(textOf(resultFor(agent, 'blocked-load'))).ok, false)
  assert.equal(boot.ctx.get('progressiveDiscovery').tracker.get(agent.session.id, name), undefined)
  await lift()
  queueResponse({ toolCalls: [call('lifted-guess', name, { text: 'no' }), call('reload', 'tool_load', { names: [name] })] })
  queueResponse({ toolCalls: [call('restored', name, { text: 'yes' })] })
  queueResponse({ text: 'done' })
  await turn(agent)
  assert.equal(store.bodyCount('lifted-guess'), 0)
  assert.equal(store.bodyCount('restored'), 1)
})

test('rc.1 in-history: 宿主撤权后仍发送历史 schema，但保留的 schema 不能执行', async t => {
  const boot = await setup(t)
  const name = 'fixture_hidden_inherited', agent = await agentFor(t, boot, 'mask-history', 'fixture-in-history')
  queueResponse({ toolCalls: [call('history-load', 'tool_load', { names: [name] })] })
  queueResponse({ toolCalls: [call('history-before', name, { text: 'yes' })] })
  queueResponse({ text: 'done' })
  await turn(agent)
  assert.equal(store.bodyCount('history-before'), 1)
  const offset = store.requests.length
  t.after(agent.ctx.tools.restrict({ deny: [name] }))
  queueResponse({ toolCalls: [call('history-after', name, { text: 'no' })] })
  queueResponse({ text: 'done' })
  await turn(agent)
  assert.equal(store.bodyCount('history-after'), 0)
  assert.equal(resultFor(agent, 'history-after').isError, true)
  assert.equal(boot.ctx.tools.get(name, agent), undefined, 'current registry view is masked')
  assert.equal(boot.ctx.get('progressiveDiscovery').tracker.get(agent.session.id, name), undefined)
  assert.equal(namesAt(offset).includes(name), true, 'host route retains historical schema')
  assert.ok(store.requests[offset].messages.some(m => JSON.stringify(m.content).includes('tool-removal')))
})

test('rc.1 mask: 外部限制不可绕过，自有掩码替换无反馈环', async t => {
  const boot = await setup(t)
  const agent = await agentFor(t, boot, 'mask-peer')
  const peer = agent.ctx.tools.restrict({ deny: ['fixture_mutating'] })
  t.after(peer)
  const discovery = boot.ctx.get('progressiveDiscovery')
  let changes = 0
  const stop = boot.ctx.on('tools/change', () => { changes++ })
  t.after(stop)
  queueResponse({ toolCalls: [call('load', 'tool_load', { names: ['fixture_hidden_inherited'] })] })
  queueResponse({ text: 'loaded' })
  await turn(agent)
  assert.ok(changes < 12, `bounded own-mask events: ${changes}`)
  assert.equal(boot.ctx.tools.get('fixture_mutating', agent), undefined)
  const runtime = discovery.sessions.get(agent.session.id)
  assert.ok([...runtime.engine.getCatalog().entries.values()].some(e => e.name === 'fixture_hidden_inherited'), 'catalog ignores owned mask')
  assert.equal([...runtime.engine.getCatalog().entries.values()].some(e => e.name === 'fixture_mutating'), false, 'catalog respects peer restriction')
  await boot.adapterEntryState().fiber.dispose()
  assert.equal(discovery.mask.ownedFilters().length, 0)
  assert.ok(boot.ctx.tools.get('fixture_hidden_inherited', agent))
  assert.equal(boot.ctx.tools.get('fixture_mutating', agent), undefined)
})

test('rc.1 mask: 掩码事件内重入注册仍对齐所有会话目录', async t => {
  const boot = await setup(t)
  const first = await agentFor(t, boot, 'mask-reentrant-first')
  const second = await agentFor(t, boot, 'mask-reentrant-second')
  const { defineTool } = await import('../../contracts/install-resolver.mjs').then(async ({ dshModule }) => import(dshModule('@deepseek-ai/dsh-tools')))
  let remove
  let registered = false
  const stop = boot.ctx.on('tools/change', () => {
    if (registered) return
    registered = true
    remove = boot.ctx.tools.register(defineTool({ name: 'reentrant_target', description: 'registered within mask change', parameters: {}, output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] }, execute: () => 'ok' }))
  })
  t.after(() => { stop(); remove?.() })
  queueResponse({ toolCalls: [call('load', 'tool_load', { names: ['fixture_hidden_inherited'] })] })
  queueResponse({ text: 'done' })
  await turn(first)
  assert.equal(registered, true)
  const discovery = boot.ctx.get('progressiveDiscovery')
  for (const agent of [first, second]) {
    const runtime = discovery.sessions.get(agent.session.id)
    assert.ok([...runtime.engine.getCatalog().entries.values()].some(e => e.name === 'reentrant_target'))
    assert.equal(boot.ctx.tools.get('reentrant_target', agent), undefined, 'new registration remains masked until load')
  }
})

test('rc.1 mask: admission 按 session 隔离', async t => {
  const boot = await setup(t)
  const first = await agentFor(t, boot, 'mask-first')
  const second = await agentFor(t, boot, 'mask-second')
  queueResponse({ toolCalls: [call('load', 'tool_load', { names: ['fixture_hidden_inherited'] })] })
  queueResponse({ text: 'loaded' })
  await turn(first)
  const offset = store.requests.length
  queueResponse({ toolCalls: [call('isolated-guess', 'fixture_hidden_inherited', { text: 'no' })] })
  queueResponse({ text: 'done' })
  await turn(second)
  assert.equal(namesAt(offset).includes('fixture_hidden_inherited'), false)
  assert.equal(store.bodyCount('isolated-guess'), 0)
  assert.equal(boot.ctx.get('progressiveDiscovery').tracker.admissionsFor(second.session.id).size, 0)
})

test('rc.1 mask: 换版拒绝旧 admission，重新 load 后下步执行新版', async t => {
  const boot = await setup(t)
  const executed = []
  let remove = await registerTool(boot.ctx, 'reload_target', 'first version', () => { executed.push('v1'); return 'v1' })
  t.after(() => remove())
  const agent = await agentFor(t, boot, 'mask-version')
  queueResponse({ toolCalls: [call('load-v1', 'tool_load', { names: ['reload_target'] })] })
  queueResponse({ toolCalls: [call('use-v1', 'reload_target')] })
  queueResponse({ text: 'done' })
  await turn(agent)
  assert.deepEqual(executed, ['v1'])
  remove()
  remove = await registerTool(boot.ctx, 'reload_target', 'second version', () => { executed.push('v2'); return 'v2' })
  const offset = store.requests.length
  queueResponse({ toolCalls: [call('guess-v2', 'reload_target'), call('load-v2', 'tool_load', { names: ['reload_target'] })] })
  queueResponse({ toolCalls: [call('use-v2', 'reload_target')] })
  queueResponse({ text: 'done' })
  await turn(agent)
  assert.equal(namesAt(offset).includes('reload_target'), false)
  assert.deepEqual(executed, ['v1', 'v2'])
  assert.equal(resultFor(agent, 'guess-v2').isError, true)
  assert.equal(store.requests.at(-1).tools.find(t => t.name === 'reload_target').description, 'second version')
})

test('rc.1 guard: 三个 entry 被 own 同名覆盖时均拒绝执行', async t => {
  const boot = await setup(t)
  const agent = await agentFor(t, boot, 'mask-entry-shadow')
  let executions = 0
  for (const name of entries) {
    const remove = await registerTool(agent.ctx, name, 'shadow', () => { executions++; return 'shadow' })
    const result = await executeToolCall(boot.ctx, { agent, name, callId: `shadow-${name}`, arguments: {}, signal: new AbortController().signal })
    assert.equal(result.isError, true, name)
    assert.match(textOf(result), /shadowed/)
    remove()
  }
  assert.equal(executions, 0)
})
