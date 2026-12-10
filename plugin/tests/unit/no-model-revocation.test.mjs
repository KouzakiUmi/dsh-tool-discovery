// 已移除的模型动作只能得到拒绝；不能把 names、候选 ref 或 toolIds 解释成另一种选择操作。
// 比较真实 state 视图（含诊断、数量及字节占用）；不模拟 adapter 的准入事务。
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeEngine, loadTools, sampleBindings, SCOPE_A, SCOPE_B } from './helpers.mjs';

function stateOf(engine, scope) {
  const res = engine.handleList({ view: 'state' }, scope);
  assert.equal(res.ok, true);
  return res.data;
}

const legacyNames = [
  ['全部已选', ['glob', 'grep']],
  ['从未选中的重复名', ['web_fetch', 'web_fetch']],
  ['混合已选与待加载', ['web_fetch', 'glob']],
  ['入口在批首', ['tool_list', 'glob', 'grep']],
  ['常驻在批中', ['glob', 'read_file', 'grep']],
  ['框架在批尾', ['glob', 'grep', 'final_answer']],
];

for (const [label, names] of legacyNames) {
  test(`旧动作整批拒绝（${label}）：本会话和另一会话的状态与预算不动`, async () => {
    const { engine } = await makeEngine({ engineConfig: { alwaysToolNames: ['read_file'] } });
    const loaded = await loadTools(engine, SCOPE_A, { names: ['glob', 'grep'] });
    assert.equal(loaded.response.ok, true);
    assert.equal((await loadTools(engine, SCOPE_B, { names: ['glob'] })).response.ok, true);
    const beforeA = stateOf(engine, SCOPE_A);
    const beforeB = stateOf(engine, SCOPE_B);
    assert.equal(beforeA.budgets.activeCount, 2);
    assert.ok(beforeA.budgets.activeSchemaBytes > 0);
    assert.equal(beforeB.budgets.activeCount, 1);

    const rejected = await loadTools(engine, SCOPE_A, { action: 'unload', names });
    assert.equal(rejected.response.ok, false);
    assert.equal(rejected.response.error.code, 'INVALID_ARGS');
    assert.equal(rejected.admitted, null);
    assert.deepEqual(stateOf(engine, SCOPE_A), beforeA);
    assert.deepEqual(stateOf(engine, SCOPE_B), beforeB);
  });
}

test('被拒的旧动作不消耗合法候选 ref；只有正常 load 才能提交对应选择', async () => {
  const { engine } = await makeEngine();
  const search = engine.handleSearch({ category: 'files', query: 'grep' }, SCOPE_A);
  const hit = search.data.candidates.find((c) => c.name === 'grep');
  assert.ok(hit && !hit.loaded);
  const candidates = [{ ref: hit.ref, revision: hit.revision }];
  const rejected = await loadTools(engine, SCOPE_A, { action: 'unload', candidates });
  assert.equal(rejected.response.error.code, 'INVALID_ARGS');
  assert.equal(rejected.admitted, null);
  assert.equal(stateOf(engine, SCOPE_A).budgets.activeCount, 0);
  const allowed = await loadTools(engine, SCOPE_A, { candidates });
  assert.equal(allowed.response.ok, true);
  assert.deepEqual(allowed.response.data.loaded, ['grep']);
  assert.equal(allowed.admitted[0].revision, hit.revision);
});

test('满额后的旧请求不能腾位；只有真正下架才扣除该名的数量和 schema 字节', async () => {
  const bindings = sampleBindings();
  const { engine } = await makeEngine({ bindings, engineConfig: { budgets: { maxActiveTools: 2 } } });
  assert.equal((await loadTools(engine, SCOPE_A, { names: ['glob', 'grep'] })).response.ok, true);
  const before = stateOf(engine, SCOPE_A);
  const removed = engine.getCatalog().entries.get('t_files_glob');

  const rejected = await loadTools(engine, SCOPE_A, { action: 'unload', names: ['glob'] });
  assert.equal(rejected.response.error.code, 'INVALID_ARGS');
  assert.deepEqual(stateOf(engine, SCOPE_A), before);
  const full = await loadTools(engine, SCOPE_A, { names: ['edit_file'] });
  assert.equal(full.response.error.code, 'BUDGET_EXCEEDED');
  assert.equal(full.admitted, null);

  const outcome = engine.refreshCatalog(bindings.filter((b) => b.toolId !== removed.toolId));
  assert.deepEqual(outcome.invalidatedNames, ['glob']);
  const after = stateOf(engine, SCOPE_A);
  assert.deepEqual(after.selected.map((s) => s.name), ['grep']);
  assert.equal(after.invalidated[0].revision, removed.revision);
  assert.equal(after.invalidated[0].reason, 'tool-removed');
  assert.equal(after.budgets.activeCount, 1);
  assert.equal(after.budgets.activeSchemaBytes, before.budgets.activeSchemaBytes - removed.wireBytes);
  assert.equal((await loadTools(engine, SCOPE_A, { names: ['glob'] })).response.error.code, 'TOOL_UNAVAILABLE');
  const fit = await loadTools(engine, SCOPE_A, { names: ['edit_file'] });
  assert.equal(fit.response.ok, true);
  assert.deepEqual(fit.response.data.loaded, ['edit_file']);
  assert.equal(stateOf(engine, SCOPE_A).budgets.activeCount, 2);
});
