// plugin/domain/constants.mjs
// 协议版本、错误码元数据、预算默认值、受控类别与受控匹配标签。
// 宿主无关:不 import Cordis / DSH / 第三方包。
import { createText } from './locale.mjs';

/** v4 removes model-initiated unloading. This is not the admission storage version. */
export const PROTOCOL_VERSION = 4;

export const ENTRY_TOOL_NAMES = Object.freeze(['tool_list', 'tool_search', 'tool_load']);
export const LOAD_TOOL_NAME = 'tool_load';

/** 02 §3 受控类别(顺序即导航默认顺序)。 */
export const CONTROLLED_CATEGORIES = Object.freeze([
  'files', 'shell', 'web', 'browser', 'desktop', 'github',
  'documents', 'data', 'agents', 'images', 'integrations', 'other',
]);

// Compatibility-only data for existing ./domain consumers and saved configurations.
// The current host adapter does not use these two estimates to limit model requests.
const LEGACY_BUDGET_DEFAULTS = Object.freeze({ initialSchemaTargetTokens: 2048, maxInitialBytes: 8192 });
export const DEPRECATED_BUDGET_KEYS = Object.freeze(Object.keys(LEGACY_BUDGET_DEFAULTS));

/**
 * 预算默认值。
 *
 * **默认不粗暴限制**：所有「数量 / 批次 / 字节 / 查询长度」这类**硬上限**默认
 * 为 `null`（关闭）。默认输出策略、分页和资格校验不依赖启用硬限额。
 *
 * 编码约定（重要）：
 *   * `null` = 关闭。null 是 JSON 可表达的，不会静默变成别的语义。
 *   * 显式正整数 = 启用该上限。
 *   * **绝不用 `Infinity`**：它进不了协议 JSON，`JSON.stringify` 会把它写成 null，
 *     于是"关闭"与"配置缺失"在出站面上变得不可区分，而且错误详情里会出现无效值。
 *
 * 其余键的语义：
 *   * `defaultListLimit` / `defaultSearchLimit`：**默认输出策略**。它们决定"一页/
 *     一次搜索默认给多少"，本身就是有界的，且模型可以逐次翻页或显式要更大的 limit。
 *     关闭硬上限**不会**让输出变得无界。
 *   * `listCursorTtlMs` / `candidateTtlMs`：TTL，本轮不改。
 *   * `maxInitialCategories`：等于受控分类的自然总数（12），用于自然遍历导航，
 *     **不是**权限门槛。
 *   * `initialSchemaTargetTokens` / `maxInitialBytes`：**历史目标值**，生产路径当前
 *     未使用（初始导航不预热任何 schema）。不得对外宣称为"实测保证的初始 2K"。
 */
export const DEFAULT_BUDGETS = Object.freeze({
  // Retain the published domain DTO shape, not a list of user-editable settings.
  ...LEGACY_BUDGET_DEFAULTS,
  // 受控分类的自然总数：自然遍历，不是门槛。
  maxInitialCategories: 12,
  // 默认输出策略：保持有界。
  defaultListLimit: 20,
  defaultSearchLimit: 5,
  // TTL：本轮不变。
  listCursorTtlMs: 900_000,
  candidateTtlMs: 900_000,
  // 以下全部是可选硬上限，默认关闭（null = 不限制）。
  maxListLimit: null,
  maxListResultBytes: null,
  maxSearchLimit: null,
  maxSearchResultBytes: null,
  maxQueryCodePoints: null,
  maxLoadBatch: null,
  maxActiveTools: null,
  maxActiveSchemaBytes: null,
  maxSkillBytesPerLoad: null,
});

/**
 * 可以用 `null` 关闭的硬上限键。其余键必须始终是正整数。
 * resolveBudgets 依赖这张表区分「可关闭的限额」与「必须为数字的策略/TTL」。
 */
export const OPTIONAL_LIMIT_KEYS = Object.freeze([
  'maxListLimit', 'maxListResultBytes', 'maxSearchLimit', 'maxSearchResultBytes',
  'maxQueryCodePoints', 'maxLoadBatch', 'maxActiveTools', 'maxActiveSchemaBytes',
  'maxSkillBytesPerLoad',
]);

/**
 * 错误码元数据。message 面向模型,保持稳定且不泄漏存在性。
 * message 随界面语言变化,故本表按 locale 生成而非模块级常量。
 * @param {string} [locale] 宿主界面语言；缺省英文。
 * @returns {Readonly<Record<string,{message:string;retryable:boolean;recovery:string}>>}
 */
