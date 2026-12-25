// 使用安装内的 native root 和官方 switch 插件；测试不连接其他主机。
import test from 'node:test'
import assert from 'node:assert/strict'
import { createEntryDefinitions } from '../../adapters/dsh/entries.mjs'
import { dshModule, dshPackageJson, hasDshModule } from '../../contracts/install-resolver.mjs'
import { makeTmpRoot } from '../../contracts/harness.mjs'
import { executeToolCall, forkServices } from './harness.mjs'
import { setup, agentFor, turn, call, queueResponse, store, namesAt, resultFor, textOf, entries } from './rc1-helpers.mjs'

const isRc1 = dshPackageJson('@deepseek-ai/dsh-tools').version === '0.2.2-rc.1'
// Core 0.4 把 switch 样式移进 exec-host-policy；更早的版本各自带一个 switch 插件。
const usesPolicy = hasDshModule('@deepseek-ai/dsh-exec-host-policy')
const usesHost = hasDshModule('@deepseek-ai/dsh-tool-exec-host')
const hostNamed = usesPolicy || usesHost
const switchHost = { skip: !hostNamed && !hasDshModule('@deepseek-ai/dsh-tool-environment') }
const targetField = hostNamed ? 'host' : 'environment'
const toolService = usesPolicy ? 'execHostPolicy' : usesHost ? 'toolExecHosts' : 'toolEnvironments'
const registrationOf = (tools, name, agent) => typeof tools.getRegistration === 'function'
  ? tools.getRegistration(name, agent)
  : tools.registered(name, agent)
async function setupSwitch(t) {
  const tmpRoot = makeTmpRoot('environment-binding')
  const module = hostNamed ? 'exec-host' : 'environment'
  const policy = usesPolicy ? 'exec-host-policy' : `tool-${module}`
  const boot = await setup(t, { tmpRoot, extraServices: [
    ...forkServices(tmpRoot).slice(0, 3), // sandbox/本地文件系统/工作目录
    { id: module, name: `@deepseek-ai/dsh-${module}` },
    { id: policy, name: `@deepseek-ai/dsh-${policy}`, config: { style: 'switch' } },
  ] })
  assert.ok(boot.ctx.get(toolService), '官方 switch 插件必须已激活')
  return boot
}

test('发现入口声明独立执行位置，旧宿主忽略不认识的字段且不改变工具协议', async () => {
  const { defineTool, projectToolSchema } = await import(dshModule('@deepseek-ai/dsh-tools'))
  const build = factory => createEntryDefinitions({ defineTool: factory })
  const actual = build(defineTool)
  const offeredModes = []
  // rc.1 的 defineTool 只读取它当时认识的选项，没有 environment；在新宿主也测这个边界。
  const unmarked = build(({ host, environment, ...options }) => {
    offeredModes.push([host, environment])
    return defineTool(options)
  })
  assert.deepEqual(actual.map(d => d.name), entries)
  assert.deepEqual(offeredModes, entries.map(() => ['independent', 'independent']))
  for (let i = 0; i < actual.length; i++) {
    if (isRc1) {
      assert.equal(actual[i].host, undefined)
      assert.equal(actual[i].environment, undefined)
    } else if (!switchHost.skip) {
      assert.equal(actual[i][targetField], 'independent', entries[i])
    }
    // 投影不包含执行位置，只用它核对模型协议未变。
    assert.deepEqual(projectToolSchema(actual[i], true), projectToolSchema(unmarked[i], true))
    assert.equal(unmarked[i].host, undefined)
    assert.equal(unmarked[i].environment, undefined)
  }
})

