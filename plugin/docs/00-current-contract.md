# 00 · 当前实现契约

> 更新日期：2026-12-11。依据 manifest `0.8.0` 的工作树源码：**只支持 DSH Core 0.2.2-rc.1+**，旧宿主投影路径（逐字冻结 wire、canonical 回执、缓存周期、可信周期记录、PTC 兼容开关、内置描述精简）已移除。
> 本文是现行行为入口，不是发布、安装或完整产品验收声明。
> v0.6（协议 v3）的历史设计记录见 [14-rc1-redesign](<14-rc1-redesign.md>)；[02 历史冻结协议](<02-protocol-and-data-model.md>)保留了早期设计和历次 delta，其中旧默认值、展示模式、冻结承诺不能直接当作当前行为。

## 1. 支持范围与初始集合

本插件不执行工具代理，也不建立第二个工具注册表。它通过宿主 agent 级 `restrict` 掩码控制披露，在执行链上增加准入门禁；宿主审批、沙箱、原生可见性和派发仍然有效。

- 原生模式首轮保留三个发现入口与初始工具；类别卡是 `tool_list {}` 的分页结果，不预加到首轮提示。宿主当前 scope 自注册工具及历史声明的例外见下文。
- **准入（admission）是按需披露与执行的共同事实源**：`tool_load` 后新工具下一步可用，会话记住选择。宿主撤权、下架、换版让旧准入失效，历史声明不构成执行权。own-scope 即使已披露，同响应的新 load 也不能追认执行。
- Native 与 PTC 共用工具贡献层的掩码。0.2.2 通过 `view()` 读取可见定义，0.2.3-alpha.3 与 0.4.0-alpha.1 从注册表读取；Native 将获准的贡献作为直接工具，TypeScript PTC 将其作为 `run_code` SDK 绑定。Alpha 3 的准入快照使用宿主的 `toolStep`，旧宿主仍使用 `toolSet`。
- 一个会话按 agent 建 runtime；runtime 在宿主 await 的 `agent/created` 内同步建立（含目录快照与初始掩码）。不承诺同会话多 agent 并发隔离，也不承诺无停顿热替换的原子派发绑定。
- admission 在 `storageDomain` 服务可用时持久化（best-effort）：服务缺席、打不开或读写失败退化为纯内存，不阻断会话。resume 按 `schemaDigest` 与当前目录逐名对齐，不符的 durable 行丢弃、不落 selected。

初始集合的来源分别是：

| 来源 | 默认与边界 |
|---|---|
| 三个发现入口 | 正常 preset 里始终保留，不由 `alwaysVisible` 删除；被同名覆盖时该名执行拒绝。停用场景见下方「生效边界」 |
| 手动名单 | `alwaysVisible` 缺省取手工维护的 `CORE_TOOL_NAMES`；显式数组是替换，不是追加；由 `initialToolsEnabled` 控制 |
| 当前 preset | `alwaysAllowPresetTools=true` 独立保留实际绑定修订自己登记、且原生 scope 仍可见的工具；不等于所有 preset 或整个应用目录 |
| 核心同名自证 | `respectAlwaysVisible=false` 且初始注入未关闭时，guard 可吸收当前 scope 实际提供的核心名单工具；手动空名单不是默认模式下的最终授权上限 |
| 框架保留项 | `frameworkRetained` 是可信组合配置，不是模型可自行填写的名单 |

设置页的全局登记目录只是编辑辅助，不是会话的可调用集合。partial 目录未列出的项是 `unknown`，不能据此宣称未注册。

**生效边界（`disabledPresets`）。** 缺省 `["minimal"]`，显式 `[]` 表示不停止任何 preset。依据 `agentPresets.composedPreset(agent.ctx)` 的真实绑定 id 精确匹配；读不到时不猜，按正常流程处理。命中时 `restrict({deny: ENTRY_TOOL_NAMES})` 隐藏本插件的三个入口，不遮其它工具或增加准入拒绝。入口是应用级注册，不按 preset 注销。适配器监听 `loader/volatile-update`，在下一个模型步骤的工具集定型前重算；只在 `agent/pre-step` 更新会晚于工具解析和系统提示组装。

## 2. 掩码与披露

- 掩码 allow-list = 三个入口 + `frameworkRetained` + alwaysVisible（手动/preset/自证合并）+ admitted 名，再经 `restrictableNames` 过滤。更换掩码先安装新限制再解除旧限制。
- 停用场景改用 `deny`，只移除三个入口，不枚举 allow，因此之后注册的全局工具不会被误遮；入口不在可遮面时不装掩码。
- **`loader/volatile-update` 是保存后的同步点**：常驻名单、已停用 preset、重复 load 策略、语言、分类和按次预算可在已有会话采用。`gateOwnScopeTools` 与两个 TTL 虽可保存，不会改变已创建的运行时；`frameworkRetained` 是非 volatile 的只读部署配置。
- `restrictableNames` 只含 global 与父 scope 注册；**agent 当前 scope 自己注册的工具遮不住**，可能直接披露。`gateOwnScopeTools=true`（默认）时，目录内自注册工具仍须准入；关闭后自注册且不可遮的工具不要求准入，即使在目录内。两种情况都不改变父级和全局工具的规则。
- 本插件掩码切换引起的 `tools/change` 按注册表指纹跳过，不触发全量重算；第三方注册在同一 microtask 内对齐。
- 目录从忽略本插件掩码的可见面构建：被遮的工具必须能被 `tool_list`/`tool_search` 发现，preset 名单也不被自己的掩码吃掉。