export function errorCodes (locale) {
  const text = createText(locale);
  return Object.freeze({
    INVALID_ARGS: { message: text.t(['error', 'INVALID_ARGS']), retryable: false, recovery: 'fix_arguments' },
    CATEGORY_UNAVAILABLE: { message: text.t(['error', 'CATEGORY_UNAVAILABLE']), retryable: false, recovery: 'list_categories' },
    NO_MATCH: { message: text.t(['error', 'NO_MATCH']), retryable: true, recovery: 'rewrite_query_or_browse_names' },
    CURSOR_UNAVAILABLE: { message: text.t(['error', 'CURSOR_UNAVAILABLE']), retryable: true, recovery: 'restart_from_first_page' },
    TOOL_UNAVAILABLE: { message: text.t(['error', 'TOOL_UNAVAILABLE']), retryable: false, recovery: 'browse_or_search_again' },
    CANDIDATE_UNAVAILABLE: { message: text.t(['error', 'CANDIDATE_UNAVAILABLE']), retryable: true, recovery: 'search_again' },
    STALE_CANDIDATE: { message: text.t(['error', 'STALE_CANDIDATE']), retryable: true, recovery: 'select_again' },
    SELECTION_CHANGED: { message: text.t(['error', 'SELECTION_CHANGED']), retryable: true, recovery: 'select_again' },
    COMPACTION_REQUIRED: { message: text.t(['error', 'COMPACTION_REQUIRED']), retryable: false, recovery: 'wait_for_successful_compaction' },
    // Covers result sizes as well as load limits. Compaction does not revoke admission.
    BUDGET_EXCEEDED: { message: text.t(['error', 'BUDGET_EXCEEDED']), retryable: false, recovery: 'reduce_request_or_review_limits' },
    STATE_NOT_READY: { message: text.t(['error', 'STATE_NOT_READY']), retryable: true, recovery: 'retry_when_ready' },
    TOOL_NOT_LOADED: { message: text.t(['error', 'TOOL_NOT_LOADED']), retryable: false, recovery: 'call_tool_load_first' },
    TOOL_NOT_ADVERTISED: { message: text.t(['error', 'TOOL_NOT_ADVERTISED']), retryable: true, recovery: 'wait_for_next_request' },
    INCOMPATIBLE_PRESENTATION: { message: text.t(['error', 'INCOMPATIBLE_PRESENTATION']), retryable: false, recovery: 'use_native_only' },
    INCOMPATIBLE_COMPOSITION: { message: text.t(['error', 'INCOMPATIBLE_COMPOSITION']), retryable: false, recovery: 'fix_composition' },
    ENGINE_DISPOSED: { message: text.t(['error', 'ENGINE_DISPOSED']), retryable: false, recovery: 'retry_when_ready' },
  });
}

/**
 * 默认语言的错误码表（模块级便利导出，等价于 errorCodes()）。
 * 需要按界面语言取表的调用方应改用 errorCodes(locale)。
 * @type {Readonly<Record<string,{message:string;retryable:boolean;recovery:string}>>}
 */
export const ERROR_CODES = errorCodes();

/** 受控、可解释的匹配标签(02 §5:matchReasons 必须是受控标签)。 */
export const MATCH_REASONS = Object.freeze({
  EXACT_NAME: 'exact-name',
  NAME_TOKEN: 'name-token',
  SYNONYM: 'synonym',
  CATEGORY_TOKEN: 'category-token',
  SUMMARY_TOKEN: 'summary-token',
  SKILL_TOKEN: 'skill-token',
});

/** 排序信号权重:exact-name > name-token > synonym > category-token > summary-token > skill-token。 */
export const SIGNAL_WEIGHTS = Object.freeze({
  [MATCH_REASONS.EXACT_NAME]: 100,
  [MATCH_REASONS.NAME_TOKEN]: 12,
  [MATCH_REASONS.SYNONYM]: 8,
  [MATCH_REASONS.CATEGORY_TOKEN]: 6,
  [MATCH_REASONS.SUMMARY_TOKEN]: 3,
  [MATCH_REASONS.SKILL_TOKEN]: 2,
});

/**
 * 受控同义词表(01 §5.3:同义词来自受控词表,不依赖描述恰好含用户关键词)。
 * 每组第一个元素是概念 id,其后是**双向**触发表:
 *  - 查询侧:用户可能说的中文/英文目标描述;
 *  - 文档侧:工具名与用途描述中可能出现的英文短语。
 * 两侧共用 search.mjs 的 synonymConcepts:CJK 触发词无词边界,保持子串匹配;
 * 拉丁触发词按词边界匹配并容许常见屈折后缀,故同一条目仍可被中英文查询同时命中。
 * 只用于检索扩展,不影响分类、资格或权限。
 */
