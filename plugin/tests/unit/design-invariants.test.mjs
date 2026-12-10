// 设计契约回归：rc.1 的披露/执行链路必须整体一致。
//
// 旧文件用 journal/projection 的快照与回放断言“冻结 wire”。rc.1 删除了这两个
// 子系统（docs/14-rc1-redesign.md），等价的产品目标改由三层共同保证：
//   1. admission tracker：会话级准入表 + durable 快照（admission.mjs）；
//   2. mask：allow = 三个入口 ∪ frameworkRetained ∪ alwaysVisible ∪ admitted，
//      经 restrictableNames 过滤（mask.mjs）；
//   3. guard：admitted 且当前 schemaDigest 一致才放行（guard.mjs）。
// 本文件把这些不变量钉在真实模块接缝上，而不是伪造事件流。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdmissionTracker, createAdmissionStoreHandle } from '../../adapters/dsh/admission.mjs';
import { createEntryDefinitions } from '../../adapters/dsh/entries.mjs';
import { createMaskController } from '../../adapters/dsh/mask.mjs';
import { createGuard } from '../../adapters/dsh/guard.mjs';
import { createLifecycle } from '../../adapters/dsh/lifecycle.mjs';
import { createRegistryAdapter } from '../../adapters/dsh/registry.mjs';
import {
  makeEngine, binding, CATEGORY_CONFIG, fakeClock, fakeRandom,
} from './helpers.mjs';

const SESSION = 'sess_di';

// ---------------------------------------------------------------------------
// admission tracker：会话隔离、resume 读回、撤销与清理
// ---------------------------------------------------------------------------

test('AD1 admitted 行按会话隔离，撤销单个工具不污染其它选择或会话', () => {
  const tracker = createAdmissionTracker();
  const row = { name: 'glob', toolId: 't_glob', schemaDigest: 'sha256:glob', at: 1 };
  tracker.admit(SESSION, row);
  tracker.admit('other', { ...row, name: 'grep' });

  assert.deepEqual([...tracker.admissionsFor(SESSION).keys()], ['glob']);
  assert.deepEqual([...tracker.admissionsFor('other').keys()], ['grep']);
  assert.equal(tracker.get(SESSION, 'glob').toolId, 't_glob');
  assert.equal(tracker.get(SESSION, 'grep'), undefined, '别的会话的准入不泄漏');

  assert.equal(tracker.revoke(SESSION, 'glob'), true);
  assert.equal(tracker.revoke(SESSION, 'glob'), false, '重复撤销返回 false');
  assert.equal(tracker.get(SESSION, 'glob'), undefined);

  tracker.admit(SESSION, row);
  tracker.admit(SESSION, { ...row, name: 'grep' });
  assert.equal(tracker.revoke(SESSION, 'glob'), true);
  assert.deepEqual([...tracker.admissionsFor(SESSION).keys()], ['grep']);
  tracker.dropSession(SESSION);
  assert.equal(tracker.admissionsFor(SESSION).size, 0);
  assert.equal(tracker.get('other', 'grep').name, 'grep', 'dropSession 不误杀其它会话');
});

test('AD2 seedFromStore 把 durable 记录灌回内存，重复名字以先读到的为准', () => {
  const tracker = createAdmissionTracker();
  const record = {
    sessionId: SESSION,
    admissions: [
      { name: 'glob', toolId: 't_glob', schemaDigest: 'sha256:a', at: 1 },
      { name: 'glob', toolId: 't_glob', schemaDigest: 'sha256:b', at: 2 },
      { name: 'grep', toolId: 't_grep', schemaDigest: 'sha256:g', at: 3 },
    ],
  };
  tracker.seedFromStore({
    keys: () => [SESSION],
    get: () => record,
  });
  assert.equal(tracker.get(SESSION, 'glob').schemaDigest, 'sha256:a');
  assert.equal(tracker.get(SESSION, 'grep').schemaDigest, 'sha256:g');
});

