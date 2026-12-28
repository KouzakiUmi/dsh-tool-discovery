// Core 0.2.2 验证旧 TypeScript/Python SDK 投影。Alpha 3 通过实际 TypeScript PTC root
// 和本地 Node worker 调用 fixture 工具，两条路径均使用 mock 模型。
import test from 'node:test'
import assert from 'node:assert/strict'
import { dshModule, hasDshModule } from '../../contracts/install-resolver.mjs'
import { forkServices } from './harness.mjs'
import { setup, agentFor, turn, call, queueResponse, namesAt, resultFor, textOf, store } from './rc1-helpers.mjs'

const oldPtc = hasDshModule('@deepseek-ai/dsh-tool-executor-ptc')
const ptcRegistry = hasDshModule('@deepseek-ai/dsh-tool-registry-ptc')

for (const language of ['typescript', 'python']) test(`PTC ${language}: SDK 随准入披露，宿主限制后消失`, { skip: !oldPtc }, async t => {
  const boot = await setup(t)
  const agent = await agentFor(t, boot, `ptc-mask-${language}`)
  const sdk = await import(dshModule('@deepseek-ai/dsh-tool-executor-ptc'))
  const render = language === 'python' ? sdk.renderToolsSdkPy : sdk.renderToolsSdk
  const sdkText = () => {
    const schemas = boot.ctx.tools.definitions(agent).map(definition => ({ name: definition.name, description: definition.description, parameters: definition.parameters }))
    return JSON.stringify(render(schemas))
  }
  assert.equal(sdkText().includes('fixture_hidden_inherited'), false)
  queueResponse({ toolCalls: [call('load', 'tool_load', { names: ['fixture_hidden_inherited'] })] })
  queueResponse({ text: 'loaded' })
  await turn(agent)
  assert.equal(sdkText().includes('fixture_hidden_inherited'), true)
  t.after(agent.ctx.tools.restrict({ deny: ['fixture_hidden_inherited'] }))
  queueResponse({ text: 'withdrawn by the host' })
  await turn(agent)
  assert.equal(sdkText().includes('fixture_hidden_inherited'), false)
})

// Mount the actual registry and Node runtime in both gates. The first deliberately
// sends text-only model responses; only the second needs an operational OS sandbox.
async function setupPtc(t, sessionId, options = {}) {
  const extraServices = [
    ...forkServices().slice(0, 3),
    { id: 'subprocess', name: '@deepseek-ai/dsh-subprocess-local', config: {} },
    { id: 'sandbox-policy', name: '@deepseek-ai/dsh-sandbox-policy', config: {} },
    // Shipped hosts mount the runtime with its default persistent REPL; 0.4.0-rc.1 rejects other modes.
    { id: 'ptc-runtime', name: '@deepseek-ai/dsh-ptc-runtime-node', config: { timeoutMs: 10000 } },
  ]
  const boot = await setup(t, { ...options, extraServices })
  const agent = await agentFor(t, boot, sessionId)
  const { PtcToolRegistry } = await import(dshModule('@deepseek-ai/dsh-tool-registry-ptc'))
  await agent.ctx.inject(['tools', 'systemPrompt', 'ptcRuntime', 'workingDirectory'], scope => {
    scope.effect(() => new PtcToolRegistry(scope, { name: 'run_code' }).mountRoot())
  })
  assert.equal(boot.ctx.tools.getAll(agent).map(tool => tool.name).join(','), 'run_code')
  const sdkBindings = []
  const seenSteps = new WeakSet()
  t.after(boot.ctx.on('system-prompt/assemble', (assembly, { scope, toolStep }, next) => {
    if (scope === agent && toolStep !== undefined && !seenSteps.has(toolStep)) {
      seenSteps.add(toolStep)
      const sdk = assembly.sections.find(section => section.name === 'tools:sdk')
      assert.ok(sdk, 'PTC root should contribute its SDK section to every model step')
      for (const name of ['tool_list', 'tool_search', 'tool_load']) assert.ok(sdk.text.includes(`${name}:`), `${name} must remain a program binding`)
      assert.equal(sdk.text.includes('tool_unload:'), false, 'no removal operation in the program SDK')
      sdkBindings.push(sdk.text.includes('fixture_hidden_inherited:'))
    }
    return next()
  }))
  return { boot, agent, sdkBindings }
}

test('PTC declarations: the next generated SDK follows the live mask without launching a worker', { skip: !ptcRegistry }, async t => {
  const initial = { alwaysVisible: [], respectAlwaysVisible: true, alwaysAllowPresetTools: false }
  const { boot, agent, sdkBindings } = await setupPtc(t, 'ptc-declarations', { adapterSchema: true, adapter: initial })
  const entry = boot.adapterEntryState()
  const fiber = entry.fiber
  for (const [i, names] of [[], ['fixture_hidden_inherited'], []].entries()) {
    if (i > 0) {
      await entry.update({ config: { ...initial, alwaysVisible: names } })
      await boot.loader.await()
      assert.equal(entry.fiber, fiber)
    }
    queueResponse({ text: 'observe declarations only' })
    await turn(agent)
    assert.deepEqual(namesAt(i), ['run_code'])
  }
  assert.deepEqual(sdkBindings, [false, true, false])
  assert.equal(store.bodyCalls.length, 0)
})

test('PTC worker: sandboxed TypeScript loads and uses a binding; host revocation drops it', { skip: !ptcRegistry }, async t => {
  const { boot, agent, sdkBindings } = await setupPtc(t, 'ptc-root')
  queueResponse({ toolCalls: [call('ptc-load', 'run_code', { description: 'Load a test tool', code: 'console.log(await tools.tool_load({names:["fixture_hidden_inherited"]}))' })] })
  queueResponse({ toolCalls: [call('ptc-use', 'run_code', { description: 'Invoke the admitted test tool', code: 'const saved = tools.fixture_hidden_inherited; console.log(await saved({text:"approved by discovery"}))' })] })
  queueResponse({ text: 'done' })
  await turn(agent)
  // Surface sandbox or guard errors directly instead of an unexplained body-count mismatch.
  for (const id of ['ptc-load', 'ptc-use']) assert.equal(resultFor(agent, id).isError, false, textOf(resultFor(agent, id)))
  assert.equal(store.bodyCalls.filter(call => call.name === 'fixture_hidden_inherited').length, 1)
  assert.ok(boot.ctx.get('progressiveDiscovery').tracker.get(agent.session.id, 'fixture_hidden_inherited'))
  t.after(agent.ctx.tools.restrict({ deny: ['fixture_hidden_inherited'] }))
  // The persistent runtime copies the earlier variable into later programs; the binding must not outlive its evaluation.
  queueResponse({ toolCalls: [call('ptc-stale', 'run_code', { description: 'Reuse the saved binding after revocation', code: 'console.log(await saved({text:"stale reference"}))' })] })
  queueResponse({ text: 'observe host revocation' })
  await turn(agent)
  assert.equal(resultFor(agent, 'ptc-stale').isError, true, textOf(resultFor(agent, 'ptc-stale')))
  assert.match(textOf(resultFor(agent, 'ptc-stale')), /binding is unavailable in this evaluation/)
  assert.equal(store.bodyCalls.filter(call => call.name === 'fixture_hidden_inherited').length, 1)
  for (const i of [0, 1, 2, 3, 4]) assert.deepEqual(namesAt(i), ['run_code'])
  assert.equal(boot.ctx.get('progressiveDiscovery').tracker.get(agent.session.id, 'fixture_hidden_inherited'), undefined)
  assert.deepEqual(sdkBindings, [false, true, true, false, false])
})
