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

test('双语 load/unload 的成功、拒绝与预算回执均指向实际支持的动作', async (t) => {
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
    assert.doesNotMatch(errorCodes(locale).BUDGET_EXCEEDED.message, /compact|压缩/i);

    const oldRoute = await engine.handleLoad({ action: 'unload', names: ['glob'] }, SCOPE_A);
    assert.equal(oldRoute.response.error.code, 'INVALID_ARGS');
    assert.match(oldRoute.response.error.message, /tool_unload/);
    assert.doesNotMatch(oldRoute.response.error.message, /compact|压缩/i);
    for (const args of [{}, { names: [] }]) {
      const empty = await engine.handleUnload(args, SCOPE_A);
      assert.equal(empty.response.error.code, 'INVALID_ARGS');
      assert.equal(empty.response.error.message, text.t(['detail', 'unloadNeedsNames']));
      assert.match(empty.response.error.message, /names/);
      assert.doesNotMatch(empty.response.error.message, /candidates/);
    }
    const denied = await engine.handleUnload({ names: ['glob', 'tool_list'] }, SCOPE_A);
    assert.equal(denied.response.error.code, 'INVALID_ARGS');
    assert.equal(denied.response.error.message, text.t(['detail', 'protectedNotUnloadable']));
    assert.equal(engine.getState(SCOPE_A).selected.size, 1, '被拒后已选择的仍保留');
    const unloaded = await engine.handleUnload({ names: ['glob'] }, SCOPE_A);
    assert.deepEqual(unloaded.response.data.unloaded, ['glob']);
    assert.equal(unloaded.response.nextAction, text.t(['nextAction', 'unloadNext']));
    assert.notEqual(unloaded.response.nextAction, load.response.nextAction);
    assert.match(unloaded.response.nextAction, /tool_load/);
    assert.equal((await engine.handleLoad({ names: ['grep'] }, SCOPE_A)).response.ok, true);
  }
});

test('四入口的未知 resolve 异常只返回本激活的通用文案，不泄漏原始异常', async () => {
  for (const locale of ['zh', 'en']) {
    const text = createText(locale);
    const entries = createEntryDefinitions({
      defineTool: spec => spec, text, resolve: () => { throw Error('not for the model'); },
    });
    for (const entry of entries) {
      const { error } = JSON.parse(await entry.execute({}, {}));
      assert.equal(error.code, 'INCOMPATIBLE_COMPOSITION');
      assert.equal(error.message, text.t(['sessionContextUnavailable']));
    }
  }
});
