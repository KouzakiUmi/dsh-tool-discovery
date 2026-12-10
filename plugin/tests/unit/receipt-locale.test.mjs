// 模型看到的实际回执：运行中切换文案不改选择；字节限额按同一份 UTF-8 JSON 度量。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createText, domainText, errorCodes, setDomainLocale } from '../../domain/index.mjs';
import { createEntryDefinitions } from '../../adapters/dsh/entries.mjs';
import { binding, makeEngine, SCOPE_A } from './helpers.mjs';

const bytes = (value) => Buffer.byteLength(JSON.stringify(value), 'utf8');

test('已有 engine 热切后 list/search 按新语言的完整外壳计费；显式语言的独立 engine 不跟随', async (t) => {
  const previous = domainText.locale;
  t.after(() => setDomainLocale(previous));
  setDomainLocale('en');
  let liveText = createText('en');
  const bindings = [binding({ name: 'probe_read' })];
  const { engine } = await makeEngine({ bindings, engineConfig: { getText: () => liveText } });
  const { engine: pinned } = await makeEngine({ bindings, engineConfig: { locale: 'en' } });
  const load = await engine.handleLoad({ names: ['probe_read'] }, SCOPE_A);
  assert.equal(load.response.ok, true);

  const readList = e => e.handleList({ category: 'all' }, SCOPE_A);
  const readSearch = e => e.handleSearch({ category: 'all', query: 'probe_read' }, SCOPE_A);
  for (const [request, budgetKey, nextKey, detailKey] of [
    [readList, 'maxListResultBytes', 'searchAfterList', 'nameOverByteBudget'],
    [readSearch, 'maxSearchResultBytes', 'pickCandidateThenLoad', 'candidateCardOverByteBudget'],
  ]) {
    liveText = createText('en');
    engine.setBudgets(null);
    const english = request(engine);
    assert.equal(english.nextAction, createText('en').t(['nextAction', nextKey]));
    liveText = createText('zh');
    const chinese = request(engine);
    assert.equal(chinese.nextAction, createText('zh').t(['nextAction', nextKey]));
    assert.equal(request(pinned).nextAction, english.nextAction);
    assert.notEqual(bytes(chinese), bytes(english), '前置：两语言的回执字节数不同');
    engine.setBudgets({ [budgetKey]: bytes(chinese) });
    const exact = request(engine);
    assert.equal(exact.ok, true, '完整回执恰好放下时必须成功');
    assert.equal(bytes(exact), bytes(chinese));
    engine.setBudgets({ [budgetKey]: bytes(chinese) - 1 });
    const short = request(engine);
    assert.equal(short.ok, false);
    assert.equal(short.error.code, 'BUDGET_EXCEEDED');
    assert.equal(short.error.message, createText('zh').t(['detail', detailKey]));
  }
  assert.equal(engine.getState(SCOPE_A).selected.size, 1);
  assert.equal(domainText.locale, 'en', '独立 engine 和激活不应改变领域默认语言');
  const queued = engine.handleLoad({ names: [] }, SCOPE_A);
  liveText = createText('en');
  const [zhFailure, enFailure] = await Promise.all([queued, pinned.handleLoad({ names: [] }, SCOPE_A)]);
  assert.equal(zhFailure.response.error.message, createText('zh').t(['detail', 'loadNeedsOne']));
  assert.equal(enFailure.response.error.message, createText('en').t(['detail', 'loadNeedsOne']));
});

test('双语 load、超限、旧 action 拒绝仍保留选择，不把模型引向已删除的操作', async (t) => {
  const previous = domainText.locale;
  t.after(() => setDomainLocale(previous));
  for (const locale of ['en', 'zh']) {
    setDomainLocale(locale);
    const text = createText(locale);
    const { engine } = await makeEngine({ engineConfig: { budgets: { maxActiveTools: 1 } } });
    const load = await engine.handleLoad({ names: ['glob'] }, SCOPE_A);
    assert.equal(load.response.nextAction, text.t(['nextAction', 'callNextRequest']));
    const tooMany = await engine.handleLoad({ names: ['grep'] }, SCOPE_A);
    assert.equal(tooMany.response.error.code, 'BUDGET_EXCEEDED');
    assert.equal(tooMany.response.error.message, text.t(['detail', 'activeToolCount']));
    assert.equal(tooMany.response.error.recovery, 'reduce_request_or_review_limits');
    assert.doesNotMatch(errorCodes(locale).BUDGET_EXCEEDED.message, /unload|卸载|compact|压缩/i);

    const oldRoute = await engine.handleLoad({ action: 'unload', names: ['glob'] }, SCOPE_A);
    assert.equal(oldRoute.response.error.code, 'INVALID_ARGS');
    assert.equal(oldRoute.response.error.message, text.t(['detail', 'unknownAction']));
    assert.doesNotMatch(oldRoute.response.error.message, /unload|卸载|compact|压缩/i);
    assert.equal(engine.handleUnload, undefined, '领域引擎也不再提供旧入口的处理器');
    assert.deepEqual(engine.handleList({ view: 'loaded', category: 'all' }, SCOPE_A).data.names, ['glob']);
    const unchanged = await engine.handleLoad({ names: ['grep'] }, SCOPE_A);
    assert.equal(unchanged.response.error.code, 'BUDGET_EXCEEDED', '被拒的旧动作不能释放配额');
  }
});

test('未指定语言的独立引擎在排队前固定该次语言与限额，不冻结后续调用或共用旧选择', async t => {
  const previous = domainText.locale;
  t.after(() => setDomainLocale(previous));
  setDomainLocale('zh');
  const { engine } = await makeEngine({ engineConfig: { budgets: { maxLoadBatch: 2, maxActiveTools: 2 } } });
  const first = engine.handleLoad({ names: ['glob', 'grep'] }, SCOPE_A);
  const bad = engine.handleLoad({}, SCOPE_A);
  engine.setBudgets({ maxLoadBatch: 1, maxActiveTools: 1 });
  setDomainLocale('en');
  const next = engine.handleLoad({ names: ['glob', 'grep'] }, SCOPE_A);
  const extra = engine.handleLoad({ names: ['web_fetch'] }, SCOPE_A);
  assert.deepEqual((await first).response.data.loaded, ['glob', 'grep']);
  assert.equal((await bad).response.error.message, createText('zh').t(['detail', 'loadNeedsOne']));
  assert.equal((await next).response.error.message, createText('en').t(['detail', 'namesOverBatch']));
  assert.equal((await extra).response.error.code, 'BUDGET_EXCEEDED', '后到事务读取最新已选集合');
});

test('仅有三个入口，未知 resolve 异常只返回本激活的通用文案，不泄漏原始异常', async () => {
  for (const locale of ['zh', 'en']) {
    const text = createText(locale);
    const entries = createEntryDefinitions({
      defineTool: spec => spec, text, resolve: () => { throw Error('not for the model'); },
    });
    assert.deepEqual(entries.map(e => e.name), ['tool_list', 'tool_search', 'tool_load']);
    assert.doesNotMatch(JSON.stringify(entries), /unload|卸载|compact|压缩/i);
    for (const entry of entries) {
      const { error } = JSON.parse(await entry.execute({}, {}));
      assert.equal(error.code, 'INCOMPATIBLE_COMPOSITION');
      assert.equal(error.message, text.t(['sessionContextUnavailable']));
    }
  }
});
