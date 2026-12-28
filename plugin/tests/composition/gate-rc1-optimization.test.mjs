import test from 'node:test';
import assert from 'node:assert/strict';
import { executeToolCall } from './harness.mjs';
import { dshModule } from '../../contracts/install-resolver.mjs';
import { createAdmissionTracker } from '../../adapters/dsh/admission.mjs';
import { setup, agentFor, turn, call, queueResponse, store, payloadFor, registerTool } from './rc1-helpers.mjs';
import { holdNextResponse } from '../../fixtures/mock-store.mjs';

async function entry(boot, agent, name, names, id = name) {
  const result = await executeToolCall(boot.ctx, { agent, name, arguments: { names }, callId: id, signal: new AbortController().signal });
  return JSON.parse(result.content.map(x => x.text ?? '').join(''));
}

test('rc.1 optimization: own-scope load cannot authorize another call in the same response', async t => {
  const boot = await setup(t), agent = await agentFor(t, boot, 'opt-own-step');
  queueResponse({ toolCalls: [call('load-own', 'tool_load', { names: ['fixture_hidden_scope'] }), call('same-own', 'fixture_hidden_scope', { text: 'no' })] });
  queueResponse({ toolCalls: [call('next-own', 'fixture_hidden_scope', { text: 'yes' })] });
  queueResponse({ text: 'done' }); await turn(agent);
  assert.equal(store.bodyCount('same-own'), 0);
  assert.equal(store.bodyCount('next-own'), 1);
  assert.equal(payloadFor(agent, 'load-own').ok, true);
});

test('rc.1 optimization: same-wire own replacement during a request cannot use the old step admission', async t => {
  const boot = await setup(t), agent = await agentFor(t, boot, 'opt-own-reload');
  const name = 'own_replace', executions = [];
  const install = version => registerTool(agent.ctx, name, 'stable description', (_args, exec) => { executions.push([version, exec.callId]); return version; });
  let remove = await install('first'); t.after(() => remove());
  queueResponse({ toolCalls: [call('first-load', 'tool_load', { names: [name] })] });
  queueResponse({ toolCalls: [call('before-replacement', name)] });
  queueResponse({ text: 'first done' }); await turn(agent);
  assert.deepEqual(executions, [['first', 'before-replacement']]);

  const gate = holdNextResponse();
  queueResponse({ toolCalls: [call('reload-own', 'tool_load', { names: [name] }), call('same-reload', name)] });
  queueResponse({ toolCalls: [call('next-reload', name)] });
  queueResponse({ text: 'done' });
  const pending = turn(agent);
  try {
    await gate.entered; // The old definition was admitted when this request's tool set was fixed.
    await remove(); remove = await install('second');
    assert.equal(boot.ctx.get('progressiveDiscovery').tracker.get(agent.session.id, name), undefined);
  } finally { gate.release(); await pending; }
  assert.equal(payloadFor(agent, 'reload-own').ok, true);
  assert.deepEqual(executions, [['first', 'before-replacement'], ['second', 'next-reload']]);
});

test('rc.1 optimization: unregistering the last admitted tool deletes its real durable snapshot', async t => {
  const boot = await setup(t), agent = await agentFor(t, boot, 'opt-revoke-durable');
  const name = 'durable_target', service = boot.ctx.get('progressiveDiscovery');
  const unregister = await registerTool(boot.ctx, name, 'durable target', () => 'ok'); t.after(unregister);
  await entry(boot, agent, 'tool_load', [name]); await service.tracker.drain();
  const durable = service.tracker.holder.store;
  assert.equal(durable.get(agent.session.id).admissions.length, 1);
  await unregister(); await service.tracker.drain();
  assert.equal(service.tracker.get(agent.session.id, name), undefined);
  assert.equal(durable.get(agent.session.id), undefined);
  const restored = createAdmissionTracker(); restored.holder.store = durable; restored.seedSession(agent.session.id);
  assert.equal(restored.admissionsFor(agent.session.id).size, 0); await restored.dispose();
});