export const SYNONYM_GROUPS = Object.freeze([
  Object.freeze([
    'locate-files',
    // 查询侧
    '找文件', '定位文件', '查找文件', '文件在哪', '按路径', '路径模式', '文件路径',
    '列出文件', '文件名字', '哪些文件', 'find files', 'locate files', 'file paths',
    'which files', 'list files',
    // 文档侧
    'by path', 'path pattern', 'file entries', 'file path', 'file name',
  ]),
  Object.freeze([
    'read-file',
    '读取文件', '读取文件内容', '读文件', 'read file', 'read a file', 'file body',
  ]),
  Object.freeze([
    'search-content',
    '搜正文', '全文搜索', '内容检索', '在正文', '正文里', '字符串', '内容中',
    'search content', 'grep', 'full text', 'inside files',
    'file content', 'file contents', 'inside file', 'search text', 'text search',
  ]),
  Object.freeze([
    'modify-file',
    '改文件', '修改文件', '写文件', '替换内容', 'edit file', 'modify file', 'write file',
    'edit', 'modify', 'rewrite',
  ]),
  Object.freeze([
    'run-command',
    '执行命令', '跑命令', '终端', '运行程序', 'shell', 'run command', 'terminal', 'cli',
    'command', 'execute',
  ]),
  Object.freeze([
    'fetch-web',
    '抓网页', '读取网页', '网页内容', '获取网页', 'fetch web', 'http request', 'read page source',
    'web page', 'over http', 'fetch a',
  ]),
  Object.freeze([
    'web-search',
    '搜网', '搜索结果', '搜索引擎', '搜一下', 'web search', 'search engine', 'search results',
  ]),
  Object.freeze([
    'browser-control',
    '操作网页', '点击', '填表单', '在页面上', 'browser', 'click', 'form input', 'interact with page',
    'click an element',
  ]),
  Object.freeze([
    'desktop-control',
    '操作桌面', '桌面输入', '在屏幕上', 'desktop', 'type on screen', 'desktop input',
    'on the desktop',
  ]),
  Object.freeze([
    'github-api',
    '拉取请求', '代码仓库协作', '合并请求', 'pull request', 'repository', 'github',
    'prs',
  ]),
  Object.freeze([
    'office-docs',
    '文档表格', '表格文件', '办公文档', '电子表格', 'excel', 'word', 'spreadsheet', 'office document',
    'office', 'document',
  ]),
  Object.freeze([
    'subagent',
    '子代理', '委派', '分派任务', 'spawn agent', 'subagent', 'delegate', 'spawn a subagent',
  ]),
  Object.freeze([
    'view-image',
    '看图', '查看图片', '图片内容', 'view image', 'inspect image', 'image reading',
    'view an image',
  ]),
  Object.freeze([
    'generate-image',
    '生成图片', '画图', '生成一张图', 'generate image', 'draw image', 'image creation',
    'generate an image',
  ]),
  Object.freeze([
    'data-query',
    '查数据', '单位换算', '换算', '转换', 'convert', 'unit', 'numeric transform',
    'convert numeric',
  ]),
  // ---- 2026-10 扩充：删除/移动/复制、压缩解压、进程/环境变量/日志、
  // 时间转换、数据库、定时任务是高频意图，此前词表全缺（中文查询唯一的
  // 桥就是这张表）。触发词保持受控短语，避免单字/双字母误命中。
  Object.freeze([
    'delete-file',
    '删除文件', '删掉文件', '移除文件', '删除数据', 'delete file', 'remove file',
    'delete a file', 'file deletion',
  ]),
  Object.freeze([
    'move-rename',
    '移动文件', '移动到', '重命名', '改名', '换个名字', 'move file', 'rename file',
    'rename', 'move a file',
  ]),
  Object.freeze([
    'copy-file',
    '复制文件', '拷贝文件', '复制一份', 'copy file', 'duplicate file', 'make a copy',
  ]),
  Object.freeze([
    'archive-extract',
    '压缩文件', '解压', '解压缩', '打包', '归档', 'compress file', 'extract file',
    'archive file', 'unzip', 'zip a', 'tar',
    // 注意不给裸词 'archive'：网页存档/邮件归档（web archive、archived emails）是
    // 另一种"归档"，裸词会把它们误吸进"解压压缩包"概念。
  ]),
  Object.freeze([
    'process-control',
    '查看进程', '杀进程', '结束进程', '进程列表', 'process list', 'kill process',
    'running process', 'list processes',
  ]),
  Object.freeze([
    'env-var',
    '环境变量', '读取环境变量', '设置环境变量', 'environment variable', 'env var',
    // 注意不给裸词 'environment'："运行环境/社区环境"类描述会误触发，只收短语。
  ]),
  Object.freeze([
    'log-view',
    '看日志', '查看日志', '运行日志', '日志文件', '日志内容', 'log file', 'view logs',
    'read logs', 'tail log', 'application log',
  ]),
  Object.freeze([
    'time-convert',
    '时间戳', '时区', '时间转换', '换算时间', '格式化时间', 'timestamp', 'timezone',
    'time zone', 'convert time', 'format time', 'date format',
  ]),
  Object.freeze([
    'database-query',
    '数据库', '执行查询', '查询表', '连接数据库', 'database query', 'run sql',
    'execute sql', 'sql query', 'database table', 'connect to database',
  ]),
  Object.freeze([
    'schedule-task',
    '定时任务', '计划任务', '定期执行', '每隔一段时间', 'scheduled task',
    'schedule task', 'cron job', 'run periodically', 'periodic task',
  ]),
]);

/** 同义词扩展触发词 → 概念,运行时构建(只读)。 */
export const SYNONYM_INDEX = Object.freeze(
  SYNONYM_GROUPS.reduce((acc, group) => {
    const concept = group[0];
    for (const term of group) acc[term] = concept;
    return acc;
  }, Object.create(null)),
);