test('AD3 store handle：打开失败退化为 ephemeral；invalid 记录拒绝落盘；close 幂等', async () => {
  const failing = createAdmissionStoreHandle({
    facility: { open: async () => { throw new Error('disk unavailable'); } },
    defineDomain: () => ({}), domainTable: () => ({}), z: { unknown: () => ({}) },
  });
  assert.deepEqual(await failing.ensureOpen(), { ok: false, reason: 'open-failed' });
  await assert.rejects(failing.put({ sessionId: SESSION, admissions: [] }), /not open/);
  await failing.close();

  const table = new Map();
  const ok = createAdmissionStoreHandle({
    facility: { open: async () => ({ table: () => ({
      get: (key) => table.get(key),
      put: async (key, value) => { table.set(key, value); },
      delete: async (key) => { table.delete(key); },
      keys: () => [...table.keys()],
    }), close: async () => {} }) },
    defineDomain: () => ({}), domainTable: () => ({}), z: { unknown: () => ({}) },
  });
  assert.deepEqual(await ok.ensureOpen(), { ok: true });
  await assert.rejects(ok.put({ sessionId: SESSION, admissions: [{ name: '', toolId: 't', schemaDigest: 'd' }] }),
    /refusing to persist an invalid admission record/);
  const record = { sessionId: SESSION, admissions: [{ name: 'glob', toolId: 't', schemaDigest: 'd', at: 1 }] };
  await ok.put(record);
  assert.deepEqual(ok.keys(), [SESSION]);
  assert.deepEqual(ok.get(SESSION), record);
  await ok.remove(SESSION);
  assert.deepEqual(ok.keys(), []);
  await ok.close();
  await ok.close();
});

// ---------------------------------------------------------------------------
// mask：allow-list 组成、restrictable 过滤、幂等与 dispose
// ---------------------------------------------------------------------------

function maskHarness({ restrictable = ['tool_list', 'tool_search', 'tool_load', 'read_file', 'glob', 'grep', 'final_answer', 'pinned'], alwaysVisible = ['read_file'] } = {}) {
  const calls = [];
  let layers = new Map();
  const agent = {
    id: 'agent_1',
    ctx: {
      tools: {
        restrict: ({ allow }) => {
          calls.push([...allow]);
          const restriction = { allow: [...allow] };
          const layer = layers.get(agent) ?? { restrictions: new Map() };
          layers.set(agent, layer);
          const key = Symbol('restriction');
          layer.restrictions.set(key, restriction);
          return () => layer.restrictions.delete(key);
        },
      },
    },
  };
  const ctx = {
    tools: {
      view: () => ({ restrictableNames: new Set(restrictable) }),
      layers: { peek: (who) => layers.get(who) },
    },
  };
  const mask = createMaskController({ ctx, frameworkRetained: ['final_answer'], getAlwaysVisible: () => alwaysVisible });
  return { mask, agent, calls, getRestrictionCount: () => layers.get(agent)?.restrictions?.size ?? 0 };
}

test('MK1 allow = 三入口 + frameworkRetained + alwaysVisible + admitted；可遮的旧名也不自动放行', () => {
  const h = maskHarness({ restrictable: ['tool_list', 'tool_search', 'tool_load', 'tool_unload', 'glob', 'final_answer', 'read_file'] });
  h.mask.update(h.agent, new Set(['glob', 'not_restrictable']));
  assert.deepEqual(h.calls.at(-1), [
    'final_answer', 'glob', 'read_file', 'tool_list', 'tool_load', 'tool_search',
  ]);
  assert.equal(h.calls.at(-1).includes('not_restrictable'), false, '未注册/own-scope 名字不得进入 restrict');
});

test('MK2 相同 allow 集合幂等：不重复安装/释放掩码', () => {
  const h = maskHarness();
  h.mask.update(h.agent, new Set(['glob']));
  const count = h.calls.length;
  h.mask.update(h.agent, new Set(['glob']));
  assert.equal(h.calls.length, count, '同样的 allow 不再调用 restrict');
  h.mask.update(h.agent, new Set(['glob', 'grep']));
  assert.equal(h.calls.length, count + 1, '集合变化才换掩码');
  assert.equal(h.getRestrictionCount(), 1, '旧掩码被释放，只剩一层');
});

test('MK3 disposeAgent/dispose 释放本插件持有的全部 restriction', () => {
  const h = maskHarness();
  h.mask.update(h.agent, new Set(['glob']));
  assert.equal(h.getRestrictionCount(), 1);
  assert.equal(h.mask.ownedFilters().length, 1);
  h.mask.disposeAgent(h.agent);
  assert.equal(h.getRestrictionCount(), 0);
  assert.equal(h.mask.ownedFilters().length, 0);
});

test('MK4 新掩码安装失败时旧掩码仍在线（偏严），错误可在观测面读到', () => {
  const h = maskHarness();
  h.mask.update(h.agent, new Set(['glob']));
  const before = h.getRestrictionCount();
  // 下一次 restrict 抛错：模拟宿主拒绝。
  const original = h.agent.ctx.tools.restrict;
  h.agent.ctx.tools.restrict = () => { throw new Error('host rejected'); };
  h.mask.update(h.agent, new Set(['grep']));
  assert.equal(h.getRestrictionCount(), before, '旧掩码不得被提前释放');
  assert.ok(h.mask.errorOf(h.agent) instanceof Error);
  h.agent.ctx.tools.restrict = original;
});