test('rc.1 optimization: disposed session resumes admission in same activation', async t => {
  const boot = await setup(t);
  const sessionId = 'opt-resume', agentOptions = { provider: 'fixture-mock', model: 'fixture-model' };
  const handle = await boot.ctx.agents.create({ sessionId, agentOptions, meta: { cwd: boot.tmpRoot } });
  t.after(() => handle.dispose());
  const first = handle.agent;
  const name = 'fixture_hidden_inherited', service = boot.ctx.get('progressiveDiscovery');
  queueResponse({ toolCalls: [call('load-before-resume', 'tool_load', { names: [name] })] });
  queueResponse({ text: 'Loaded before resume.' });
  await turn(first, 'Load the hidden tool before closing this session.');
  assert.equal(payloadFor(first, 'load-before-resume').ok, true);
  const history = structuredClone(first.session.snapshotEvents());
  await service.tracker.drain();
  assert.ok(service.tracker.get(sessionId, name));
  await handle.dispose();
  assert.equal(service.sessions.has(sessionId), false);
  assert.equal(service.tracker.get(sessionId, name), undefined);

  const reopened = await boot.ctx.agents.resume({ resumeSessionId: sessionId, agentOptions });
  t.after(() => reopened.dispose());
  const resumed = reopened.agent;
  assert.equal(resumed.session.id, sessionId);
  assert.deepEqual(resumed.session.snapshotEvents().slice(0, history.length), history);
  assert.ok(service.tracker.get(sessionId, name));
  const result = await executeToolCall(boot.ctx, { agent: resumed, name, arguments: { text: 'yes' }, callId: 'resume-use', signal: new AbortController().signal });
  assert.equal(result.isError, false);
  assert.equal(store.bodyCount('resume-use'), 1);
});

// 宿主卸载会话时先拆 agent scope（逐项注销并广播 tools/change），之后才发 session/disposed。
test('rc.1 optimization: session unload keeps own-scope admission for resume', async t => {
  const boot = await setup(t), sessionId = 'opt-unload-own', name = 'fixture_hidden_scope';
  const agentOptions = { provider: 'fixture-mock', model: 'fixture-model' };
  const service = boot.ctx.get('progressiveDiscovery');
  const first = await boot.ctx.agents.create({ sessionId, agentOptions, meta: { cwd: boot.tmpRoot } });
  t.after(() => first.dispose());
  queueResponse({ toolCalls: [call('load-own', 'tool_load', { names: [name] })] });
  queueResponse({ text: 'loaded' });
  await turn(first.agent);
  await first.dispose();
  await service.tracker.drain();

  const reopened = await boot.ctx.agents.resume({ resumeSessionId: sessionId, agentOptions });
  t.after(() => reopened.dispose());
  assert.ok(service.tracker.get(sessionId, name));
  const result = await executeToolCall(boot.ctx, { agent: reopened.agent, name, arguments: { text: 'yes' }, callId: 'own-after-resume', signal: new AbortController().signal });
  assert.equal(result.isError, false);
  assert.equal(store.bodyCount('own-after-resume'), 1);
});

test('会话恢复时同名同 schema 的归属从全局变为自注册覆盖：不继承旧准入，重新加载可用', async t => {
  const boot = await setup(t), sessionId = 'opt-resume-owner-change', name = 'resume_owner_fixture';
  const agentOptions = { provider: 'fixture-mock', model: 'fixture-model' };
  const calls = [];
  t.after(await registerTool(boot.ctx, name, 'Stable wire.', () => { calls.push('global'); return 'global'; }));
  const first = await boot.ctx.agents.create({ sessionId, agentOptions, meta: { cwd: boot.tmpRoot } });
  t.after(() => first.dispose());
  const service = boot.ctx.get('progressiveDiscovery');
  queueResponse({ toolCalls: [call('old-owner', 'tool_load', { names: [name] })] });
  queueResponse({ text: 'old owner loaded' });
  await turn(first.agent);
  const before = service.tracker.get(sessionId, name);
  assert.equal(before?.toolId, `global::${name}`);
  await service.tracker.drain(sessionId); await first.dispose();
  const stored = service.tracker.holder.store.get(sessionId);
  assert.ok(stored.admissions.some(row => row.toolId === before.toolId));
  // 模拟一个正规的 Agent 生命周期插件：恢复时将同声明的工具贡献到新的 Agent 层。
  const { defineTool } = await import(dshModule('@deepseek-ai/dsh-tools'));
  const own = defineTool({ name, description: 'Stable wire.', parameters: {},
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    execute: () => { calls.push('own'); return 'own'; } });
  t.after(boot.ctx.on('agent/created', ({ agent }) => {
    if (agent.session.id === sessionId) agent.ctx.tools.register(own);
  }, true));

  const next = await boot.ctx.agents.resume({ resumeSessionId: sessionId, agentOptions });
  t.after(() => next.dispose());
  const current = [...service.sessions.get(sessionId).engine.getCatalog().entries.values()].find(e => e.name === name);
  assert.notEqual(current.toolId, before.toolId); assert.equal(current.schemaDigest, before.schemaDigest);
  assert.equal(service.tracker.get(sessionId, name), undefined);
  const unadmitted = await executeToolCall(boot.ctx, { agent: next.agent, name, arguments: {}, callId: 'before-reload', signal: new AbortController().signal });
  assert.equal(unadmitted.isError, true); assert.deepEqual(calls, [], 'own 工具虽可见，但不能继承此前准入');
  queueResponse({ toolCalls: [call('new-owner', 'tool_load', { names: [name] })] });
  queueResponse({ toolCalls: [call('new-owner-use', name)] });
  queueResponse({ text: 'new owner loaded' });
  await turn(next.agent);
  assert.deepEqual(payloadFor(next.agent, 'new-owner').data.loaded, [name]);
  assert.equal(service.tracker.get(sessionId, name).toolId, current.toolId);
  assert.deepEqual(calls, ['own']);
});