## 3. 三个模型入口（协议 v4）

模型入口只处理发现和准入，拒绝未知字段以及模型指定的会话身份、路径、代码或自由技能名。`tool_load` 不执行目标工具，也不批准副作用。

### 3.1 `tool_list`

| 请求 | 行为 |
|---|---|
| `{}` | 默认返回类别导航 |
| `{"category":"files"}` | 省略 view 时按 `available` 列名称 |
| `{"view":"available","category":"all"}` | 当前可发现名称分页；同名去重，不返回 schema、描述或 ref |
| `{"view":"loaded","category":"all"}` | 当前 admitted/selected 名称分页（即下轮会披露的工具） |
| `{"view":"categories"}` | 类别卡分页；不接受 `category` |
| `{"view":"state"}` | 当前选择、失效诊断与预算；不接受 `category`、`cursor` 或 `limit` |

`available` 和 `loaded` 必须给类别，可用 `all`；`categories`、`available`、`loaded` 支持 opaque 游标与正整数 `limit`。默认页长 20。游标绑定会话、view、类别、资格代次、顺序摘要和有效期，失效后从首页重查。资格代次改变时立即回收旧游标，不等待 TTL；内容相同的刷新或校验失败不清掉仍有效的游标。

### 3.2 `tool_search`

必填 `category`、非空 `query`，可选正整数 `limit`，默认 5。可限定一个受控类别，也可用 `category:"all"` 搜索当前 scope 的全部可发现类别；不确定类别时无需先列类别。`all` 是已有行为，不扩大 scope 资格。

`query` 按首尾空白归一后判非空：纯空白与空串同义，直接拒绝，不以"成功但零候选"回应——那是"没有匹配工具"的信号，会把模型推向换类别而不是重写查询。

返回候选卡，包括名称、短摘要、ref、revision、loaded 和受控匹配原因；不返回工具 schema、不加载、不为凑满数量补项。`loaded=true` 表示已 admitted，不必重复 load；但只有当前工具表实际出现其 schema 才可调用，否则等下一轮。词法证据不保证任务语义相关，通用动词仍可能误召回，不能把候选当成能力保证。

**类别词只辅助排序，不能独立制造命中。** 至少需要名称、受控同义词、工具摘要或技能字段的证据。纯类别词可能得到空候选与改写/浏览指引；这是一项精确率与召回率取舍，不是检索质量达标声明。

### 3.3 `tool_load`

两条互斥路径：

| 请求 | 行为 |
|---|---|
| `{"names":[...]}` | 按当前 scope 可见目录精确选名；不可解析的名字按 `TOOL_UNAVAILABLE` 拒绝，不静默忽略 |
| `{"candidates":[{"ref":"c_…","revision":"…"}]}` | 按 `tool_search` 返回的候选卡选 ref；省略 `revision` 时仍使用该 ref 绑定的版本 |

混用两条路径按 `INVALID_ARGS` 拒绝。候选 `ref` 绑定会话与目录资格代次；资格变化、过期或会话不符会返回 `CANDIDATE_UNAVAILABLE`。仍有效的 ref 所断言的版本与当前条目不一致则返回 `STALE_CANDIDATE`，不做降级猜测。

`tool_load` 在同一同步事务里提交选择与准入，该名从**下一请求**起披露；迟到的成功回执不再次授权，也不能恢复宿主已经撤回的工具。排队前固定本次语言和限额，锁内仍使用最新资格和已选数量。重复 load 同版本的工具不重复交付技能。常驻名单中的名字在 `tolerantLoadProtected=true`（默认）时按成功处理，关闭时拒绝。

### 从 v3 迁移

删除对 `tool_unload` 的注册、调用和能力探测，不需要替换操作。`tool_load({action:"unload"})` 返回 `INVALID_ARGS`，已有准入不变。独立领域消费者用默认协议版本或显式传 `4`；不再导出 `validateUnloadRequest`、`removeSelection`，引擎不再提供 `handleUnload`。这不改变宿主撤权和存储格式：可恢复的旧准入仍须通过当前目录检查。旧名称不是保留名；第三方若注册同名工具，它不继承任何入口特权。

## 4. 执行门禁

每次工具派发前做同步检查，只增拒绝：