// ---------------------------------------------------------------------------
// 接缝：真实入口 → selection/准入/掩码 → guard；宿主注册表变更 → 收回。
// ---------------------------------------------------------------------------

// 仅替身宿主的 global 注册表、每个 agent 的 restriction 层和 guard 挂点。
// 注册/替换/移除只改动一个 Map；谁失去资格、谁须撤销或重装掩码，全部由产品判定。
function adapterHarness({ tracker = createAdmissionTracker(), sessionId = SESSION } = {}) {
  const global = { tools: new Map() };
  const calls = [];
  const layers = new Map();
  const register = (definition) => global.tools.set(definition.name, { definition });
  for (const name of ['glob', 'grep']) register(binding({ name }).wire);
  const layer = { tools: new Map(), restrictions: new Map() };
  const agent = { id: `agent_${sessionId}`, session: { id: sessionId }, ctx: { tools: {
    restrict: ({ allow }) => {
      calls.push([...allow]);
      const key = Symbol('restriction');
      layer.restrictions.set(key, { allow: new Set(allow) });
      return () => layer.restrictions.delete(key);
    },
  } } };
  layers.set(agent, layer);
  const view = (scope) => {
    const filters = [...(layers.get(scope)?.restrictions.values() ?? [])];
    const visible = new Map();
    for (const [name, { definition }] of global.tools) {
      if (filters.every((f) => f.allow.has(name))) visible.set(name, definition);
    }
    return { visible, restrictableNames: new Set(global.tools.keys()) };
  };
  let guardHandler;
  const ctx = {
    tools: {
      view, get: (name, scope) => view(scope).visible.get(name),
      layers: { global, peek: (who) => layers.get(who), chainLayers: (who) => layers.has(who) ? [layers.get(who)] : [] },
      guard: (fn) => { guardHandler = fn; return () => { guardHandler = undefined; }; },
    },
  };
  const registry = createRegistryAdapter({ ctx });
  const mask = createMaskController({ ctx, frameworkRetained: [], getAlwaysVisible: () => [] });
  const lifecycle = createLifecycle({
    ctx, registry,
    config: { locale: 'en', categoryConfig: CATEGORY_CONFIG, alwaysVisible: [], respectAlwaysVisible: true, budgets: {} },
    clock: fakeClock(), random: fakeRandom(), tracker, mask,
  });
  const controls = new Map();
  for (const entry of createEntryDefinitions({
    defineTool: (def) => def,
    resolve: ({ agent }) => {
      const runtime = lifecycle.runtimeFor(agent.session, agent);
      return { engine: runtime.engine, scope: runtime.scope, runtime };
    },
    commitAdmissions: lifecycle.commitAdmissions,
  })) {
    register(entry);
    controls.set(entry.name, entry);
  }
  const runtime = lifecycle.runtimeFor(agent.session, agent);
  mask.ensure(agent, lifecycle.admittedNamesOf(sessionId));
  createGuard({ ctx, lifecycle, registry, tracker, respectAlwaysVisible: () => true, controlDefinitions: controls });
  return {
    agent, runtime, lifecycle, tracker, mask, calls, register,
    unregister: (name) => global.tools.delete(name),
    guard: (name, who = agent) => guardHandler({ name, agent: who }),
    visible: () => [...view(agent).visible.keys()].sort(),
    load: async (args) => JSON.parse(await controls.get('tool_load').execute(args, { agent })),
  };
}

test('DI1 load 成功后立刻写 admission + 更新掩码；guard 放行', async () => {
  const h = adapterHarness();
  const loaded = await h.runtime.engine.handleLoad({ names: ['glob'] }, h.runtime.scope);
  assert.equal(loaded.response.ok, true);
  assert.match(h.guard('glob'), /not admitted/, 'admission 尚未提交时门禁拒绝');

  h.lifecycle.commitAdmissions(h.runtime, loaded.admitted);
  assert.equal(h.tracker.get(SESSION, 'glob').name, 'glob');
  assert.equal(h.guard('glob'), undefined, 'admission 提交且 digest 一致 → 放行');
  assert.ok(h.mask.ownedFilters().length >= 1, '掩码已安装');
  assert.ok(h.calls.at(-1).includes('glob'), 'allow-list 已包含刚准入的工具');
});

