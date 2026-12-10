// plugin/client/client.js
// 插件主页（设置 → 工具发现，顶层 `settings.section` 区）：官方 ModuleLoader 惰性 CJS
// factory，**无 JSX、无构建**。卡片式分区布局：页头（说明折叠）+ 状态横幅 + 分区卡片
// （三入口 / 可选功能开关 / 分组折叠的工具清单 / 高级配置），全部走 `--dsw-alias-*`
// 设计令牌，深浅色自动适配。
//
// 取舍说明（此前这里有一条未经验证的推断，已删）：
//   共享 settings 包只提供 configForms / settingsSchema / describe 镜像这些**服务**，
//   本包**不含** schema→控件渲染器。本面板之所以自己渲染，是因为需求是
//   "列出当前真实存在的工具 + 复选框"；这**不**构成对宿主原生字段渲染"不可行"的判断。
//
// 浏览器只从宿主模块表取 React。设置逻辑与界面共用这一个随包发布的 factory；
// 测试通过 ModuleLoader 注册拿到同一个实现，不需要构建或维护一份测试专用模型。
//
// 数据流（单向）：
//   装配点（唯一接触 ctx 的闭包）→ configForms.describe() 镜像 + configForms.get(entryId)
//     → **身份稳定**的派生 snapshot → <SettingsPanel {...派生 props} />
// 叶子组件只收 props，不读 ctx。
window.__ModuleLoader__.load({
  id: 'dsh-tool-discovery',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });
    const React = require('react');
    const { createElement: h, useState, useRef, useEffect, useSyncExternalStore, useCallback, useMemo } = React;

    // 固定名单和帮助卡片来自同一张表。
    const ENTRY_CARDS = [
      ['tool_list', 'entryListAnswer', 'entryListResult', false],
      ['tool_search', 'entrySearchAnswer', 'entrySearchResult', false],
      ['tool_load', 'entryLoadAnswer', 'entryLoadResult', true],
    ];
    const FIXED_ENTRIES = Object.freeze(ENTRY_CARDS.map(([name]) => name));

    function filterRows (rows, query) {
      if (!Array.isArray(rows)) return [];
      const needle = typeof query === 'string' ? query.trim().toLowerCase() : '';
      if (needle === '') return rows;
      return rows.filter((row) => typeof row?.name === 'string' && row.name.toLowerCase().includes(needle));
    }

    function toggleName (selected, name) {
      const list = Array.isArray(selected) ? selected : [];
      // 与批量操作相同：取消勾选移除该名称的所有重复项。
      return setMembership(list, [name], !list.includes(name));
    }

    function isDefaultSelection (selected, defaults) {
      const a = new Set(Array.isArray(selected) ? selected : []);
      const b = new Set(Array.isArray(defaults) ? defaults : []);
      if (a.size !== b.size) return false;
      for (const name of a) if (!b.has(name)) return false;
      return true;
    }

    function restoreDefaults (selected, defaults) {
      const names = Array.isArray(defaults) ? [...defaults] : [];
      return { names, changed: !isDefaultSelection(selected, names) };
    }

    // 移出时删掉该名字的每一次出现：schema 不拒绝重复，只删第一处会让
    // isDefaultSelection 的集合比较认为没变化并跳过写入。
    function setMembership (selected, names, add) {
      const list = Array.isArray(selected) ? [...selected] : [];
      const drop = new Set();
      for (const name of Array.isArray(names) ? names : []) {
        if (typeof name !== 'string' || name.length === 0) continue;
        if (add) {
          if (!list.includes(name)) list.push(name);
        } else {
          drop.add(name);
        }
      }
      return drop.size === 0 ? list : list.filter((name) => !drop.has(name));
    }

    // 分组依据（注册表不携带来源信息，见 plugin/domain/core-tools.mjs 头注释）：
    //   mcp = 宿主强制命名契约 `mcp__<server>__<tool>`（dsh-mcp-client publicToolName）；
    //   core = 调用方给的 coreNames（设置页即 meta.default = CORE_TOOL_NAMES）；其余 = 插件/第三方。
    function groupRows (rows, coreNames) {
      const core = new Set(Array.isArray(coreNames) ? coreNames : []);
      const buckets = { core: [], mcp: [], plugin: [] };
      for (const row of Array.isArray(rows) ? rows : []) {
        const key = typeof row?.name === 'string' && row.name.startsWith('mcp__') ? 'mcp'
          : core.has(row?.name) ? 'core' : 'plugin';
        buckets[key].push(row);
      }
      return ['core', 'mcp', 'plugin']
        .filter((key) => buckets[key].length > 0)
        .map((key) => ({ key, rows: buckets[key], selectedCount: buckets[key].filter((r) => r.selected).length }));
    }

    /**
     * 面板需要的元数据，形状由**接缝一次归一**，组件不必知道宿主 meta 的键名。
     * 服务端把活目录写在 `meta.initialToolChoices`（见 config.mjs 的
     * publishToolChoices），DSH 默认名单在 `meta.default`。
     * @param {any} node alwaysVisible 节点
     */
    function readMeta (node) {
      return {
        choices: Array.isArray(node?.meta?.initialToolChoices) ? node.meta.initialToolChoices : [],
        default: Array.isArray(node?.meta?.default) ? [...node.meta.default] : [],
        catalogComplete: node?.meta?.toolDirectory?.scope === 'application' && node.meta.toolDirectory.complete === true,
        constraints: node?.meta?.settingConstraints,
        // frameworkRetained 是**非** volatile 字段（改了要重载插件），宿主不会把它放进
        // 实时表单的 value；它由服务端搭 alwaysVisible 节点的 meta 通道下发，只读展示。
        frameworkRetained: Array.isArray(node?.meta?.frameworkRetained) ? node.meta.frameworkRetained : [],
      };
    }

    /** @param {{choices?: readonly any[], default?: readonly string[]}} meta readMeta 的产物 */
    function buildRows (meta, selected) {
      const fixed = FIXED_ENTRIES;
      const available = new Set();
      for (const choice of meta?.choices ?? []) {
        if (typeof choice?.name === 'string' && !fixed.includes(choice.name)) available.add(choice.name);
      }
      const chosen = new Set();
      for (const name of selected ?? []) {
        if (typeof name === 'string' && name.length > 0) chosen.add(name);
      }
      const rows = [];
      for (const name of chosen) {
        if (fixed.includes(name)) continue;
        rows.push({ name, selected: true, available: available.has(name),
          status: available.has(name) ? 'registered' : meta?.catalogComplete === true ? 'unregistered' : 'unknown' });
      }
      // 目录里**尚未选中**的也必须成行 —— 否则用户无法添加任何第三方工具。
      for (const name of available) {
        if (chosen.has(name)) continue;
        rows.push({ name, selected: false, available: true, status: 'registered' });
      }
      rows.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      return {
        fixed,
        rows,
        selectedCount: rows.filter((r) => r.selected).length,
        missingCount: rows.filter((r) => r.status === 'unregistered').length,
        unknownCount: rows.filter((r) => r.status === 'unknown').length,
      };
    }
    // ------------------------------------------------------------------------

    // 独立命名空间：不要占用 settings.plugins，那会与别的插件的字符串撞车。
    const NS = 'toolDiscovery.settings';
    // 主页挂顶层设置区。`settings.section` 是 list slot：必须给 id（SlotCore 会拒收
    // 无 id 的条目），label 由 settings-general 的 useSections 经 resolveSlotLabel 解析
    // 后按 order 排序渲染；组件收到 renderSlot 传入的 { close } 与 inject() 合并 props。
    const SLOT = 'settings.section';
    const SECTION_ID = 'tool-discovery';
    // configForms 命名空间 = cordis.patch.yml 的 `- id: tool-search`，与槽位 id 无关。
    const PLUGIN_TAB_ID = 'tool-search';

    const en = {
      nav: 'Tool discovery',
      hero: 'When discovery is on, a new session’s first native request includes three discovery entries and the resident tools: configured initial tools, retained framework tools and, by default, eligible core and current-preset tools. The host may also expose tools registered directly by the agent. To browse categories, call tool_list; category cards are not sent up front.',
      about: 'Design invariants & permissions',
      entriesGroup: 'Three discovery entries',
      entryListAnswer: 'Which categories or tools are available?',
      entryListResult: 'Browse category cards or tool names by page, or inspect this session’s selections and limits',
      entrySearchAnswer: 'Which tool suits this task?',
      entrySearchResult: 'Returns top-K candidate cards (short purpose + ref/revision)',
      entryLoadAnswer: 'I want these tools.',
      entryLoadResult: 'Admits the tools; their real schemas appear in the next request',
      activeNo: 'Does not change the active set',
      activeYes: 'Changes the active set',
      invariants: 'A successful tool_load admits a tool for this session. Use it from the next request, not in the response that loaded it. Host revocation or replacement invalidates the old admission. Seeing a tool is not permission to execute it; the host’s permissions, approvals and sandbox still apply.',
      statFixed: 'fixed entries',
      statCatalog: 'catalog tools',
      statSelected: 'initial list',
      statMissing: 'unregistered',
      statUnknown: 'unconfirmed',
      statNoMeta: 'catalog metadata unavailable',
      features: 'Optional features',
      initialTools: 'Inject initial tools',
      initialToolsHelp: 'Enabled by default. When disabled, configured initial tools are not injected automatically; tool_load can still load them. Reconciles on the next request.',
      presetTools: 'Always allow tools specified by the preset',
      presetToolsHelp: 'On by default. Includes only the current bound preset’s registered tools, even when manual injection is off. Does not grant tools from other presets or bypass native permissions. Reconciles on the next request.',
      gateOwnScope: 'Gate agent’s own registrations',
      gateOwnScopeHelp: 'On by default. The host cannot hide the agent’s own registrations. When on, non-resident tools in this catalog must still be loaded before use. When off, those own-scope tools follow the host’s permissions without this admission check. Existing runtimes keep their previous setting.',
      title: 'Manual initial tool list',
      intro: 'This directory lists registered tools across the app, not the tools loaded in this session. With initial injection on, checked tools are advertised if the session can see them. Unchecking does not override independent core or preset retention, or grant or revoke host permissions.',
      groupNote: 'Grouping: built-in = DSH default list, MCP = mcp__ prefix, everything else is plugin/third-party (the registry does not record the owning plugin).',
      groupCore: 'Built-in tools',
      groupMcp: 'MCP tools',
      groupPlugin: 'Plugin & third-party tools',
      search: 'Filter tools',
      searchLabel: 'Filter tools by name',
      selectVisible: 'Select filtered',
      clearVisible: 'Clear filtered',
      restore: 'Restore DSH default',
      empty: 'No tool matches the filter.',
      missing: 'not registered in the application catalog — uncheck to remove',
      unknown: 'global registration status not confirmed',
      fixed: 'Always present',
      fixedNote: 'The three discovery entries cannot be changed by this list. They are hidden in presets listed under disabledPresets.',
      pending: 'Changes to the initial list apply on the next request. Unchecking a tool does not revoke a separate on-demand admission.',
      saved: 'Saved.',
      failed: 'Not saved — the host rejected the write. Retry.',
      tolerantLoad: 'Allow idempotent loading of initial tools',
      tolerantLoadHelp: 'On by default. Off rejects repeated loads of baseline tools. Applied to running sessions without a reload.',
      exactList: 'Use an exact initial tool list (including DSH core tools)',
      exactListHelp: 'Off by default: when initial injection is enabled, registered core tools are also included. Turn on to require tool_load for unlisted core tools. Applied to running sessions without a reload.',
      disabledPresets: 'Presets where discovery stays off (JSON)',
      disabledPresetsHelp: 'For these preset ids, the three discovery entries are hidden. Other tools keep the host’s normal visibility and permissions. The default is ["minimal"]; [] enables discovery everywhere. Changes apply on the next request.',
      advanced: 'Advanced configuration',
      advancedHelp: 'Most edits apply to running sessions. Start a new runtime to use changed expiry times. Trusted framework entries come from deployment configuration and are read-only here.',
      locale: 'Model-facing language', auto: 'Follow interface', en: 'English', zh: 'Chinese',
      budgets: 'Budget overrides (JSON)',
      budgetsHelp: 'Use positive integers; null clears editable overrides or disables an individual optional limit. maxInitialCategories caps categories per tool_list page, not the first request. maxActiveTools and maxActiveSchemaBytes cap on-demand selections, not resident tools or first-request size. A full active limit blocks new selections; it does not evict existing ones.',
      categoryConfig: 'Category navigation copy (JSON)',
      categoryConfigHelp: 'Use an object keyed by category, with title and capabilitySummary. An empty object uses localized defaults. Applied to running sessions without a reload. Categories do not grant permissions.',
      framework: 'Trusted framework entries (read-only, from the deployment config)',
      apply: 'Save',
      invalidValue: 'Invalid configuration: check known keys, positive integer limits, or category title/capabilitySummary fields.',
      loading: 'Configuration is loading or unavailable.', readOnly: 'This configuration is read-only.', saving: 'Saving…',
      fxReload: 'deployment setting', fxSession: 'new runtime', fxTurn: 'live',
      fxReloadTitle: 'Read-only here. A change to the deployment configuration reloads the plugin.',
      fxSessionTitle: 'Only newly created session runtimes use the saved value.',
      fxTurnTitle: 'Running sessions use the saved value on the next applicable request or call.',
      matchCount: (n) => `${n} match${n === 1 ? '' : 'es'}`,
      jsonInvalidNow: 'Check the JSON, editable keys and values before saving.',
      alreadyDefault: 'Already the DSH default list.',
      clearSearch: 'Clear filter',
    };
    const zh = {
      nav: '工具发现',
      hero: '启用发现时，新会话的首个原生请求包含三个发现入口和常驻工具：配置的初始名单、框架保留项，默认还包括当前可用的核心工具和当前预设保留的工具。宿主也可能直接披露智能体自己注册的工具。类别卡不会预先发送；用 tool_list 按页查看。',
      about: '设计约束与权限说明',
      entriesGroup: '三个发现入口',
      entryListAnswer: '有哪些类别或工具可用？',
      entryListResult: '按页查看类别卡或工具名，也可查看本会话的选择与限额',
      entrySearchAnswer: '哪个工具适合当前任务？',
      entrySearchResult: '返回 Top-K 候选卡（短用途 + ref/revision）',
      entryLoadAnswer: '我要用哪些工具？',
      entryLoadResult: '准入这些工具；下一轮起披露真实 schema',
      activeNo: '不改变激活集合',
      activeYes: '改变激活集合',
      invariants: 'tool_load 成功后，本会话可从下一请求起使用该工具，不能在发出加载的同一响应内调用。宿主撤权或更换工具定义后，旧准入失效。看见工具不等于获准执行；宿主的权限、审批与沙箱仍然有效。',
      statFixed: '常驻入口',
      statCatalog: '目录工具',
      statSelected: '初始名单',
      statMissing: '未登记',
      statUnknown: '未确认',
      statNoMeta: '目录元数据不可用',
      features: '可选功能',
      initialTools: '自动注入初始工具',
      initialToolsHelp: '默认开启。关闭后不自动注入下方配置的工具，仍可通过 tool_load 加载。在下一请求对齐。',
      presetTools: '永远放行 preset 规定的工具',
      presetToolsHelp: '默认开启。保留当前会话实际绑定 preset 登记的工具，即使关闭手动初始注入；不会放行其它 preset 的工具或绕过原生权限。在下一请求对齐。',
      gateOwnScope: '对 agent 自身注册的工具同样要求准入',
      gateOwnScopeHelp: '默认开启。宿主无法隐藏智能体自己注册的工具；开启时，其中被目录收录的非常驻工具仍须先加载。关闭后，这些自身注册的工具不再经过本插件的准入检查，宿主权限仍然有效。已有运行时保留原设置。',
      title: '手动初始工具名单',
      intro: '这里列出整个应用已登记的工具，不是本会话的加载状态。开启初始注入后，勾选且对本会话可见的工具会直接披露。取消勾选不覆盖核心工具或预设的独立保留规则，也不改变宿主权限。',
      groupNote: '分组依据：内置 = DSH 默认名单，MCP = mcp__ 前缀命名，其余归为插件与第三方（注册表不记录工具归属的具体插件）。',
      groupCore: '内置工具',
      groupMcp: 'MCP 工具',
      groupPlugin: '插件与第三方工具',
      search: '筛选工具',
      searchLabel: '按名称筛选工具',
      selectVisible: '全选筛选结果',
      clearVisible: '清空筛选结果',
      restore: '恢复 DSH 默认',
      empty: '没有匹配的工具。',
      missing: '未在应用全局目录登记（取消勾选可移除）',
      unknown: '全局登记状态尚未确认',
      fixed: '始终存在',
      fixedNote: '这三个发现入口不能通过初始名单修改；在 disabledPresets 指定的预设中隐藏。',
      pending: '初始名单从下一请求起生效。取消勾选不撤销工具另行取得的按需准入。',
      saved: '已保存。',
      failed: '未保存——宿主拒绝了这次写入，可重试。',
      tolerantLoad: '容忍重复加载初始工具',
      tolerantLoadHelp: '默认开启，重复加载常驻工具保持幂等；关闭后拒绝此类重复加载。对运行中的会话立即生效，不需要重载。',
      exactList: '使用精确初始名单（含 DSH 核心工具）',
      exactListHelp: '默认关闭：初始注入开启时还会加入已登记的核心工具。开启后，名单外的核心工具也需 tool_load。对运行中的会话立即生效，不需要重载。',
      disabledPresets: '不生效的预设名单（JSON）',
      disabledPresetsHelp: '在这些预设中隐藏三个发现入口；其它工具保留宿主原有的可见性与权限。默认是 ["minimal"]；填 [] 表示在所有预设中启用发现。下一请求起生效。',
      advanced: '高级配置',
      advancedHelp: '大多数修改可在运行中的会话采用；有效期的修改由新运行时采用。框架保留项来自部署配置，在此处只读。',
      locale: '模型可见文案语言', auto: '跟随界面', en: '英语', zh: '中文',
      budgets: '预算覆盖（JSON）',
      budgetsHelp: '数值须为正整数。填 null 清除可编辑覆盖，单个可选上限也可用 null 关闭。maxInitialCategories 限制 tool_list 每页的类别数，不限制首轮请求。maxActiveTools 和 maxActiveSchemaBytes 只限制按需选择，不计常驻工具，也不是首轮大小上限。额度已满会拒绝新增，不会挤掉已有选择。',
      categoryConfig: '类别导航文案（JSON）',
      categoryConfigHelp: '以类别为键，填写 title 与 capabilitySummary；空对象使用本地化默认值。对运行中的会话立即生效。类别不授予权限。',
      framework: '可信框架保留项（只读，来自部署配置）',
      apply: '保存',
      invalidValue: '配置无效：请检查支持的键、正整数上限、或类别的 title/capabilitySummary 字段。',
      loading: '配置正在加载或暂不可用。', readOnly: '当前配置为只读。', saving: '正在保存…',
      fxReload: '部署配置', fxSession: '新运行时', fxTurn: '动态生效',
      fxReloadTitle: '此项在这里只读；修改部署配置中的此字段会重载插件。',
      fxSessionTitle: '只有新建的会话运行时采用保存后的值。',
      fxTurnTitle: '运行中的会话在下一次相关请求或调用时采用保存后的值。',
      matchCount: (n) => `匹配 ${n} 项`,
      jsonInvalidNow: '暂不能保存：请检查 JSON 格式、可编辑的键及取值。',
      alreadyDefault: '已是 DSH 默认名单。',
      clearSearch: '清除筛选',
    };

    /** 从 describe 镜像里取出本插件这一行。 */
    function ownView (mirrorSnapshot) {
      const view = mirrorSnapshot?.view;
      if (view === undefined) return undefined;
      return view.namespaces.find((row) => row.ns === PLUGIN_TAB_ID);
    }

    /**
     * 重投影宿主发来的 schema 信封，取出 `alwaysVisible` 节点。
     * describe() 原样发出 `schema.toJSON()` 的整棵树（dsh-settings lib/index.js
     * :421-435、:444），活目录（meta.initialToolChoices）与 DSH 默认名单
     * （meta.default）都在这棵树上 —— 不必另开 RPC、广播或只读配置字段。
     */
    function rehydratedDict (view, schemaService) {
      if (view === undefined || typeof schemaService?.rehydrate !== 'function') return undefined;
      try {
        return schemaService.rehydrate(view.schema)?.dict;
      } catch {
        return undefined;
      }
    }

    function alwaysVisibleNode (view, schemaService) {
      return rehydratedDict(view, schemaService)?.alwaysVisible;
    }

    /**
     * 字段在 schema 上的**真默认值**。用户没写过该字段时面板必须显示默认值，
     * 而不是空表——否则 disabledPresets 这样的字段会被看成"没有停用任何 preset"，
     * 一次保存就把默认行为改掉。schemastery 的 toJSON 把 `.default()` 放在 `meta.default`。
     */
    function schemaDefaultOf (dict, name) {
      const value = dict?.[name]?.meta?.default;
      return Array.isArray(value) ? [...value] : [];
    }

    /** mutate 抛错时的记录：呈现给用户，绝不吞成未处理拒绝。 */
    function logSaveFailure (reason) {
      try {
        console.error('[dsh-tool-discovery] initial tools write failed:', reason);
      } catch { /* 记录失败不影响 UI 呈现 */ }
    }

    // 可保存不等于已有 runtime 会重读：own-scope 策略和两个过期时间在创建时捕获。
    const FEATURE_EFFECT = {
      initialToolsEnabled: 'turn',
      alwaysAllowPresetTools: 'turn',
      gateOwnScopeTools: 'session',
      tolerantLoadProtected: 'turn',
      respectAlwaysVisible: 'turn',
    };
    const RUNTIME_BUDGET_KEYS = ['listCursorTtlMs', 'candidateTtlMs'];

    function hiddenBudgetKey (constraints, name) {
      return constraints?.deprecatedBudgetKeys?.includes(name) || constraints?.domainOnlyBudgetKeys?.includes(name);
    }

    function budgetKeyGroups (constraints) {
      const keys = (constraints?.budgetKeys ?? []).filter(key => !hiddenBudgetKey(constraints, key));
      return [
        ['turn', keys.filter(key => !RUNTIME_BUDGET_KEYS.includes(key))],
        ['session', keys.filter(key => RUNTIME_BUDGET_KEYS.includes(key))],
      ].filter(([, names]) => names.length > 0);
    }

    // 只隐藏宿主明确标记的键；真正的未知键不冒充兼容值，保留在编辑框供纠错并拒绝保存。
    function budgetEditorValue (saved, constraints) {
      if (saved == null || !Array.isArray(constraints?.budgetKeys)) return null;
      if (typeof saved !== 'object' || Array.isArray(saved)) return saved;
      return Object.fromEntries(Object.entries(saved).filter(([key]) => !hiddenBudgetKey(constraints, key)));
    }

    function featureChoices(value) {
      return [
        ['initialToolsEnabled', 'initialTools', 'initialToolsHelp', value?.initialToolsEnabled !== false],
        ['alwaysAllowPresetTools', 'presetTools', 'presetToolsHelp', value?.alwaysAllowPresetTools !== false],
        ['gateOwnScopeTools', 'gateOwnScope', 'gateOwnScopeHelp', value?.gateOwnScopeTools !== false],
        ['tolerantLoadProtected', 'tolerantLoad', 'tolerantLoadHelp', value?.tolerantLoadProtected !== false],
        ['respectAlwaysVisible', 'exactList', 'exactListHelp', value?.respectAlwaysVisible === true],
      ];
    }

    const BOOLEAN_SETTINGS = featureChoices({}).map(([key]) => key);
    function saveSetting(form, key, value, snapshot) {
      if (![...BOOLEAN_SETTINGS, 'alwaysVisible', 'locale', 'budgets', 'categoryConfig', 'disabledPresets'].includes(key)) return Promise.resolve(false);
      if (key === 'budgets') {
        const constraints = snapshot?.meta?.constraints;
        if (!Array.isArray(constraints?.budgetKeys) || !validAdvancedSetting(key, value, constraints)) return Promise.resolve(false);
        // 合并最新宿主快照的只读兼容值，不读旧草稿。null 仅清空可编辑覆盖。
        const retained = Object.entries(snapshot.value?.budgets ?? {}).filter(([name]) => hiddenBudgetKey(constraints, name));
        if (retained.length) value = { ...value, ...Object.fromEntries(retained) };
      }
      return form.mutate([{ op: 'set', path: [key], value }]);
    }

    function validAdvancedSetting(key, value, constraints) {
      if (key === 'locale') return typeof value === 'string' && ['auto', 'en', 'zh'].includes(value);
      // preset id 是宿主任意字符串：只校验形状（非空字符串数组），不去猜有哪些 preset。
      if (key === 'disabledPresets') {
        return Array.isArray(value) && value.every((presetId) => typeof presetId === 'string' && presetId.trim().length > 0);
      }
      if (key === 'budgets' && value === null) return true;
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
      if (key === 'budgets') {
        if (!Array.isArray(constraints?.budgetKeys)) return false;
        return Object.entries(value).every(([name, limit]) => constraints.budgetKeys.includes(name) && !hiddenBudgetKey(constraints, name)
          && ((limit === null && constraints.optionalLimitKeys?.includes(name))
            || (typeof limit === 'number' && Number.isInteger(limit) && limit > 0)));
      }
      if (key === 'categoryConfig') {
        if (!Array.isArray(constraints?.categoryKeys)) return false;
        return Object.entries(value).every(([name, card]) => constraints.categoryKeys.includes(name)
          && card !== null && typeof card === 'object' && !Array.isArray(card)
          && typeof card.title === 'string' && typeof card.capabilitySummary === 'string');
      }
      return false;
    }

    // 每次插件装配独有的内存草稿，不随 settings.section 卸载而丢失，也不写入持久配置。
    // 已保存字段变化时丢弃该字段的旧草稿；其它字段更新不影响正在编辑的内容。
    function createDraftStore () {
      const drafts = new Map();
      return {
        read (name, value) {
          const saved = JSON.stringify(value, null, 2);
          if (drafts.get(name)?.saved !== saved) drafts.set(name, { saved, text: saved });
          return drafts.get(name).text;
        },
        write (name, value, text) {
          drafts.set(name, { saved: JSON.stringify(value, null, 2), text });
        },
      };
    }

    // ---- 设计令牌（--dsw-alias-* 均带兜底值；跟随宿主深浅色主题） ------------------
    // 面板共用等宽字体栈：本机引用已装字体，不打包不分发（许可边界见仓库 AGENTS 规范）。
    const MONO = 'ui-monospace, "Cascadia Code", "Sarasa Term SC", monospace';
    const INK = 'var(--dsw-alias-label-primary, inherit)';
    const INK2 = 'var(--dsw-alias-label-secondary, inherit)';
    const INK3 = 'var(--dsw-alias-label-tertiary, inherit)';
    const FILL2 = 'var(--dsw-alias-fill-tsp-secondary, rgba(128,128,128,.15))';
    const STROKE = 'var(--dsw-alias-settings-card-stroke, rgba(128,128,128,.25))';
    const ACCENT = 'var(--dsw-alias-state-business-primary, #3b82f6)';
    const WARN = 'var(--dsw-alias-state-business-warning, #b7791f)';
    const DANGER = 'var(--dsw-alias-state-business-danger, #dc4c4c)';
    const OK = 'var(--dsw-alias-state-business-success, #2f9e6e)';

    // ---- 交互态样式（一次性 <style> 注入，apply 时挂、dispose 时摘） ------------------------
    // 内联样式表达不了 :hover / :focus-visible / @media (prefers-reduced-motion)，而裸
    // opacity/边框反馈又会让面板"点了没反应"。全局类名带 dtd- 前缀，规则只瞄准本面板
    // 容器（.dtd-panel）内部，不污染宿主其它设置页；深浅色继续走 --dsw-alias-* 令牌。
    const STYLE_ID = 'dsh-tool-discovery-panel-styles';
    const PANEL_CSS = `
.dtd-panel button:not(:disabled):hover, .dtd-panel input[type='search']:not(:disabled):hover,
.dtd-panel select:not(:disabled):hover, .dtd-panel summary:hover { filter: brightness(1.35); }
.dtd-panel button:focus-visible, .dtd-panel input:focus-visible, .dtd-panel select:focus-visible,
.dtd-panel summary:focus-visible, .dtd-panel textarea:focus-visible {
  outline: 2px solid var(--dsw-alias-state-business-primary, #3b82f6);
  outline-offset: 1px;
}
.dtd-panel .dtd-row-select { cursor: pointer; }
.dtd-panel .dtd-row-select:hover { background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #3b82f6) 10%, transparent); }
@media (prefers-reduced-motion: reduce) {
  .dtd-panel * { transition: none !important; }
}
.dtd-panel .dtd-fx-badge { transition: none; }
`;

    /**
     * 幂等注入面板交互态样式；返回清理函数（未注入时为 no-op）。只在有 document 的环境调用。
     *
     * 同一 document 下可能有**多个面板实例**同时存活，样式表必须共享：
     * 用 document 作用域的引用计数（WeakMap）决定谁拥有删除权 ——
     *   * 最后一个所有者清理时才移除**自己创建**的 <style>；
     *   * 清理幂等（重复调用只算一次释放）；
     *   * 外部已存在的同 ID 元素只借用、**永不删除**（不是本函数创建的）。
     */
    const STYLE_OWNERS = new WeakMap(); // document -> { el, count, owned }

    function ensurePanelStyles (doc) {
      if (doc == null || typeof doc.createElement !== 'function') return () => {};
      const existing = doc.getElementById?.(STYLE_ID) ?? null;
      let record = STYLE_OWNERS.get(doc);
      if (record !== undefined && record.el === existing) {
        record.count += 1;
      } else if (existing != null) {
        // 外部已有同 ID 样式：借用，但**不接管删除权**（owned=false ⇒ 永不 remove）。
        record = { el: existing, count: 1, owned: false };
        STYLE_OWNERS.set(doc, record);
      } else {
        const tag = doc.createElement('style');
        if (tag == null) return () => {};
        tag.id = STYLE_ID;
        tag.textContent = PANEL_CSS;
        doc.head?.appendChild?.(tag);
        record = { el: tag, count: 1, owned: true };
        STYLE_OWNERS.set(doc, record);
      }
      const owned = record;
      let released = false;
      return () => {
        if (released) return; // 幂等：重复清理只释放一次
        released = true;
        const current = STYLE_OWNERS.get(doc);
        if (current !== owned) return; // 记录已被别人接管（元素被换掉）→ 不动别人的样式
        current.count -= 1;
        if (current.count > 0) return; // 还有所有者在用
        STYLE_OWNERS.delete(doc);
        if (!current.owned) return; // 外部元素：不得误删
        try { current.el.remove(); } catch { /* 已随 DOM 卸载 */ }
      };
    }

    const S = {
      page: { maxWidth: '760px', display: 'flex', flexDirection: 'column', gap: '20px', color: INK },
      header: { display: 'flex', flexDirection: 'column', gap: '8px' },
      title: { margin: 0, fontSize: '18px', fontWeight: '600' },
      hero: { margin: 0, fontSize: '13px', lineHeight: '20px', color: INK3 },
      aboutSummary: { cursor: 'pointer', fontSize: '12px', color: INK3 },
      banners: { display: 'flex', flexDirection: 'column', gap: '8px' },
      banner: (color) => ({ margin: 0, padding: '10px 14px', fontSize: '12.5px', lineHeight: '18px', borderRadius: '10px',
        border: `1px solid color-mix(in srgb, ${color} 45%, transparent)`,
        background: `color-mix(in srgb, ${color} 10%, transparent)`, color: INK }),
      card: { border: `.5px solid ${STROKE}`, borderRadius: 'var(--dsw-radius-xl, 14px)', background: 'var(--dsw-alias-settings-card-fill, transparent)', padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: '12px' },
      cardTitle: { margin: 0, fontSize: '14px', fontWeight: '600' },
      cardDesc: { margin: 0, fontSize: '12px', lineHeight: '18px', color: INK3 },
      chips: { display: 'flex', flexWrap: 'wrap', gap: '6px' },
      chip: { height: '22px', lineHeight: '22px', padding: '0 10px', fontSize: '12px', borderRadius: '999px', background: FILL2, color: INK2, whiteSpace: 'nowrap' },
      cards: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '12px' },
      entryCard: { border: `.5px solid ${STROKE}`, borderRadius: 'var(--dsw-radius-l, 10px)', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: '6px' },
      entryName: { fontSize: '13px', fontWeight: '600', fontFamily: MONO },
      entryText: { margin: 0, fontSize: '12px', lineHeight: '18px', color: INK2 },
      entryMeta: { margin: 0, fontSize: '11px', lineHeight: '16px', color: INK3 },
      badge: (on) => ({ alignSelf: 'flex-start', fontSize: '11px', lineHeight: '16px', padding: '1px 8px', borderRadius: '999px', background: 'var(--dsw-alias-fill-tsp-secondary, rgba(128,128,128,.15))', color: on ? 'var(--dsw-alias-state-business-primary, inherit)' : 'var(--dsw-alias-label-tertiary, inherit)' }),
      featRow: (hairline) => ({ display: 'flex', alignItems: 'flex-start', gap: '12px', padding: '10px 0', borderTop: hairline ? `.5px solid ${STROKE}` : 'none' }),
      featText: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '3px' },
      featHead: { display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' },
      featLabel: { fontSize: '13px', fontWeight: '500', cursor: 'pointer' },
      featHelp: { margin: 0, fontSize: '12px', lineHeight: '17px', color: INK3 },
      fxBadge: { flex: 'none', fontSize: '10.5px', lineHeight: '15px', padding: '0 7px', borderRadius: '999px',
        border: `.5px solid ${STROKE}`, color: INK3, background: 'transparent', whiteSpace: 'nowrap', fontWeight: '400' },
      switchTrack: (checked, disabled) => ({ flex: 'none', width: '36px', height: '20px', marginTop: '1px', padding: 0, border: 'none', borderRadius: '999px', position: 'relative', cursor: disabled ? 'not-allowed' : 'pointer', background: checked ? ACCENT : FILL2, opacity: disabled ? 0.5 : 1, transition: 'background .15s ease' }),
      switchThumb: (checked) => ({ position: 'absolute', top: '2px', left: '2px', width: '16px', height: '16px', borderRadius: '50%', background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,.35)', transform: checked ? 'translateX(16px)' : 'translateX(0)', transition: 'transform .15s ease' }),
      toolbar: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' },
      matchNote: { flex: 'none', fontSize: '11.5px', color: INK3, whiteSpace: 'nowrap' },
      searchInput: { flex: '1 1 180px', minWidth: 0, padding: '6px 10px', fontSize: '13px', borderRadius: '8px', border: `.5px solid ${STROKE}`, background: 'transparent', color: 'inherit', font: 'inherit' },
      btn: (disabled) => ({ padding: '5px 10px', fontSize: '12px', borderRadius: '8px', border: `.5px solid ${STROKE}`, background: 'transparent', color: INK2, font: 'inherit', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.55 : 1, whiteSpace: 'nowrap' }),
      btnAccent: (disabled) => ({ padding: '5px 12px', fontSize: '12px', borderRadius: '8px', border: `1px solid ${ACCENT}`, background: 'transparent', color: ACCENT, font: 'inherit', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.55 : 1, whiteSpace: 'nowrap' }),
      group: { display: 'flex', flexDirection: 'column', gap: '2px' },
      groupHead: (disabled) => ({ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', padding: '6px 8px', border: 'none', borderRadius: '8px', background: FILL2, color: INK, font: 'inherit', fontSize: '12.5px', fontWeight: '600', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.55 : 1, textAlign: 'left' }),
      caret: (open) => ({ flex: 'none', fontSize: '10px', color: INK3, transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .12s ease' }),
      groupCount: { marginLeft: 'auto', fontSize: '11px', fontWeight: '500', color: INK3 },
      toolList: { listStyle: 'none', margin: 0, padding: '2px 0 4px', display: 'flex', flexDirection: 'column', gap: '2px' },
      // className=dtd-row-select：hover 底色由注入的 <style> 提供（内联样式无 :hover）。
      toolRow: (selected) => ({ display: 'flex', alignItems: 'center', gap: '10px', padding: '5px 8px', borderRadius: '8px', background: selected ? `color-mix(in srgb, ${ACCENT} 8%, transparent)` : 'transparent' }),
      checkbox: { accentColor: ACCENT, width: '14px', height: '14px', margin: 0, flex: 'none' },
      toolLabel: { flex: 1, minWidth: 0, cursor: 'pointer', display: 'flex', alignItems: 'center' },
      toolName: { fontSize: '12.5px', fontFamily: MONO },
      statusTag: (kind) => ({ flex: 'none', fontSize: '11px', lineHeight: '16px', padding: '0 8px', borderRadius: '999px', color: kind === 'unknown' ? WARN : DANGER, border: `.5px solid ${kind === 'unknown' ? WARN : DANGER}` }),
      fixedLine: { margin: 0, fontSize: '12px', lineHeight: '18px', color: INK3 },
      emptyBox: { margin: 0, padding: '18px', textAlign: 'center', fontSize: '12.5px', color: INK3, border: `.5px dashed ${STROKE}`, borderRadius: '10px' },
      note: { margin: 0, fontSize: '12px', lineHeight: '18px', color: INK3 },
      summary: { cursor: 'pointer', fontSize: '14px', fontWeight: '600' },
      select: { padding: '5px 8px', fontSize: '12.5px', borderRadius: '8px', border: `.5px solid ${STROKE}`, background: 'transparent', color: 'inherit', font: 'inherit' },
      textarea: { width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: '12px', lineHeight: '18px', fontFamily: MONO, borderRadius: '8px', border: `.5px solid ${STROKE}`, background: 'transparent', color: 'inherit', resize: 'vertical' },
      jsonSection: { display: 'flex', flexDirection: 'column', gap: '6px', padding: '10px 0', borderTop: `.5px solid ${STROKE}` },
      jsonKeys: { fontSize: '11px', overflowWrap: 'anywhere', color: INK3, fontFamily: MONO },
      alertText: { margin: 0, fontSize: '12px', lineHeight: '18px', color: DANGER },
    };

    /** 开关：role=switch 的按钮（内联样式无法命中 :checked 伪类，故不用 checkbox 伪装）。 */
    function Switch ({ id, checked, disabled, onChange, labelledBy, describedBy }) {
      return h('button', {
        type: 'button', role: 'switch', id,
        'aria-checked': checked ? 'true' : 'false',
        'aria-labelledby': labelledBy,
        'aria-describedby': describedBy,
        disabled,
        onClick: () => onChange(!checked),
        style: S.switchTrack(checked, disabled),
      }, h('span', { 'aria-hidden': 'true', style: S.switchThumb(checked) }));
    }

    function effectBadge (t, effect) {
      const key = `fx${effect[0].toUpperCase()}${effect.slice(1)}`;
      return h('span', { style: S.fxBadge, title: t(`${key}Title`) }, t(key));
    }

    function JsonSetting ({ t, name, value, disabled, keys, keyGroups, effect, constraints, onSave, draftStore }) {
      const [draft, setDraft] = useState(() => draftStore.read(name, value));
      // 与写入使用同一判据，禁止通过手写 JSON 修改不在面板中展示的预算键。
      const parseDraft = (text) => {
        try {
          const parsed = JSON.parse(text);
          return validAdvancedSetting(name, parsed, constraints) ? parsed : undefined;
        } catch {
          return undefined;
        }
      };
      const parsedNow = parseDraft(draft);
      const saveBlocked = disabled || parsedNow === undefined;
      const submit = () => {
        if (parsedNow === undefined) return; // 双保险：按钮已禁用，这里不重复弹错
        onSave(name, parsedNow);
      };
      return h('section', { style: S.jsonSection },
        h('div', { style: S.featHead },
          h('label', { htmlFor: `tool-discovery-${name}`, style: S.featLabel }, t(name)), effect && effectBadge(t, effect)),
        h('p', { style: S.featHelp }, t(`${name}Help`)),
        Array.isArray(keys) && keys.length > 0 ? h('code', { style: S.jsonKeys }, keys.join(', ')) : null,
        keyGroups?.map(([kind, names]) => h('div', { key: kind, style: S.featHead },
          effectBadge(t, kind), h('code', { style: S.jsonKeys }, names.join(', ')))),
        h('textarea', { id: `tool-discovery-${name}`, rows: 6, value: draft, disabled,
          'aria-invalid': parsedNow === undefined ? 'true' : undefined,
          style: parsedNow === undefined ? { ...S.textarea, borderColor: DANGER } : S.textarea,
          onChange: event => {
            draftStore.write(name, value, event.target.value);
            setDraft(event.target.value);
          } }),
        h('div', null,
          h('button', { type: 'button', style: S.btnAccent(saveBlocked), disabled: saveBlocked, onClick: submit }, t('apply'))),
        parsedNow === undefined
          ? h('p', { role: 'alert', style: S.alertText }, t('jsonInvalidNow'))
          : null);
    }

    /** 叶子组件：只收 props，不读 ctx。 */
    function SettingsPanel ({ t, snapshot, error, notice, busy, onToggle, onBulk, onRestore, onFeature, onSetting, draftStore }) {
      const [query, setQuery] = useState('');
      // 分组折叠状态：默认全部展开；搜索时强制展开（受控渲染，不用 details 避免 open 属性脱同步）。
      const [collapsed, setCollapsed] = useState({});
      const disabled = busy === true || snapshot?.status !== 'ready' || snapshot?.writable === false;
      const locale = snapshot?.value?.locale ?? 'auto';
      const selected = Array.isArray(snapshot?.value?.alwaysVisible) ? snapshot.value.alwaysVisible : [];
      // 派生数据 memo：selected 每次渲染都是新数组，按它做依赖永远失配；
      // 统一锚到 snapshot（useSyncExternalStore 未变更时引用不变），
      // query/collapsed 之外的重渲染（draft、notice 更新）不再重排目录。
      const built = useMemo(() => buildRows(snapshot?.meta, selected), [snapshot]);
      const visible = useMemo(() => filterRows(built.rows, query), [built, query]);
      const searching = query.trim() !== '';
      const groups = useMemo(() => groupRows(visible, snapshot?.meta?.default), [visible, snapshot]);
      const features = useMemo(() => Object.fromEntries(featureChoices(snapshot?.value).map((row) => [row[0], row])), [snapshot]);
      const constraints = snapshot?.meta?.constraints;
      const editableBudgets = budgetEditorValue(snapshot?.value?.budgets, constraints);

      const featureRow = (key, hairline) => {
        const row = features[key];
        if (row === undefined) return null;
        const [, label, help, checked] = row;
        return h('div', { key, style: S.featRow(hairline) },
          h('div', { style: S.featText },
            h('div', { style: S.featHead },
              h('label', { id: `tool-discovery-${key}-label`, htmlFor: `tool-discovery-${key}`, style: S.featLabel }, t(label)),
              effectBadge(t, FEATURE_EFFECT[key])),
            h('p', { id: `tool-discovery-${key}-help`, style: S.featHelp }, t(help))),
          h(Switch, {
            id: `tool-discovery-${key}`, checked, disabled,
            labelledBy: `tool-discovery-${key}-label`,
            describedBy: `tool-discovery-${key}-help`,
            onChange: (next) => onFeature(key, next),
          }));
      };

      const toolRow = (row) => h('li', { key: row.name, className: 'dtd-row-select', style: S.toolRow(row.selected) },
        h('input', {
          type: 'checkbox',
          id: `initial-tool-${row.name}`,
          checked: row.selected, disabled,
          onChange: () => onToggle(selected, row.name),
          style: S.checkbox,
        }),
        h('label', { htmlFor: `initial-tool-${row.name}`, style: S.toolLabel },
          h('code', { style: S.toolName }, row.name)),
        row.status === 'registered' ? null
          : h('span', { style: S.statusTag(row.status) }, t(row.status === 'unknown' ? 'unknown' : 'missing')));

      const banners = [];
      if (busy) banners.push(h('p', { key: 'busy', role: 'status', style: S.banner(ACCENT) }, t('saving')));
      if (error) banners.push(h('p', { key: 'error', role: 'alert', style: S.banner(DANGER) }, error));
      if (notice) banners.push(h('p', { key: 'notice', role: 'status', style: S.banner(OK) }, notice));
      if (snapshot?.status !== 'ready') banners.push(h('p', { key: 'loading', role: 'status', style: S.banner(INK3) }, t('loading')));
      if (snapshot?.writable === false) banners.push(h('p', { key: 'readonly', role: 'status', style: S.banner(INK3) }, t('readOnly')));

      return h('div', { className: 'dtd-panel', style: S.page },
        h('header', { style: S.header },
          h('h2', { style: S.title }, t('nav')),
          h('p', { style: S.hero }, t('hero')),
          h('details', null,
            h('summary', { style: S.aboutSummary }, t('about')),
            h('p', { style: S.note }, t('invariants')))),
        banners.length > 0 ? h('div', { style: S.banners }, ...banners) : null,

        h('section', { style: S.card },
          h('h3', { style: S.cardTitle }, t('entriesGroup')),
          h('div', { style: S.cards },
            ...ENTRY_CARDS.map(([name, answer, result, activates]) =>
              h('div', { key: name, style: S.entryCard },
                h('code', { style: S.entryName }, name),
                h('p', { style: S.entryText }, t(answer)),
                h('p', { style: S.entryMeta }, t(result)),
                h('span', { style: S.badge(activates) }, t(activates ? 'activeYes' : 'activeNo')))))),

        h('section', { style: S.card },
          h('h3', { style: S.cardTitle }, t('features')),
          featureRow('initialToolsEnabled', false),
          featureRow('alwaysAllowPresetTools', true),
          featureRow('gateOwnScopeTools', true)),

        h('section', { style: S.card },
          h('div', { style: S.featHead }, h('h3', { style: S.cardTitle }, t('title')), effectBadge(t, 'turn')),
          h('p', { style: S.cardDesc }, t('intro')),
          h('div', { style: S.chips },
            h('span', { style: S.chip }, `${t('statFixed')}: ${built.fixed.length}`),
            h('span', { style: S.chip }, `${t('statCatalog')}: ${built.rows.filter(row => row.available).length}`),
            h('span', { style: S.chip }, `${t('statSelected')}: ${built.selectedCount}`),
            built.missingCount > 0 ? h('span', { style: S.chip }, `${t('statMissing')}: ${built.missingCount}`) : null,
            built.unknownCount > 0 ? h('span', { style: S.chip }, `${t('statUnknown')}: ${built.unknownCount}`) : null,
            snapshot?.metaAvailable === false ? h('span', { style: S.chip }, t('statNoMeta')) : null),
          h('div', { style: S.toolbar },
            h('input', {
              type: 'search',
              'aria-label': t('searchLabel'),
              placeholder: t('search'),
              value: query,
              onChange: (event) => setQuery(event.target.value),
              style: S.searchInput,
            }),
            // 搜索时显示匹配计数与一键清除；空查询不占位。
            searching ? h('span', { style: S.matchNote }, t('matchCount')(visible.length)) : null,
            searching ? h('button', {
              type: 'button',
              style: S.btn(false),
              onClick: () => setQuery(''),
            }, t('clearSearch')) : null,
            h('button', {
              type: 'button',
              style: S.btn(disabled || visible.length === 0),
              disabled: disabled || visible.length === 0,
              onClick: () => onBulk(visible.map((row) => row.name), true),
            }, t('selectVisible')),
            h('button', {
              type: 'button',
              style: S.btn(disabled || visible.length === 0),
              disabled: disabled || visible.length === 0,
              onClick: () => onBulk(visible.map((row) => row.name), false),
            }, t('clearVisible')),
            // 已是默认名单时提示并禁用，避免"点了没反应"。
            isDefaultSelection(selected, snapshot?.meta?.default)
              ? h('button', { type: 'button', style: S.btn(true), disabled: true, title: t('alreadyDefault') }, t('restore'))
              : h('button', {
                type: 'button',
                style: S.btn(disabled || snapshot?.metaAvailable === false),
                disabled: disabled || snapshot?.metaAvailable === false,
                onClick: () => { setQuery(''); onRestore(selected); },
              }, t('restore'))),
          h('p', { style: S.fixedLine },
            h('strong', null, `${t('fixed')}: `),
            built.fixed.join(', '),
            ` — ${t('fixedNote')}`),
          visible.length === 0
            ? h('p', { style: S.emptyBox }, t('empty'))
            : groups.map((group) => {
              const open = searching || collapsed[group.key] !== true;
              const groupDisabled = disabled || searching;
              return h('section', { key: group.key, style: S.group },
                h('button', {
                  type: 'button',
                  'aria-expanded': open ? 'true' : 'false',
                  style: S.groupHead(groupDisabled),
                  disabled: groupDisabled,
                  onClick: () => setCollapsed((prev) => ({ ...prev, [group.key]: open })),
                },
                  h('span', { 'aria-hidden': 'true', style: S.caret(open) }, '▸'),
                  t(`group${group.key[0].toUpperCase()}${group.key.slice(1)}`),
                  h('span', { style: S.groupCount }, `${group.selectedCount}/${group.rows.length}`)),
                open ? h('ul', { style: S.toolList }, group.rows.map(toolRow)) : null);
            }),
          h('p', { style: S.note }, `${t('pending')} ${t('groupNote')}`)),

        h('details', { style: S.card },
          h('summary', { style: S.summary }, t('advanced')),
          h('p', { style: S.note }, t('advancedHelp')),
          h('div', { style: S.featRow(true) },
            h('div', { style: S.featHead },
              h('label', { htmlFor: 'tool-discovery-locale', style: S.featLabel }, t('locale')), effectBadge(t, 'turn')),
            h('select', { id: 'tool-discovery-locale', value: locale, disabled, style: S.select,
              onChange: event => onSetting('locale', event.target.value) },
              ...[...new Set(['auto', 'en', 'zh', locale])].map(value => h('option', { key: value, value }, ['auto', 'en', 'zh'].includes(value) ? t(value) : value)))),
          h(JsonSetting, {
            key: `disabledPresets:${JSON.stringify(snapshot?.value?.disabledPresets)}`,
            t, name: 'disabledPresets', effect: 'turn', draftStore,
            value: Array.isArray(snapshot?.value?.disabledPresets) ? snapshot.value.disabledPresets : [],
            // 元数据未就绪时读不到 schema 默认值（schemaDefaultOf 只能给 []），而 [] 是
            // 明确语义——"所有 preset 都恢复发现流程"，不是"未设置"。此时必须禁用保存：
            // 否则用户看到 [] 点一下保存，就把默认的 ["minimal"] 改写成 []，静默关掉了
            // 极简模式的停用。
            disabled: disabled || snapshot?.metaAvailable === false,
            onSave: onSetting,
          }),
          featureRow('tolerantLoadProtected', true),
          featureRow('respectAlwaysVisible', true),
          h(JsonSetting, {
            key: `budgets:${JSON.stringify(editableBudgets)}`, t, name: 'budgets', draftStore,
            value: editableBudgets, constraints, disabled: disabled || !Array.isArray(constraints?.budgetKeys),
            keyGroups: budgetKeyGroups(constraints), onSave: onSetting,
          }),
          h(JsonSetting, {
            key: `categoryConfig:${JSON.stringify(snapshot?.value?.categoryConfig)}`, t, name: 'categoryConfig', draftStore,
            value: snapshot?.value?.categoryConfig ?? {}, constraints, disabled: disabled || !Array.isArray(constraints?.categoryKeys),
            keys: constraints?.categoryKeys, effect: 'turn', onSave: onSetting,
          }),
          h('div', { style: S.featHead },
            h('p', { style: S.note }, `${t('framework')}: ${(snapshot?.meta?.frameworkRetained ?? []).join(', ') || '—'}`),
            effectBadge(t, 'reload'))))
    }

    /**
     * 快照源：订阅 + **身份稳定**的 getSnapshot。
     *
     * 身份必须稳定：useSyncExternalStore 渲染后会比对新旧快照，每次返回新对象
     * 会无限重渲染。这里按 (mirrorSnapshot, formSnapshot) 两个**引用**缓存派生
     * 结果 —— 只有上游真正换了快照引用才产出新对象。
     */
    function createSnapshotSource (ctx) {
      const mirror = ctx.configForms.describe();
      const form = ctx.configForms.get(PLUGIN_TAB_ID);
      const schemaService = ctx.settingsSchema;
      let cachedSources = null;
      let cachedSnapshot = null;

      function derive (mirrorSnapshot, formSnapshot) {
        if (cachedSources !== null
          && cachedSources.mirror === mirrorSnapshot
          && cachedSources.form === formSnapshot) {
          return cachedSnapshot;
        }
        const dict = rehydratedDict(ownView(mirrorSnapshot), schemaService);
        const node = dict?.alwaysVisible;
        const meta = readMeta(node);
        cachedSources = { mirror: mirrorSnapshot, form: formSnapshot };
        cachedSnapshot = {
          // 形状已由 readMeta 归一：活目录 meta.choices、DSH 默认名单 meta.default。
          meta,
          // 别名：组件里读起来直白，也免得再有人在 meta.choices / meta.default
          // 之间猜宿主键名。
          choices: meta.choices,
          defaults: meta.default,
          disabledPresetsDefault: schemaDefaultOf(dict, 'disabledPresets'),
          metaAvailable: node !== undefined,
          value: { ...formSnapshot.value,
            alwaysVisible: Array.isArray(formSnapshot.value?.alwaysVisible)
              ? formSnapshot.value.alwaysVisible : [...meta.default],
            // 缺省（老配置里还没有这个键）显示 schema 默认 ['minimal']，不显示空数组：
            // 空数组有明确语义（所有 preset 都恢复发现），不能拿来当"未设置"。
            disabledPresets: Array.isArray(formSnapshot.value?.disabledPresets)
              ? formSnapshot.value.disabledPresets : schemaDefaultOf(dict, 'disabledPresets') },
          revision: formSnapshot.revision,
          status: formSnapshot.status,
          writable: formSnapshot.writable,
        };
        return cachedSnapshot;
      }

      return {
        mirror,
        form,
        subscribe: (listener) => {
          const offMirror = mirror.subscribe(listener);
          const offForm = form.subscribe(listener);
          return () => { offMirror(); offForm(); };
        },
        getSnapshot: () => derive(mirror.getSnapshot(), form.getSnapshot()),
      };
    }

    /**
     * 装配点：唯一接触 ctx 的地方。ctx 服务在**组件函数之外**读一次并固定下来。
     */
    function createTabRoot (ctx, t) {
      const source = createSnapshotSource(ctx);
      const { subscribe, getSnapshot, form } = source;
      const draftStore = createDraftStore();

      return function SettingsTabRoot () {
        const [error, setError] = useState(null);
        const [notice, setNotice] = useState(null);
        const [busy, setBusy] = useState(false);
        const writing = useRef(false);
        // 挂载守卫：保存 Promise 未决时组件可能已卸载 —— 卸载后既不得新建定时器，
        // 也不得再更新组件状态（否则会留下悬挂定时器与对已卸载实例的写入）。
        const mounted = useRef(true);
        // 成功横幅的自动消失句柄：新保存、报错或组件卸载都要清掉，避免悬挂回调。
        const noticeTimer = useRef(null);
        const clearNoticeTimer = () => {
          if (noticeTimer.current !== null) {
            clearTimeout(noticeTimer.current);
            noticeTimer.current = null;
          }
        };
        const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

        /** 一次写入：false 或抛错都是"没被宿主接受"，必须显式呈现。 */
        const write = useCallback(async (value, key = 'alwaysVisible') => {
          const current = getSnapshot();
          if (!mounted.current) return false; // 已卸载：不再发起写入
          if (writing.current || current.status !== 'ready' || current.writable === false) return false;
          writing.current = true;
          setBusy(true);
          setError(null);
          setNotice(null);
          clearNoticeTimer();
          let ok = false;
          try {
            ok = await saveSetting(form, key, value, current);
          } catch (reason) {
            logSaveFailure(reason);
          } finally {
            writing.current = false;
            if (mounted.current) setBusy(false);
          }
          // 卸载后不再触碰组件状态，也不再新建定时器（成功/失败两条路径都要过这道闸）。
          if (!mounted.current) return ok;
          if (ok) {
            // 成功提示 3 秒后自动消失（失败保留，直到下一次操作）。
            setNotice(t('saved'));
            noticeTimer.current = setTimeout(() => {
              noticeTimer.current = null;
              if (mounted.current) setNotice(null);
            }, 3000);
          } else {
            setError(t('failed'));
          }
          return ok;
        }, []);
        // 卸载时清定时器并标记未挂载（client 侧无 ctx.dispose effect 可挂，React 卸载钩子负责）。
        useEffect(() => {
          mounted.current = true;
          return () => {
            mounted.current = false;
            clearNoticeTimer();
          };
        }, []);

        const onToggle = useCallback((_current, name) => {
          if (FIXED_ENTRIES.includes(name)) return false;
          return write(toggleName(getSnapshot().value.alwaysVisible, name));
        }, []);
        const onBulk = useCallback((names, add) => {
          if (!Array.isArray(names) || names.length === 0 || typeof add !== 'boolean') return false;
          const current = getSnapshot().value.alwaysVisible;
          const next = setMembership(current, names, add);
          if (isDefaultSelection(next, current)) return false;
          return write(next);
        }, []);
        const onRestore = useCallback(() => {
          const current = getSnapshot();
          if (!current.metaAvailable) return false;
          const result = restoreDefaults(current.value.alwaysVisible, current.defaults);
          return result.changed ? write(result.names) : false;
        }, []);

        const onFeature = useCallback((key, enabled) => {
          if (!BOOLEAN_SETTINGS.includes(key) || typeof enabled !== 'boolean') return false;
          return write(enabled, key);
        }, []);
        const onSetting = useCallback((key, value) => {
          if (!validAdvancedSetting(key, value, getSnapshot().meta.constraints)) {
            setNotice(null);
            setError(t('invalidValue'));
            return false;
          }
          return write(value, key);
        }, []);
        return h(SettingsPanel, { t, snapshot, error, notice, busy, onToggle, onBulk, onRestore, onFeature, onSetting, draftStore });
      };
    }

    const inject = ['slots', 'locale', 'configForms', 'settingsSchema'];

    function apply (ctx) {
      const t = ctx.locale.bind(NS);
      ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'tool-discovery: settings dictionaries');
      // 交互态样式（hover/focus-visible/reduced-motion）一次性注入 <head>；dispose 时移除。
      // 浏览器外（vm 测试、SSR 探针）没有 document，ensurePanelStyles 自行退化为 no-op。
      if (typeof document !== 'undefined') {
        ctx.effect(() => ensurePanelStyles(document), 'tool-discovery: settings panel interaction styles');
      }
      const Root = createTabRoot(ctx, t);
      ctx.slots.inject(SLOT, () => ctx.slots.register({
        name: SLOT,
        id: SECTION_ID,
        order: 24,
        label: () => t('nav'),
        locale: NS,
        inject: () => ({}),
      }, Root));
    }

    // 供 vm 内测试取用（不参与渲染）：纯逻辑 + 接缝 + 装配点。
    exports.__test = {
      buildRows, filterRows, toggleName, isDefaultSelection, restoreDefaults, setMembership, groupRows, featureChoices, saveSetting, validAdvancedSetting,
      budgetEditorValue, budgetKeyGroups,
      ownView, alwaysVisibleNode, rehydratedDict, schemaDefaultOf, readMeta, createTabRoot, createSnapshotSource, SettingsPanel,
      FIXED_ENTRIES, NS, PLUGIN_TAB_ID, SECTION_ID, SLOT, createDraftStore, S, zh, en,
      FEATURE_EFFECT, ensurePanelStyles, PANEL_CSS,
    };

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  },
});
