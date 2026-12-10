// 三个发现入口实际交给模型的 definition 与中英文参数说明。
//
// description 是**模型每轮真的读到的面**：键名接错不会抛错，只会把空串发给模型，
// 协议外壳依然 ok:true。这是静默失效，只能由「所有 description 非空」的回归锁死。
//
// 覆盖：
//   * 中英文两种 locale 下，顶层 description 与每个参数 description 非空；
//   * 顶层 description **确实取自文案表**（硬编码会把 zh 界面退回英文）；
//   * 嵌套的 candidates.items.properties.ref/revision（最容易漏的一层）；
//   * 入口名、顺序与装配一致；不发已下线的模型动作。
import test from 'node:test';
import assert from 'node:assert/strict';

import { createEntryDefinitions } from '../../adapters/dsh/entries.mjs';
import { createText } from '../../domain/index.mjs';
import { makeEngine, SCOPE_A } from './helpers.mjs';

const LOCALES = ['en', 'zh'];

/** 用假的 defineTool 捕获定义，不需要宿主运行时。 */
function capture(locale) {
  const deps = {
    defineTool: (definition) => definition,
    resolve: () => {
      throw new Error('resolve 不应在本单测中被调用');
    },
    text: createText(locale),
  };
  return { definitions: createEntryDefinitions(deps) };
}

function byName(definitions) {
  return new Map(definitions.map((def) => [def.name, def]));
}

/** 收集一个 definition 里所有 description 字符串（含嵌套）。 */
function descriptionsOf(definition) {
  const out = [['description', definition.description]];
  const parameters = definition.parameters ?? {};
  for (const [key, schema] of Object.entries(parameters)) {
    out.push([`parameters.${key}`, schema.description]);
    const nested = schema?.items?.properties ?? {};
    for (const [nestedKey, nestedSchema] of Object.entries(nested)) {
      out.push([`parameters.${key}.items.properties.${nestedKey}`, nestedSchema.description]);
    }
  }
  return out;
}

test('只登记 list、search、load，两个语言版本的入口及顺序相同', () => {
  for (const locale of LOCALES) {
    assert.deepEqual(capture(locale).definitions.map((d) => d.name), ['tool_list', 'tool_search', 'tool_load']);
  }
});

test('三个入口的真实成功回执及旧请求的错误回执均发送协议版本 4', async () => {
  const { engine } = await makeEngine();
  const definitions = byName(createEntryDefinitions({
    defineTool: (d) => d, resolve: () => ({ engine, scope: SCOPE_A }),
  }));
  for (const [name, args, ok] of [
    ['tool_list', { view: 'state' }, true],
    ['tool_search', { category: 'files', query: 'glob' }, true],
    ['tool_load', { names: ['glob'] }, true],
    ['tool_load', { action: 'unload', names: ['glob'] }, false],
  ]) {
    const receipt = JSON.parse(await definitions.get(name).execute(args, {}));
    assert.equal(receipt.protocolVersion, 4);
    assert.equal(receipt.tool, name);
    assert.equal(receipt.ok, ok);
    if (!ok) assert.equal(receipt.error.code, 'INVALID_ARGS');
  }
});

for (const locale of LOCALES) {
  test(`[${locale}] 所有模型可见 description 非空（含 candidates 嵌套字段）`, () => {
    const empty = [];
    for (const definition of capture(locale).definitions) {
      for (const [path, text] of descriptionsOf(definition)) {
        if (typeof text !== 'string' || !text.trim()) empty.push(`${definition.name}.${path}`);
      }
    }
    assert.deepEqual(empty, [], `空 description: ${empty.join(', ')}`);
  });

  test(`[${locale}] 每个入口的顶层 description 取自文案表，不得硬编码`, () => {
    const table = createText(locale);
    for (const definition of capture(locale).definitions) {
      assert.equal(
        definition.description,
        table.t(['entry', definition.name, 'description']),
        `${definition.name} 的 description 必须等于 entry.${definition.name}.description`,
      );
    }
  });

  test(`[${locale}] tool_load 参数说明全部已接线（无 action/toolIds）`, () => {
    const load = byName(capture(locale).definitions).get('tool_load');
    const props = load.parameters;
    assert.equal(typeof props.names.description, 'string');
    assert.equal(typeof props.candidates.description, 'string');
    assert.equal(typeof props.candidates.items.properties.ref.description, 'string');
    assert.equal(typeof props.candidates.items.properties.revision.description, 'string');
    assert.deepEqual(Object.keys(props).sort(), ['candidates', 'names']);
  });

  test(`[${locale}] tool_load 说明下一请求生效，不引导模型调用旧入口`, () => {
    const load = byName(capture(locale).definitions).get('tool_load');
    assert.match(load.description, /next request|下一次请求/i);
    assert.doesNotMatch(load.description, /tool_unload/);
  });
}