test('DI2 模型的旧请求不动准入或掩码；宿主下架才收回，重上架后仍需重新 load', async () => {
  const h = adapterHarness();
  assert.equal((await h.load({ names: ['glob', 'grep'] })).ok, true);
  const row = h.tracker.get(SESSION, 'glob');
  const visible = h.visible();
  assert.ok(visible.includes('glob'));
  const rejected = await h.load({ action: 'unload', names: ['glob'] });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.error.code, 'INVALID_ARGS');
  assert.deepEqual(h.tracker.get(SESSION, 'glob'), row);
  assert.deepEqual(h.visible(), visible);
  assert.equal(h.guard('glob'), undefined);

  h.unregister('glob');
  h.lifecycle.onRegistryChange();
  assert.equal(h.tracker.get(SESSION, 'glob'), undefined);
  assert.equal(h.runtime.engine.getState(h.runtime.scope).invalidated.get(row.toolId).reason, 'tool-removed');
  assert.ok(!h.calls.at(-1).includes('glob'));
  assert.ok(!h.visible().includes('glob'));
  assert.equal((await h.load({ names: ['glob'] })).error.code, 'TOOL_UNAVAILABLE');
  assert.equal(h.guard('grep'), undefined, '未下架的工具仍可用');

  h.register(binding({ name: 'glob' }).wire);
  h.lifecycle.onRegistryChange();
  assert.ok(!h.visible().includes('glob'), '重上架不能恢复旧掩码资格');
  assert.match(h.guard('glob'), /not admitted/);
  assert.equal((await h.load({ names: ['glob'] })).ok, true);
  assert.ok(h.visible().includes('glob'));
  assert.equal(h.guard('glob'), undefined);
});

test('DI3 宿主换版使同名旧准入失效；重载当前版本才恢复披露与调用', async () => {
  const h = adapterHarness();
  assert.equal((await h.load({ names: ['glob'] })).ok, true);
  const old = h.tracker.get(SESSION, 'glob');
  assert.equal(h.guard('glob'), undefined);
  h.register(binding({ name: 'glob', params: { type: 'object', required: ['pattern'] } }).wire);
  h.lifecycle.onRegistryChange();
  assert.equal(h.tracker.get(SESSION, 'glob'), undefined, '换版后 admission 被撤销');
  assert.equal(h.runtime.engine.getState(h.runtime.scope).invalidated.get(old.toolId).reason, 'definition-changed');
  assert.ok(!h.visible().includes('glob'));
  assert.match(h.guard('glob'), /not admitted/);

  assert.equal((await h.load({ names: ['glob'] })).ok, true);
  assert.notEqual(h.tracker.get(SESSION, 'glob').schemaDigest, old.schemaDigest);
  assert.ok(h.visible().includes('glob'));
  assert.equal(h.guard('glob'), undefined, '重新 load 恢复执行资格');
});

test('DI4 全新 tracker/runtime 只从本会话持久化快照恢复，仍匹配的定义首轮可见可执行', async () => {
  const snapshots = new Map();
  const store = {
    status: 'open', get: (id) => snapshots.get(id),
    put: async (record) => snapshots.set(record.sessionId, record),
    remove: async (id) => snapshots.delete(id),
  };
  const writer = createAdmissionTracker();
  writer.holder.store = store;
  const first = adapterHarness({ tracker: writer });
  assert.equal((await first.load({ names: ['glob'] })).ok, true);
  await writer.drain(SESSION);
  const [row] = snapshots.get(SESSION).admissions;
  assert.equal(row.name, 'glob');
  const reader = createAdmissionTracker();
  reader.holder.store = store;
  const other = adapterHarness({ tracker: reader, sessionId: 'other' });
  assert.match(other.guard('glob'), /not admitted/);
  assert.ok(!other.visible().includes('glob'));
  const resumed = adapterHarness({ tracker: reader });
  const selected = resumed.runtime.engine.getState(resumed.runtime.scope).selected;
  assert.equal(selected.size, 1);
  assert.equal(selected.get(row.toolId).selectionSource, 'resumed');
  assert.equal(selected.get(row.toolId).schemaDigest, row.schemaDigest);
  assert.ok(resumed.visible().includes('glob'));
  assert.equal(resumed.guard('glob'), undefined);
});

test('DI5 会话隔离：A 的 admission 不泄漏到 B', async () => {
  const h = adapterHarness();
  assert.equal((await h.load({ names: ['glob'] })).ok, true);
  const agentB = { id: 'agent_B', session: { id: 'sess_B' } };
  h.lifecycle.runtimeFor(agentB.session, agentB);
  assert.match(h.guard('glob', agentB), /not admitted/, 'B 未 load 不得执行');
  assert.equal(h.guard('glob'), undefined, 'A 已 load 仍可执行');
});

test('DI6 搜索/列表不产生 admission，也不改变执行资格', async () => {
  const { engine } = await makeEngine();
  engine.handleSearch({ category: 'files', query: 'glob' }, { sessionId: SESSION });
  engine.handleList({ view: 'available', category: 'files' }, { sessionId: SESSION });
  assert.equal(engine.getState({ sessionId: SESSION }).selected.size, 0);
});
