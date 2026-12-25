// DSH 核心自带工具名 —— 常驻名单的默认基线。
//
// 为什么要显式列一份：工具注册表不携带来源信息，插件在运行时无法区分某个工具来自核心安装、
// 还是来自 profile 里装的插件或 MCP server。因此核心自带的工具在这里逐一写名。
//
// 派生时点（2026-12-02，DSH NEXT 2.0.25-next / DSH Core @ 0.2.3-alpha.3）：由
// scripts/scan-core-tools.mjs 对安装根全部 34 个 patch 文件（presets/*.patch.yml + 各 bundle
// cordis.patch.yml）做并集扫描生成候选，再逐项核验实际注册：
//   * 相对 rc.1 基线新增/改名 14 项：document_convert/recalculate/render、timeline_*、
//     user_terminal_*、enter_worktree/exit_worktree、cordis_inspect、以及配置驱动的
//     subagent_oar（toolName: z.string().min(1).default("subagent_oar")）；
//   * rc.1 的 cordis_inspect_list/cordis_inspect_query 在 Alpha 3 合并为 cordis_inspect；
//     create_worktree/propose_action/spawn_teammate/working_directory 在 Alpha 3 已无服务端
//     注册，但本包仍声明 0.2.2-rc.1 兼容，所以这 6 个名字继续留在并集基线里——名单是
//     跨受支持宿主的并集，宿主只会投影自己实际提供的名字。
//   * 动态注入的 subagent/subagent_fork/workflow/exit_plan_mode 经声明 config.toolName 与
//     字面注册核验；apply_patch 对应 tool-fs applyPatch 开关；bash/pwsh 平台条件禁用按
//     跨平台并集保留；未挂载的 dsh-tool-str-replace-editor 与默认 disabled 的
//     session_send_message 不计入。
//
// 0.4.0-alpha.1（2026-12-25，41 个 patch 文件并集）：新增官方 IM bundle 的 8 项 `im_*`。
// `change_host`/`list_host` 由远程执行主机 bundle 的 switch 样式注册（单机会话由宿主隐藏），
// 多主机会话须经 tool_load 准入，不并入默认常驻名单。
//
// 维护约定：Core 升版须核验并按差集更新此名单及派生依据；离线检查与动态贡献边界见
// plugin/docs/12-core-tools-maintenance.md，不能仅更新 peer 范围。
//
// 这是**默认值**，不是强制集合：配置里显式给出的 `alwaysVisible` 会完整替换它（包括 `[]`），
// 部署因此可以增删初始工具而无需改这个文件。某个宿主没有的名字无害：投影只保留该宿主真正
// 提供的工具。
//
// 注意（已知语义边界）：适配层的"运行时装载自证"会把当前 scope 内**可见**的核心工具并入常驻
// 名单，并且不经 load 即可执行 —— 所以**默认情况下**把某个核心工具从 `alwaysVisible` 里删掉，
// 只影响初始注入，不能阻止它回来。要让配置成为**上限**（没列出就必须先 load），把适配层的
// `respectAlwaysVisible` 打开；该开关的两个分支、三个观测面与已记录的覆盖缺口见
// plugin/docs/11-code-review-findings.md。
export const CORE_TOOL_NAMES = Object.freeze([
  // shell
  'bash', 'pwsh', 'terminal_close', 'terminal_list', 'terminal_open', 'terminal_read', 'terminal_send', 'terminal_signal',
  'user_terminal_list', 'user_terminal_read',
  // files
  'apply_patch', 'edit', 'read', 'read_image', 'write',
  // worktree
  'enter_worktree', 'exit_worktree',
  // file search
  'glob', 'grep',
  // interaction
  'ask_user_question', 'present', 'skill',
  // planning / goals / plan mode
  'create_goal', 'exit_plan_mode', 'get_goal', 'todo_write', 'update_goal',
  // background jobs
  'job_kill', 'job_list', 'job_output',
  // scheduling
  'schedule_create', 'schedule_edit', 'schedule_list', 'schedule_view',
  // documents / timeline
  'document_convert', 'document_recalculate', 'document_render',
  'timeline_pull', 'timeline_read', 'timeline_reply', 'timeline_tasks', 'timeline_tree',
  // web
  'web_fetch', 'web_search',
  // subagents & delegation
  'interrupt_agent', 'list_agents', 'list_subagent_models', 'send_message', 'subagent', 'subagent_fork',
  'subagent_oar', 'team_task_create', 'team_task_get', 'team_task_list', 'team_task_update', 'wait_agent',
  // workflow
  'workflow',
  // diagnostics
  'cordis_inspect', 'plugin_manager', 'plugin_market', 'session_event_read', 'session_event_search',
  'session_event_trace', 'session_search', 'session_trace',
  // workspace
  'load_workspace_dependencies',
  // agent loop
  'ralph',
  // integrations
  'list_mcp_resource_templates', 'list_mcp_resources', 'read_mcp_resource',
  // 官方 IM bundle（0.4）：机器人会话靠这些工具读写消息。
  'im_history', 'im_members', 'im_read', 'im_read_file', 'im_read_image', 'im_reply', 'im_send', 'im_send_file',
  // rc.1 兼容保留：Alpha 3 已无这些注册，但 0.2.2-rc.1 仍是受支持宿主。
  // 多出的名字在 Alpha 3 / 其它宿主上不会被投影，因此并集是安全的。
  'cordis_inspect_list', 'cordis_inspect_query', 'create_worktree',
  'propose_action', 'spawn_teammate', 'working_directory',
])
