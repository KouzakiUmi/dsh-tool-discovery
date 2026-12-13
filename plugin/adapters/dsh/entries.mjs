// plugin/adapters/dsh/entries.mjs
// 三个 typed definition：tool_list / tool_search / tool_load。
//
//   * 各自**完整**的输入/输出 schema 与 output.render。
//   * execute 只做接线：把宿主 exec 的 scope 交给 domain，返回协议外壳。
//     load 成功后由 lifecycle.commitAdmissions 提交给准入存储与掩码。
//   * 失败一律返回标准错误外壳（ok:false + error.code）作为结果文本，
//     不抛出——DSH 会把 execute 抛错渲染成 `Error: <message>` 非 JSON 文本，
//     破坏协议外壳契约。
import { DomainError, LIST_VIEWS, errorEnvelope, createText, domainText } from '../../domain/index.mjs';

function envelopeJson(envelope) {
  return JSON.stringify(envelope);
}

/**
 * @param {{defineTool:Function,
 *          resolve:(exec:any)=>{engine:any,scope:any,runtime:any},
 *          commitAdmissions:(runtime:any, rows:any[])=>void,
 *          text?:{t:(p:string[])=>string|undefined}}} deps
 */
function definitionFor(deps, spec) {
  return deps.defineTool({
    name: spec.name,
    // 入口只读写当前会话的目录和准入。新旧 defineTool 各取自己支持的执行位置字段。
    host: 'independent',
    environment: 'independent',
    description: spec.description,
    parameters: spec.parameters,
    output: {
      schema: { type: 'string' },
      render: (args, value) => [{ type: 'text', text: String(value) }],
    },
    execute: async (args, exec) => {
      let resolved;
      try {
        resolved = deps.resolve(exec);
      } catch (error) {
        const err = error instanceof DomainError
          ? error
          : new DomainError('INCOMPATIBLE_COMPOSITION', (deps.text ?? domainText).t(['sessionContextUnavailable']));
        return envelopeJson(errorEnvelope(spec.name, spec.operation, err));
      }
      const { engine, scope, runtime } = resolved;
      const operation = spec.run(engine, scope, args, runtime);
      const envelope = await (deps.trackOperation?.(operation) ?? operation);
      return envelopeJson(envelope);
    },
  });
}

/**
 * 构造三个入口 definition。
 * @param {{defineTool:Function,
 *          resolve:(exec:any)=>{engine:any,scope:any,runtime:any},
 *          commitAdmissions:(runtime:any, rows:any[])=>void,
 *          text?:{t:(p:string[])=>string|undefined}}} deps
 */
export function createEntryDefinitions(deps) {
  const text = deps.text ?? createText();
  const d = (...path) => text.t(path) ?? '';
  const load = (key) => d('entry', 'tool_load', key);
  const shared = (key) => d('entry', 'tool_list', key);

  const runLoad = async (engine, scope, args, runtime) => {
    const commit = runtime ? (rows) => deps.commitAdmissions(runtime, rows) : undefined;
    const { response } = await engine.handleLoad(args, scope, commit);
    return response;
  };

  return [
    definitionFor(deps, {
      name: 'tool_list',
      operation: 'list',
      description: d('entry', 'tool_list', 'description'),
      parameters: {
        view: { type: 'string', enum: [...LIST_VIEWS], description: d('entry', 'tool_list', 'view') },
        category: { type: 'string', description: d('entry', 'tool_list', 'category') },
        cursor: { type: 'string', description: d('entry', 'tool_list', 'cursor') },
        limit: { type: 'integer', description: d('entry', 'tool_list', 'limit') },
      },
      run: (engine, scope, args) => Promise.resolve(engine.handleList(args, scope)),
    }),
    definitionFor(deps, {
      name: 'tool_search',
      operation: 'search',
      description: d('entry', 'tool_search', 'description'),
      parameters: {
        category: { type: 'string', required: true, description: d('entry', 'tool_search', 'category') },
        query: { type: 'string', required: true, description: d('entry', 'tool_search', 'query') },
        limit: { type: 'integer', description: d('entry', 'tool_search', 'limit') },
      },
      run: (engine, scope, args) => Promise.resolve(engine.handleSearch(args, scope)),
    }),
    definitionFor(deps, {
      name: 'tool_load',
      operation: 'load',
      description: load('description'),
      parameters: {
        candidates: {
          type: 'array',
          description: load('candidates'),
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              ref: { type: 'string', required: true, description: shared('candidateRef') },
              revision: { type: 'string', description: shared('candidateRevision') },
            },
          },
        },
        names: { type: 'array', description: load('names'), items: { type: 'string' } },
      },
      run: runLoad,
    }),
  ];
}
