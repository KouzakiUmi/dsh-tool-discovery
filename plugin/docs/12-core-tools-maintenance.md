# 12 · 核心工具跟版与名单漂移

## 1. 维护约定

**DSH Core 升版必须核验并按差集更新 `CORE_TOOL_NAMES`**，同时更新其派生依据，不能仅更新 peer 范围。
基线见 [core-tools.mjs](<../domain/core-tools.mjs>)；检查器见 [check-core-tools.mjs](<../../scripts/check-core-tools.mjs>)。
宿主工具定义没有供本插件使用的来源契约；同名工具不等于来源已得到认证。
跟版清单不能用未核验的 `layers` 结构认证来源，也不要把 preset 的 `tool-*` 注册 ID 当成工具名。
这与现有 [tool-inventory.mjs](<../adapters/dsh/tool-inventory.mjs>) 为 UI/preset 读取登记层是不同用途：
后者有局部/unknown 边界，不是已核验的完整 Core 工具清单，也不能证明任意未来版本接口稳定。
核心同名自证只作用于维护表中的名称；上游新增一个不在表中的名字，不会自动成为可信核心身份。

> **0.6.0 起**：可信周期（epoch）/基线子系统已随旧投影路径移除，`requireTrustedEpoch*`
> 配置键与 `lifecycle:names-drift` 日志都不再存在于当前实现。本节及下文中出现这些名字的地方
> 只描述 0.5.x 时期的行为，不能当作当前契约；当前行为以 [00](<00-current-contract.md>) 为准。

## 2. 漂移日志（不改变授权；0.5.x 历史）

生命周期在恢复完成后的 pre-step 屏障与周期边界读取当前候选名单，产生 `lifecycle:names-drift`。
同一 runtime 的相同差异只记录一次；恢复一致后再次出现差异会重新记录。无 timer、无持久写。

| 字段 | 含义 |
|---|---|
| `added` / `removed` | 当前候选相对 `runtime.alwaysNames` 周期快照的新增 / 移除 |
| `effectiveOnly` | 实际 `alwaysNameSet` 中存在、周期快照没有的名字（例如 guard 自证） |
| `pendingAdded` | 当前候选有、实际集合还没有的名字；不表示工具必然存在或可执行 |
| `requireTrustedEpoch` / `baselineState` | 是否要求可信记录以及当前基线状态 |
| `point` | `pre-step` 或 `epoch-boundary`；边界日志比较的是更新前快照 |
| `activation` | 周期换名的条件说明，不是生效保证 |

候选由配置、preset 保留项和允许时的核心同名自证共同产生，日志**不归因于 Core 升级**。
候选读取失败记 `lifecycle:names-drift-unavailable`，不转储异常原文，不改变原门禁结果。

`requireTrustedEpoch=true` 时，周期名单更新必须满足周期/迁移资格并有可信记录 durable 落定；
缺失记录的老会话、迁移不合格或存储失败时，成功压缩本身不保证生效。
`respectAlwaysVisible=true` 是另一维约束：不再自动吸收未配置的核心同名工具。
这两项不能统称一个“严格模式”。本次不改变任一开关或 guard 行为。

“新增工具必须等压缩才可见”不是通用结论：默认 guard 的核心自证或显式 `tool_load` 都是独立路径。
常驻配置在已有 runtime 的周期内不主动更新，新 runtime 使用自己的初始化/恢复契约。
旧项 wire 冻结、新项追加，也不等于允许无记录地扩大执行授权。

## 3. 离线跟版检查

安装项目开发依赖后，可从已核验的解包发行版生成候选清单。扫描器使用项目的 YAML 解析器，
将读取范围限定在该安装根，并跳过技能模板目录。请使用发行版的安装根，避开正在使用的 Profile。

```sh
node scripts/scan-core-tools.mjs --root <已核验的解包安装根> --out core-tools-candidates.json
node scripts/check-core-tools.mjs --inventory audited-core-tools.json
```

扫描器从 bundle patch 与 preset 声明查找工具定义、配置指定的工具名及其来源文件。
它支持字面注册、`config.toolName` 的 zod 默认值（含 `z.string().min(1).default(...)` 等链式校验）与同文件常量；将条件注册、无法解析的声明与同名候选列为需要核验的项目；`--include-external` 将其他包的候选单独列入 `nonCore`。
候选清单标为 `complete: false`。核对实际注册、处理遗漏和同名冲突后，另存为已核验清单并交给检查器。

### 3.1 当前已核验基线（2026-12-25）