test('rc.1 optimization: volatile removal syncs engine, mask and guard before reload', async t => {
  const name = 'fixture_hidden_inherited';
  const boot = await setup(t, { adapterSchema: true, adapter: { alwaysVisible: [name], respectAlwaysVisible: true, alwaysAllowPresetTools: false } });
  const agent = await agentFor(t, boot, 'opt-volatile'), service = boot.ctx.get('progressiveDiscovery');
  const config = boot.adapterEntryState();
  await config.update({ config: { ...config.options.config, alwaysVisible: [] } }); await boot.loader.await();
  assert.equal(boot.ctx.tools.get(name, agent), undefined);
  const use = id => executeToolCall(boot.ctx, { agent, name, arguments: { text: 'test' }, callId: id, signal: new AbortController().signal });
  assert.equal((await use('removed-default')).isError, true);
  const result = await entry(boot, agent, 'tool_load', [name]);
  assert.deepEqual(result.data.loaded, [name]);
  assert.ok(service.tracker.get(agent.session.id, name));
  assert.ok(boot.ctx.tools.get(name, agent));
  await config.update({ config: { ...config.options.config, alwaysVisible: [name] } }); await boot.loader.await();
  await config.update({ config: { ...config.options.config, alwaysVisible: [] } }); await boot.loader.await();
  assert.ok(service.tracker.get(agent.session.id, name), 'editing the default list does not revoke an explicit admission');
  assert.equal((await use('admitted-after-edits')).isError, false);
});

test('rc.1 optimization: disabled initial injection also gates own core-name tools', async t => {
  const boot = await setup(t, { adapter: { initialToolsEnabled: false, alwaysAllowPresetTools: false } });
  const agent = await agentFor(t, boot, 'opt-own-core');
  let executions = 0;
  const remove = await registerTool(agent.ctx, 'read', 'own core fixture', () => { executions++; return 'ok'; }); t.after(remove);
  const result = await executeToolCall(boot.ctx, { agent, name: 'read', arguments: {}, callId: 'guess-core', signal: new AbortController().signal });
  assert.equal(result.isError, true); assert.equal(executions, 0);
  await entry(boot, agent, 'tool_load', ['read']);
  const loaded = await executeToolCall(boot.ctx, { agent, name: 'read', arguments: {}, callId: 'use-core', signal: new AbortController().signal });
  assert.equal(loaded.isError, false); assert.equal(executions, 1);
});

test('rc.1 optimization: a late storage provider cannot revive an admission after host replacement', async t => {
  const boot = await setup(t, { omitStorage: true });
  const agent = await agentFor(t, boot, 'opt-late-revoke');
  const service = boot.ctx.get('progressiveDiscovery'), name = 'late_target';
  const install = () => registerTool(boot.ctx, name, 'stable description', () => 'ok');
  let unregister = await install(); t.after(() => unregister());
  const target = [...service.sessions.get(agent.session.id).engine.getCatalog().entries.values()].find(x => x.name === name);
  const records = new Map([[agent.session.id, { sessionId: agent.session.id, admissions: [{ name, toolId: target.toolId, schemaDigest: target.schemaDigest, at: 1 }] }]]);
  let release, entered;
  const gate = new Promise(r => { release = r; }), started = new Promise(r => { entered = r; });
  const remove = boot.ctx.provide('storageDomain', { open: async () => {
    entered(); await gate;
    return { table: () => ({ get: id => records.get(id), keys: () => records.keys(), put: async (id, record) => records.set(id, record), delete: async id => records.delete(id) }), close: async () => {} };
  } });
  t.after(() => { release(); remove?.(); });
  await started;
  assert.equal((await entry(boot, agent, 'tool_load', [name])).ok, true);
  assert.ok(service.tracker.get(agent.session.id, name));
  await unregister(); unregister = await install();
  assert.ok(boot.ctx.tools.get(name), 'same name and wire are present again before the stale read');
  release(); await service.tracker.holder.store.ensureOpen(); await service.tracker.drain();
  assert.equal(service.tracker.get(agent.session.id, name), undefined);
  assert.equal(records.has(agent.session.id), false);
  assert.equal(boot.ctx.tools.get(name, agent), undefined);
});