| 情况 | 判定 |
|---|---|
| 三个入口名被其它定义覆盖 | 拒绝（fail-closed） |
| `frameworkRetained` / alwaysVisible 名单 | 放行（宿主链负责） |
| `respectAlwaysVisible=true` 之外的宿主原生可见 | 核心名单自证吸收后放行 |
| 受控工具未 admitted | 父级或全局工具拒绝；agent 自注册且不可遮时仅在开关开启、名字在目录内时拒绝 |
| 已准入但绑定不再匹配 | 拒绝 definition-changed，须重新 load；即使已准备好调用、名称和参数未变，也不信任被替换的实例 |
| 目录外且不可遮的自注册名字 | 目录存在时交给宿主；若运行时异常、无法判断目录，则拦截而不是推定安全 |
| 停用场景（绑定 preset 在 `disabledPresets` 里） | 三个入口一律拒绝；其余名字不做任何准入判定 |

三个入口只读写发现会话，不针对某台机器。兼容旧版 `environment` / `setEnvironments` 与 Core `0.3.0-alpha.1` 的 `host` / `setHosts`：入口声明 `independent`，在 `switch` 模式切换目标机器不改变发现能力，也不会让本地专用业务工具变成远程可执行。原生普通工具由宿主包装时，只认当前 scope 的登记与当前步骤实际声明的对象；不能凭同名、相同参数或自报 `origin` 取得旧准入。披露不是执行许可：宿主的权限、审批与沙箱仍然有效。`never` 自动拒绝需要审批的操作，不会单独禁用发现入口。

## 5. 失效与恢复

- 注册表变化触发目录重算（`eligibilityGeneration` 递增）：目录里消失的 admitted 名被 invalidate，`tool_list view:"state"` 可看到失效诊断；掩码同步收紧。
- 同名定义实例被替换或 schemaDigest 变化 → selected 失效并撤销 admission，须重新 `tool_load` 接纳新版本。
- durable admission 行按 `{name, toolId, schemaDigest}` 与当前目录对齐：名字消失、归属改变或 schema 不符都丢弃旧行，不锁死同名新定义的重新加载。冷启动不凭空追踪停机期间发生又恢复、且这三个持久字段都未改变的实例替换。
- `in-history` 模型路由可能继续发送已撤工具的历史 schema，但撤权/换版后执行拒绝。
- 存储为 `progressive_tools_admissions` 域中按 sessionId 的完整快照；撤空使用 rc.1 `table.delete()`，同进程 resume 按会话重新读取，不扫描全部历史。open 和快照写失败各有一次有界重试。
- 排队写入等待 open，与晚 seed 合并本地修改和撤销墓碑。停用插件时，先拒绝新操作与新增准入，待飞行中的入口返回，再冻结 tracker、排空已有写入并关闭存储。销毁期间迟到的加载成功回执不能恢复准入。持续存储错误只保留本进程内存事实，不能承诺跨重启撤权已落盘。

## 6. 配置兼容

- DSH 设置只列当前适配器能执行的预算。旧首轮估值 `initialSchemaTargetTokens`、`maxInitialBytes` 兼容读取；`maxSkillBytesPerLoad` 对提供技能卡的独立领域调用仍有效。未知预算键仍拒绝。`maxInitialCategories` 限制 `tool_list` 分类页，`maxActiveTools` 限制按需选择项，两者不是首轮请求预算。
- 超限不产生部分选择。`BUDGET_EXCEEDED` 的 `recovery` 为 `reduce_request_or_review_limits`；过大的批次可拆小，活跃数已满时可开独立会话或调整配置。压缩不清空会话准入。两个 TTL 在建立运行时时固定，修改不会缩短既有会话中引用与游标的寿命。
- 仍有效：`alwaysVisible`、`initialToolsEnabled`、`alwaysAllowPresetTools`、`respectAlwaysVisible`、`tolerantLoadProtected`、`gateOwnScopeTools`、`disabledPresets`、`frameworkRetained`、`budgets`、`locale`、`categoryConfig`。除 `frameworkRetained` 外全部是 volatile（运行中热改，见 §2）；`validateConfig` 必须解包它们的 `{get()}` 引用——宿主在 apply 前已按 schema 解析过配置。`alwaysVisible`、`initialToolsEnabled`、`alwaysAllowPresetTools`、`disabledPresets` 在后续请求 reconcile 时同步到 engine/mask/guard；已有按需 admission 不因常驻配置变更而隐式撤销。`gateOwnScopeTools` 在 runtime 建立时采用。
- 已移除（不再出现在 Config schema、validateConfig 返回值或设置页）：`ptcCompatibility`、`compactBuiltinToolDescriptions`、`compactBuiltinToolOverrides`、`requireTrustedEpoch`、`requireTrustedEpochForSubagents`、`allowMissingSessionQuery`。旧 profile 里的同名键由宿主 schemastery 的非严格合并原样带过，不报错也不生效，无需迁移。