Core `0.4.0-alpha.1`（DSH NEXT 解包锚点，41 个 patch 文件并集）相对此前的 76 项新增 10 个静态候选。官方 IM bundle 的 8 个 `im_*` 并入基线，共 84 项；`change_host`/`list_host` 由远程执行主机 bundle（默认未启用）的 `switch` 样式注册，单机会话由宿主隐藏；切换执行主机不作为默认常驻权限，多主机会话须经 `tool_load`。此版本未提供的 8 个旧名按跨版本保留。

历史基线（2026-12-02）：

- Core `0.2.3-alpha.3`（DSH NEXT `2.0.25-next` 解包锚点），34 个 patch 文件并集。
- `CORE_TOOL_NAMES` 共 76 项，是受支持宿主的并集：Alpha 3 的 70 项，加上 rc.1 仍注册、Alpha 3 已无注册的 6 项（`cordis_inspect_list`/`cordis_inspect_query`/`create_worktree`/`propose_action`/`spawn_teammate`/`working_directory`）。多出的名字在 Alpha 3 上不会被投影。
- 扫描器输出 `missingFromBaseline=[]`；`absentFromComposition` 为上述 6 项，属于跨版本保留，不自动删除。私有已核验清单为 `.probe/audited-core-tools-alpha3.json`（70 项）。
- 配置驱动名 `subagent_oar` 经 `z.string().min(1).default(...)` 解析；`session_send_message` 因声明 `disabled: true` 未计入，`str_replace_editor` 未被任何 patch 挂载。
- 该清单是静态来源核验，不替代真实宿主组合测试；真实 Loader/mock provider 结果见 [05](<05-current-status.md>)。
- 本机运行扫描器前需要 `npm install --legacy-peer-deps`：扫描器依赖 devDependency `yaml`，而默认 peer 安装会把 DSH 包写进仓库根目录、污染锚点解析。
维护名单时逐项核对取证结果，扫描器自身只生成报告。`--out` 需要安装根之外的新文件路径。扫描命令退出 `0` 表示候选中没有基线漏项，`1` 表示有漏项，`2` 表示报告生成失败。

**Alpha 4 复核（2026-12-10）：** 该安装的 32 个 patch 扫到 70 个静态候选，唯一不在现有基线的是 `change_host`。安装包的 `dsh-client-ui-environment/cordis.patch.yml` 明确不启用它；`dsh-tool-environment` 仅在 `allowHostSwitch: true` 时才注册。故不把该可选操作升级为默认常驻权限。反过来，扫描中不再出现的 `subagent_oar` 与 rc.1 的六个旧名并非从所有支持版本消失，继续保留。这里核验的是默认名单，不是对所有 scope 或远程环境的兼容认证。

检查器不要求 SDK，不执行宿主包、不访问真实 profile，不使用隐式安装路径。
输入是**目标版本已核验的核心 composition 清单**，不是当前 profile 的全量工具列表。
按该版本的官方 preset 逐个解析实际插件贡献，再核验 agent-loop、subagent、workflow、plan-mode 等
动态注入工具；在清单中逐项注明包版本及注册位置。不要混入用户插件或 MCP 工具。
不同 preset/scope 的范围必须写清；需要全面跟版时应使用目标核心 composition 的工具并集。

清单契约（示例只演示格式，不代表完整宿主工具面）：

```json
{
  "schemaVersion": 1,
  "core": { "package": "@deepseek-ai/dsh", "version": "目标实际 Core 版本" },
  "composition": "所核验 preset、scope 与动态贡献范围",
  "complete": true,
  "tools": [
    {
      "name": "bash",
      "source": {
        "package": "实际贡献该工具的包",
        "version": "该包实际版本",
        "kind": "preset",
        "evidence": "相对包路径:行号或明确注册位置"
      }
    }
  ]
}
```

`kind` 只能为 `preset` 或 `dynamic`。重复名字、空清单、缺来源/版本/完整性声明均拒绝检查。
工具并集中的同名项应先核验冲突，再保留一项证据；不得靠去重掩盖同名覆盖。

输出 `missingFromBaseline`（基线漏收）和 `absentFromComposition`（该 composition 未提供的基线名）。
退出码：`0` 无漏收；`1` 有漏收；`2` 参数/读取/清单契约错误。
composition 没有的基线名只报告，不自动删除：某些名字仅存在于其它 scope、版本或 preset。

**证据边界**：`complete=true` 是取证者的声明，检查器只验证清单结构与差集，不能证明声明真实，
不能认证工具来源，也不能替代真实宿主组合测试。扫描器生成的静态候选仍需在实际宿主中核验。
CI 的 portable unit 自动测试检查器；有已核验清单的 composition 环境可显式运行上述命令。
未提供清单时不能把 B1 视为“已完成目标宿主跟版核验”，也不接入一个无证据却恒绿的 CI 步骤。
