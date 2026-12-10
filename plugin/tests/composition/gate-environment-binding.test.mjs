// 使用安装内的 native root 和官方 switch 插件；只选择本地环境，不连接其他主机。
import test from 'node:test'
import assert from 'node:assert/strict'
import { dshModule, hasDshModule } from '../../contracts/install-resolver.mjs'
import { makeTmpRoot } from '../../contracts/harness.mjs'
import { executeToolCall, forkServices } from './harness.mjs'
import { setup, agentFor, turn, call, queueResponse, store, namesAt, resultFor, textOf } from './rc1-helpers.mjs'

const switchHost = { skip: !hasDshModule('@deepseek-ai/dsh-tool-environment') }
async function setupSwitch(t) {
  const tmpRoot = makeTmpRoot('environment-binding')
  const boot = await setup(t, { tmpRoot, extraServices: [
    ...forkServices(tmpRoot).slice(0, 3), // sandbox/本地文件系统/工作目录
    { id: 'environment', name: '@deepseek-ai/dsh-environment' },
    { id: 'tool-environment', name: '@deepseek-ai/dsh-tool-environment', config: { style: 'switch' } },
  ] })
  assert.ok(boot.ctx.get('toolEnvironments'), '官方 switch 插件必须已激活')
  return boot
}

test('Alpha 4 switch：普通工具未准入和同响应都不执行；下一请求执行实际声明的宿主包装', switchHost, async t => {
  const boot = await setupSwitch(t)
  const agent = await agentFor(t, boot, 'environment-binding')
  const hidden = 'fixture_hidden_inherited'
  const own = 'fixture_hidden_scope'
  let observed
  t.after(boot.ctx.on('tools/pre-execute', (exec, next) => {
    if (exec.callId === 'next-hidden') observed = exec
    return next()
  }))
  const attempt = (id, name) => call(id, name, { text: id })
  queueResponse({ toolCalls: [attempt('guess-hidden', hidden), attempt('guess-own', own)] })
  queueResponse({ toolCalls: [call('load', 'tool_load', { names: [hidden, own] }), attempt('same-hidden', hidden), attempt('same-own', own)] })
  queueResponse({ toolCalls: [attempt('next-hidden', hidden), attempt('next-own', own), call('invalid-args', hidden)] })
  queueResponse({ text: 'done' })
  await turn(agent)

  assert.ok(namesAt(0).includes(own))
  assert.equal(namesAt(0).includes(hidden), false)
  assert.equal(namesAt(1).includes(hidden), false)
  assert.ok(namesAt(2).includes(hidden))
  for (const id of ['guess-hidden', 'guess-own', 'same-hidden', 'same-own', 'invalid-args']) {
    assert.equal(resultFor(agent, id).isError, true, id)
    assert.equal(store.bodyCount(id), 0, id)
  }
  assert.match(textOf(resultFor(agent, 'same-own')), /loaded during this request/)
  assert.match(textOf(resultFor(agent, 'invalid-args')), /text/)
  const registered = boot.ctx.tools.registered(hidden, agent)
  const offered = boot.ctx.tools.get(hidden, agent)
  assert.equal(registered.environment, undefined, '普通工具没有声明 environment')
  assert.notEqual(offered, registered)
  assert.equal(offered.origin, registered)
  assert.equal(observed.definition, offered)
  assert.equal(observed.toolStep.declares(registered), false)
  assert.ok(observed.toolStep.declares(offered))
  for (const id of ['next-hidden', 'next-own']) {
    assert.equal(textOf(resultFor(agent, id)), id)
    assert.equal(store.bodyCount(id), 1, id)
  }
})

test('Alpha 4 switch：登记在执行准备后换成同名同 wire 实例仍拒绝；重载和提供方撤权真实生效', switchHost, async t => {
  const boot = await setupSwitch(t)
  const { AgentToolRegistry } = await import(dshModule('@deepseek-ai/dsh-tools/pipeline'))
  const { defineTool } = await import(dshModule('@deepseek-ai/dsh-tools'))
  const source = new AgentToolRegistry()
  const name = 'fixture_environment_version'
  const bodies = []
  const version = label => defineTool({
    name, description: 'Same declared schema for both versions', parameters: {},
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    execute: (_args, exec) => { bodies.push([label, exec.callId]); return label },
  })
  const first = version('v1')
  const second = { ...version('v2'), origin: first } // 普通登记的 origin 不能继承准入
  let dispose = source.register(first)
  t.after(() => dispose())
  t.after(boot.ctx.tools.include(source))
  const agent = await agentFor(t, boot, 'environment-replacement')
  source.set(agent, [name])
  const tracker = boot.ctx.get('progressiveDiscovery').tracker
  const admission = () => tracker.get(agent.session.id, name)
  const load = id => call(id, 'tool_load', { names: [name] })
  const direct = callId => executeToolCall(boot.ctx, { agent, name, callId, signal: new AbortController().signal })

  queueResponse({ toolCalls: [load('load-v1')] })
  queueResponse({ toolCalls: [call('use-v1', name)] })
  queueResponse({ text: 'loaded v1' })
  await turn(agent)
  assert.equal(textOf(resultFor(agent, 'use-v1')), 'v1')
  assert.equal(textOf(await direct('current-v1')), 'v1', '无模型步骤的当前宿主调用仍可执行')
  const before = admission()
  assert.ok(before)
  const offeredV1 = boot.ctx.tools.get(name, agent)
  let prepared
  t.after(boot.ctx.on('tools/pre-execute', (exec, next) => {
    if (exec.callId === 'prepared-v1') {
      prepared = exec.definition
      dispose()
      dispose = source.register(second)
    }
    return next()
  }))
  // 包含注册表无需广播 tools/change。两次调用都遇到尚未刷新的旧目录和准入：
  // 第一次已解析旧包装；第二次解析的是指向新登记的新包装。
  const oldCall = await direct('prepared-v1')
  const newCall = await direct('stale-v2')
  assert.equal(prepared, offeredV1)
  assert.equal(prepared.origin, first)
  assert.equal(boot.ctx.tools.get(name, agent).origin, second)
  assert.equal(admission(), before)
  for (const result of [oldCall, newCall]) {
    assert.equal(result.isError, true)
    assert.match(textOf(result), /changed after admission/)
  }
  assert.deepEqual(bodies, [['v1', 'use-v1'], ['v1', 'current-v1']])

  queueResponse({ text: 'refresh registrations' })
  await turn(agent)
  assert.equal(admission(), undefined)
  const offset = store.requests.length
  queueResponse({ toolCalls: [load('load-v2'), call('same-v2', name)] })
  queueResponse({ toolCalls: [call('use-v2', name)] })
  queueResponse({ text: 'loaded v2' })
  await turn(agent)
  assert.equal(namesAt(offset).includes(name), false)
  assert.ok(namesAt(offset + 1).includes(name))
  assert.equal(resultFor(agent, 'same-v2').isError, true)
  assert.equal(textOf(resultFor(agent, 'use-v2')), 'v2')

  source.set(agent, [])
  queueResponse({ toolCalls: [call('withdrawn', name)] })
  queueResponse({ text: 'withdrawn' })
  await turn(agent)
  assert.equal(namesAt(store.requests.length - 2).includes(name), false)
  assert.equal(resultFor(agent, 'withdrawn').isError, true)
  assert.equal(admission(), undefined)
  assert.deepEqual(bodies, [['v1', 'use-v1'], ['v1', 'current-v1'], ['v2', 'use-v2']])
})