test('switch：普通工具未准入和同响应都不执行；下一请求执行实际声明的宿主包装', switchHost, async t => {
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
  const registered = registrationOf(boot.ctx.tools, hidden, agent)
  const offered = boot.ctx.tools.get(hidden, agent)
  assert.equal(registered[targetField], undefined, '普通工具没有声明执行位置')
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

test('switch：非本地环境仍可发现和准入，但普通工具不能因此在该环境执行', switchHost, async t => {
  const boot = await setupSwitch(t)
  const { workingDirectory, tools } = boot.ctx
  const hosts = boot.ctx.get(hostNamed ? 'execHosts' : 'environments')
  const selection = boot.ctx.get(toolService)
  const host = hosts.handle('fixture-memory-only')
  let opens = 0
  t.after(hosts.register({ handle: host, displayName: 'In-memory fixture' }, {
    async open() { opens++; throw new Error('This fixture provides no transport') },
  }))
  if (!usesPolicy) assert.ok(selection.hosts().some(h => h.handle === host && !h.local))
  const agent = await agentFor(t, boot, 'discovery-on-nonlocal')
  // Seed the same committed selection that the official switch service reads on resume.
  // Do not call set(nonlocal): its remote directory check would require a live transport.
  const selected = { id: host, cwd: '/fixture-only' }
  const machine = { kind: 'exec-host', ...selected }
  if (usesPolicy) {
    selection.setAllowedHosts(agent.session, [machine])
    assert.deepEqual(selection.allowedHosts(agent.session), [machine])
  }
  agent.session.append('workspace-root/change', { cwd: workingDirectory.get(agent.session), [targetField]: selected })
  assert.deepEqual(
    usesPolicy ? selection.currentHost(agent.session) : selection.selectionOf(agent.session),
    usesPolicy ? machine : { host, cwd: selected.cwd },
  )

  const hidden = 'fixture_hidden_inherited'
  const prepared = new Map()
  t.after(boot.ctx.on('tools/pre-execute', (exec, next) => {
    if (exec.agent === agent) prepared.set(exec.callId, exec[targetField])
    return next()
  }))
  queueResponse({ toolCalls: [
    call('list', 'tool_list', { view: 'available', category: 'all' }),
    call('search', 'tool_search', { query: 'hidden inherited tool', category: 'all' }),
    call('load', 'tool_load', { names: [hidden] }),
  ] })
  queueResponse({ toolCalls: [call('unsupported', hidden, { text: 'should not execute' })] })
  queueResponse({ text: 'done' })
  await turn(agent)
  const results = ['list', 'search', 'load'].map(id => resultFor(agent, id))
  assert.deepEqual(results.map(r => r.isError), [false, false, false], results.map(textOf).join('\n'))
  const payloads = results.map(r => JSON.parse(textOf(r)))
  assert.ok(payloads.every(p => p.ok === true))
  assert.ok(payloads[0].data.names.includes(hidden))
  assert.ok(payloads[1].data.candidates.some(c => c.name === hidden))
  assert.ok(boot.ctx.get('progressiveDiscovery').tracker.get(agent.session.id, hidden))
  assert.deepEqual([...prepared], [['list', undefined], ['search', undefined], ['load', undefined]])
  for (const name of entries) {
    const registered = registrationOf(tools, name, agent)
    assert.equal(registered[targetField], 'independent')
    assert.equal(tools.get(name, agent), registered, 'official switch style leaves independent entries alone')
  }
  assert.equal(namesAt(0).includes(hidden), false)
  assert.ok(namesAt(1).includes(hidden))
  assert.equal(registrationOf(tools, hidden, agent)[targetField], undefined, '发现入口不能改变业务工具的执行位置')
  assert.equal(resultFor(agent, 'unsupported').isError, true)
  assert.match(textOf(resultFor(agent, 'unsupported')), hostNamed
    ? /runs only on the local host.*fixture-memory-only/
    : /runs only in the local environment.*fixture-memory-only/)
  const events = agent.session.snapshotEvents()
  const deniedCall = events.find(e => e.type === 'tool/call' && e.data.callId === 'unsupported')
  const denied = events.find(e => e.type === 'tool/result' && e.sourceEventSeqs?.includes(deniedCall.seq))
  assert.equal(denied.data.error.code, hostNamed ? 'HOST_UNSUPPORTED' : 'ENVIRONMENT_UNSUPPORTED')
  assert.equal(store.bodyCount('unsupported'), 0)
  assert.equal(opens, 0)
})

test('switch：登记在执行准备后换成同名同 wire 实例仍拒绝；重载和提供方撤权真实生效', switchHost, async t => {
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