test('rc.1 optimization: immediate plugin disposal drains queued real durable write', async t => {
  const boot = await setup(t), agent = await agentFor(t, boot, 'opt-dispose-drain');
  const service = boot.ctx.get('progressiveDiscovery'), durable = service.tracker.holder.store;
  await durable.ensureOpen();
  let saved, entered, release;
  const started = new Promise(resolve => { entered = resolve; }), gate = new Promise(resolve => { release = resolve; });
  const put = durable.put.bind(durable);
  durable.put = async record => { entered(); await gate; await put(record); saved = record; };
  assert.equal((await entry(boot, agent, 'tool_load', ['fixture_hidden_inherited'])).ok, true);
  await started;
  const disposing = boot.adapterEntryState().fiber.dispose();
  try { assert.equal(durable.status, 'open', 'store remains open while the write is blocked'); }
  finally { release(); await disposing; }
  assert.equal(saved?.admissions[0].name, 'fixture_hidden_inherited');
  assert.equal(durable.status, 'closed');
  assert.equal(service.sessions.size, 0);
});

test('rc.1 optimization: a load in flight while the plugin is disposed cannot commit a late admission', async t => {
  const boot = await setup(t), agent = await agentFor(t, boot, 'opt-dispose-load');
  const service = boot.ctx.get('progressiveDiscovery'), name = 'fixture_hidden_inherited';
  const runtime = service.sessions.get(agent.session.id), durable = service.tracker.holder.store;
  await durable.ensureOpen();
  let release, entered;
  const gate = new Promise(r => { release = r; }), started = new Promise(r => { entered = r; });
  const load = runtime.engine.handleLoad.bind(runtime.engine);
  runtime.engine.handleLoad = async (...args) => { entered(); await gate; return load(...args); };
  const writes = [], put = durable.put.bind(durable);
  durable.put = async record => { writes.push(record); return put(record); };
  const pending = executeToolCall(boot.ctx, { agent, name: 'tool_load', callId: 'pending-load', arguments: { names: [name] }, signal: new AbortController().signal });
  await started;
  const stopped = new Promise(resolve => runtime.disposedSignal.signal.addEventListener('abort', resolve, { once: true }));
  const disposing = boot.adapterEntryState().fiber.dispose();
  try { await stopped; } finally { release(); }
  await pending; await disposing;
  assert.deepEqual(writes, [], 'no stale admission reached storage');
  assert.equal(service.tracker.get(agent.session.id, name), undefined);
  assert.equal(durable.status, 'closed');
  assert.equal(service.sessions.size, 0);
});

test('已成功加载的旧回执迟到时不能恢复已由宿主撤回的工具', async t => {
  const boot = await setup(t), agent = await agentFor(t, boot, 'opt-delayed-receipt');
  const name = 'receipt_lifecycle_tool', service = boot.ctx.get('progressiveDiscovery');
  const install = () => registerTool(boot.ctx, name, 'Stable declaration.', () => 'ok');
  let unregister = await install(); t.after(() => unregister());
  const engine = service.sessions.get(agent.session.id).engine;
  const original = engine.handleLoad.bind(engine);
  let release, entered;
  const started = new Promise(r => { entered = r; }), gate = new Promise(r => { release = r; });
  engine.handleLoad = async (...args) => { const result = await original(...args); entered(); await gate; return result; };
  const pending = entry(boot, agent, 'tool_load', [name], 'load-old');
  await started;
  try { await unregister(); unregister = await install(); } finally { release(); }
  assert.equal((await pending).ok, true, '回执只确认原事务曾成功，不是重新授权');
  await service.tracker.drain(agent.session.id);
  assert.equal(service.tracker.get(agent.session.id, name), undefined);
  assert.equal(boot.ctx.tools.get(name, agent), undefined);
  assert.equal(engine.selectedOf(agent.session.id).size, 0);
  assert.deepEqual((await entry(boot, agent, 'tool_load', [name], 'load-current')).data.loaded, [name]);
  assert.ok(service.tracker.get(agent.session.id, name));
});

test('rc.1 optimization: pure mask churn never refreshes catalogs or retains released filters', async t => {
  const boot = await setup(t, { adapterSchema: true }), agent = await agentFor(t, boot, 'opt-mask-churn');
  const service = boot.ctx.get('progressiveDiscovery');
  const config = boot.adapterEntryState(), name = 'fixture_hidden_inherited';
  let refreshed = 0; const original = service.lifecycle.onRegistryChange;
  service.lifecycle.onRegistryChange = (...args) => { refreshed++; return original(...args); };
  for (let i = 0; i < 20; i++) {
    const visible = i % 2 === 0;
    await config.update({ config: { ...config.options.config, alwaysVisible: visible ? [name] : [] } }); await boot.loader.await();
    assert.equal(boot.ctx.tools.get(name, agent) !== undefined, visible);
  }
  await service.tracker.drain();
  assert.equal(refreshed, 0);
  assert.equal(service.mask.filtersFor(agent).size, 1);
  assert.equal([...boot.ctx.tools.layers.peek(agent).restrictions.values()].length, 1);
});
