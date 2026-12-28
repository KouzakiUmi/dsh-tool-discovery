# Changelog

All notable changes to this project are recorded here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Reading this changelog

This repository's source history includes an initial publication and subsequent changes. It
was rebuilt on 2026-10-06: the earlier history — including the `2a1f9c0` and `257ddc0` commits,
which are quoted in older entries below — was rewritten away and **no longer resolves**. Entries
below the functional-build entry are historical source-baseline records, not claims about current
release availability. The package was first published to npm as `0.2.1`; `0.2.2`, `0.3.0` and
`0.3.1` and `0.4.0` were published by the trusted workflow. Later entries describe source releases;
npm availability and provenance are verified against the registry rather than inferred from a heading. The **GitHub Release build asset** remains a separate
distribution — a green `main` run publishes `dsh-tool-discovery.tgz` on a `build-<sha>` release,
which is neither an npm publication nor evidence that any profile has it installed. Neither
publication is a product-acceptance statement or a profile installation, GUI reload, or application
restart.

Nothing in this file is a product-acceptance statement. For the authoritative per-item status —
what is verified, what is unverified, and what this version refuses to support — see
[`plugin/docs/05-current-status.md`](plugin/docs/05-current-status.md).

## [0.8.6] — 2026-12-28

- Keep admissions of agent-scope tools when a Session unloads. The host tears down the agent scope before it emits `session/disposed`; the plugin refreshed from that partial view, revoked the admissions and logged `mask:update-failed`, so a resumed Session had to run `tool_load` again.
- Declare DSH Core `0.4.0-rc.1` as `compatible` in `dshReleases`, verified by the composition suite with a mock provider.

## [0.8.5] — 2026-12-25

- Restore activation on DSH Core `0.4.0-alpha.1`: the registry renamed `registered()` to `getRegistration()`, so 0.8.4 refused to start with `Provider-owned tool registry APIs are unavailable: selectExecutor, view`.
- Add the eight `im_*` tools of the official IM bundle to the core tool baseline. `change_host` and `list_host` stay outside the default list.
- Declare `0.4.0-alpha.1` as `compatible` in `dshReleases`, verified by the composition suite with a mock provider.

## [0.8.4] — 2026-12-25

- Keep the DSH host admission floor `>=0.2.2-rc.1`; remove DSH peer upper bounds and admit current 0.4 prereleases for direct npm peer resolution without declaring untested versions verified.

## [0.8.3] — 2026-12-14

- Admit DSH Core `0.3.0-rc.2` in strict npm peer resolution while retaining earlier prerelease support.

- Admit DSH `0.3.0-rc.1` in strict npm peer resolution without changing prior 0.2/Alpha.1 ranges, the host installation gate, or discovery/approval behavior.

## [0.8.2] — 2026-12-13

- Match the Core `0.3.0-alpha.1` execution-host rename on the discovery entries and native switch wrappers: entries declare `independent` execution on both `host` and the legacy `environment`, and switch copies are recognized through `setHosts` or `setEnvironments` without weakening origin, step or digest checks. Added switch, `ask`→`never`, `Auto`+`never` and dual-API regression coverage. Installation still follows `engines.dsh`; this fix does not add `0.3.0-alpha.1` to `dshReleases`.

## [0.8.1] — 2026-12-12

- Admit the explicit DSH Core `0.3.0-alpha.1` package peers in strict prerelease resolution, while retaining the supported 0.2 peers and the host-provided Schemastery prereleases. Remove the retired declarative `agents` key from the test-only Loader composition; fixture Agents already use `ctx.agents`. The compatibility declarations that record verified host runs remain unchanged pending a real Alpha.1 composition run.

## [0.8.0] — 2026-12-11

- **Breaking: discovery protocol v4 exposes only `tool_list`, `tool_search` and `tool_load`.** Remove calls to `tool_unload`; there is no replacement command. `tool_load({action:"unload"})` is rejected without changing selections. Standalone consumers must stop using `handleUnload`, `validateUnloadRequest` and `removeSelection`. The durable admission format is unchanged; host withdrawal and replacement still invalidate old access.
- Language changes apply to entries, category cards and subsequent success/error receipts in existing sessions without recreating the engine or resetting admissions. The default, uncapped load no longer scans all selected tools to check an inactive quota.
- Match native switch-environment tool wrappers against the current host registration and the exact declared step object, rather than treating every wrapper as a definition replacement. A real replacement with the same name and schema still requires a fresh load.
- Discovery entries act on the session rather than the selected machine; ordinary tools keep their original environment restrictions. Commit each admission with its selection, not on late receipt delivery. When restoring the durable table, discard a row if ownership changed even when its name and schema stayed the same.
- Test the settings panel's single packaged browser factory, not a second model implementation. Keep initial-tool toggles and restoration of defaults; editing a live budget preserves hidden legacy values rather than rewriting them.
- Keep historical initial-budget fields readable through `./domain` and in existing profiles, but stop presenting them as enforced settings. A skill-card byte limit is still available to standalone consumers; DSH does not supply skill cards. `maxInitialCategories` limits `tool_list` pages, not the first request.
- `BUDGET_EXCEEDED` keeps its code; its `recovery` changes from `reduce_batch_or_wait_for_compaction` to `reduce_request_or_review_limits`. Split oversized batches; for a full active set, change the cap or start a separate session. Context compaction never clears admissions.
- `COMPACTION_REQUIRED` and `TOOL_EPOCH_UPDATED` remain exported for existing `./domain` consumers, but the current adapter no longer throws them. Their messages drop cache-epoch and compaction wording; `COMPACTION_REQUIRED` recovery changes from `wait_for_successful_compaction` to `review_protocol_version`.
- Remove the unused `loadAction` locale key and the stale `locale` parameter from the guard JSDoc; document the host agent-id/session-id invariant that durable resume relies on.
- Update the real-host test composition for Core `0.2.3-alpha.4`'s split Session services without dropping the rc.1 setup. Test real Session resume and SDK projection separately from OS-sandboxed PTC execution. The source manifest moves to `0.8.0` for this breaking protocol change; host compatibility declarations (`engines.dsh`, `dshReleases`) are unchanged.

## [0.7.3] — 2026-12-02

### Fixed

- Refresh the core tool baseline against DSH Core `0.2.3-alpha.3`: 14 additions
  or renames (including `document_*`, `timeline_*`, `user_terminal_*`,
  `enter_worktree`, `exit_worktree`, `cordis_inspect`, `subagent_oar`) relative
  to the audited rc.1 inventory. The repository's previous 37-name list was
  stale, so the source diff is 42 additions and 3 removals; the baseline is now
  76 names.
- Keep the six names that exist only on `0.2.2-rc.1` (`cordis_inspect_list`,
  `cordis_inspect_query`, `create_worktree`, `propose_action`, `spawn_teammate`,
  `working_directory`) in the baseline. `0.2.2-rc.1` remains compatible, and each
  host projects only the names it actually provides, so the union is safe.
- Require a complete test anchor: `@deepseek-ai/dsh/package.json` plus
  `@deepseek-ai/dsh-tools`, `dsh-system-prompt`, `dsh-agent` and `dsh-session`
  must resolve inside the anchor. Resolution may no longer fall back to a
  parent `node_modules`, which previously let a partial anchor borrow packages
  from the repository root.
- Teach the offline scanner to parse chained zod defaults such as
  `z.string().min(1).default("subagent_oar")`; the previous regex only accepted
  `z.string().default(...)`.
- Resolve host test anchors from `DSH_INSTALL_ROOT`, then the highest-versioned
  complete `.probe/install-root-*` directory, instead of assuming the removed
  `resources/app` layout.
- Distinguish an absent DSH host from a failed host probe in CI. A resolver
  error or an explicitly configured incomplete `DSH_INSTALL_ROOT` now fails the
  composition job instead of being reported as “no host” and skipped.

### Documentation

- Synchronize current status and version metadata with manifest `0.7.3`,
  `dshReleases` Alpha 3 compatibility, the current test evidence and the
  76-name union core baseline.
- Record that the `0.2.2-rc.1` full-suite result is historical: its local anchor
  no longer has `node_modules`, so this release re-ran only Alpha 3.

## [0.7.2] — 2026-11-29

### Added

- Add an offline source-maintenance scanner for verified unpacked DSH artifacts.
  It reports candidate core tool names, source files, and differences for manual review.
  Reports are marked incomplete and saved only to a new file outside the artifact.
- Add portable scanner tests and document how to turn candidates into an audited inventory.

This maintenance release keeps the existing npm and GitHub artifact file list.

## [0.7.1] — 2026-11-29

### Fixed

- Restore activation on DSH Core `0.2.3-alpha.3` by reading tool registrations and
  their restrictions through the new registry interfaces. Included tools follow
  the same discovery and admission rules as direct registrations. Per-agent
  availability updates refresh the catalog, and replaced definitions require
  fresh admission even when the host sends no registry change event.
- Use the Core model-step snapshot to keep a tool loaded during a response
  unavailable to other calls in that response. Native and TypeScript PTC
  roots were verified on Alpha 3, and the Core `0.2.2-rc.1` composition suite
  was rerun against its executor interfaces.

## [0.7.0] — 2026-11-14

### Publishing note

- Source, GitHub Release asset and npm are separate milestones. The versioned Release and the
  npm publication are both produced by CI on the `v0.7.0` tag; neither existed before that push.
- The release pipeline does not execute the composition suites (they are `workflow_dispatch`
  only, and a hosted runner has no DSH Core) and `portable-unit` deliberately excludes
  `client.test.mjs` / `settings.test.mjs`. The fixes below are covered by **local** runs:
  unit 495 pass / 0 fail (4 host-bound skips) and composition 92 pass / 0 fail. See
  [`plugin/docs/05-current-status.md §0.3`](plugin/docs/05-current-status.md).
- The independent read-only cross-review required before a behaviour-change push did not
  complete: two reviewer subagents failed before returning a conclusion. Recorded as unverified;
  the deterministic suites above are not a substitute for it.

### Added

- **Per-preset effect boundary (`disabledPresets`, default `["minimal"]`).** Sessions bound to a
  listed preset stay inert: the mask becomes `restrict({ deny: four entries })` — only the four
  discovery entries leave the visible surface, nothing else is masked — and the guard refuses only
  those entries, adding no admission decision for any other tool. The entries are application-level
  registrations that cannot be unregistered per preset, so this is how "not in effect" is expressed.
  The bound preset is read from `agentPresets.composedPreset(agent.ctx)`; an unidentified preset
  keeps the normal discovery flow instead of silently disabling the plugin. Volatile: reconciles on
  the next request, including a preset switch during a blank session. `[]` re-enables discovery in
  every preset. The settings page exposes the field as a JSON list.

### Fixed

- **Volatile config changes tore the step apart.** The host Loader's volatile write does not
  remount the plugin; it updates the reference in place and emits `loader/volatile-update`. The
  plugin only reconciled masks from `agent/pre-step` — which the host runs *after*
  `tools.resolve()` (freezes the step's toolSet) and `systemPrompt.assemble()` (freezes the
  declarations). For one request, the declarations, toolSet and guard then disagreed: a disabled↔enabled
  `disabledPresets` flip produced a deadlocked turn where the entry in the declarations answered
  `unknown tool` while the tool that was visible could not be admitted either. The adapter now
  reconciles on `loader/volatile-update`, so the **next** request resolves, assembles and guards
  from one state.
- **`gateOwnScopeTools` never took effect.** It was declared volatile (so the settings page saved it
  successfully and the badge promised "new session") but `lifecycle` read the flattened apply-time
  boolean. Turning the gate *on* therefore left own-scope tools executing without admission
  (fail-open). New runtimes now read the live value.
- **The guard failed open when a session had no runtime.** The comment promised fail-closed; the code
  returned "allow" for every name. A malformed third-party definition could push a session into
  "mask installed, runtime missing", where own-scope tools — the one surface
  `gateOwnScopeTools` exists to protect — executed without a load. Now such names are refused.
- **One malformed binding poisoned the whole catalog.** The host's `register()` accepts a
  `parameters` array; the domain rejects it. That threw inside `buildCatalog`, so *every* new
  session failed to be announced and `tools/change` refresh chains aborted. Malformed bindings are
  now skipped at the registry boundary (logged once) and each session's refresh is isolated.
- **The settings page's advanced section could neither read nor write its six fields.** The host's
  `describe()` publishes only the volatile projection of the schema, and `write()` rejects
  non-volatile paths, so `locale`, `budgets`, `categoryConfig`, `tolerantLoadProtected`,
  `respectAlwaysVisible` showed defaults instead of the configured values and every save failed with
  "rejected — retry" (a retry could never succeed). All editable fields are now genuinely volatile
  and hot-applied (`budgets`/`categoryConfig`/`tolerantLoadProtected` reach the running engine,
  `locale` rebuilds the entry definitions); the read-only `frameworkRetained` is published through
  the volatile node's meta channel.
- **Smaller correctness fixes:** `category` now follows the same "blank is not a value" rule as
  `cursor`/`query`/`names`/`ref` (it previously fell through to `CATEGORY_UNAVAILABLE`);
  stem forms from the `s`/`es`/`ies` branches can no longer smuggle stopwords back in
  (`notes` → `not`); an out-of-range cursor offset is clamped instead of being reported as
  `BUDGET_EXCEEDED`; and blank `disabledPresets` entries are normalised on both the hot-reload and
  activation paths (previously a hot write succeeded while the next reload refused to activate).

### Removed

- **Inert config keys.** `ptcCompatibility`, `compactBuiltinToolDescriptions`,
  `compactBuiltinToolOverrides`, `requireTrustedEpoch`, `requireTrustedEpochForSubagents` and
  `allowMissingSessionQuery` are gone from the Config schema, `validateConfig` and the settings
  page — together with their switches, the dead per-tool description section, and
  `settingConstraints.builtinDescriptionTools`. The host's non-strict schemastery object
  resolution keeps same-name keys from older profiles (no error, no effect), so no migration step
  is required. Tests now pin that the keys cannot come back into the schema or the save path.

## [0.6.0] — 2026-11-08 — rc.1+ admission rewrite (breaking)

The plugin is re-designed for DSH Core `0.2.2-rc.1+` only. The entire legacy
projection path — verbatim-frozen wire, canonical receipts, cache epochs, trusted
epoch records, the PTC compatibility toggle, and built-in description compaction —
is removed. `engines.dsh` is now `>=0.2.2-rc.1`; `dshReleases` marks
`0.2.2-rc.1` `compatible` and every earlier release `incompatible`. Protocol
version moves to **3**.

- **Admission as the single fact source**: `tool_load` writes `selected` and admits
  the name in one step — the tool is disclosed and callable from the *next*
  request (the current step's tool set is already fixed). New `tool_unload` entry
  retracts admission; `ENTRY_TOOL_NAMES` is now four tools.
- **Per-agent restrict mask**: the allow-list is entries ∪ `frameworkRetained` ∪
  alwaysVisible (manual/preset/self-attested) ∪ admitted names, filtered by
  `restrictableNames`; the mask is installed on `agent/created` (inside the
  host-awaited listener, together with the runtime) and reconciled on
  `agent/pre-step` and `tools/change`. The catalog and preset checks read the
  *unrestricted* view, so masked tools stay discoverable.
- **Admission gate** (`tools.guard`): admitted + current catalog digest →
  execute; catalog-internal unadmitted → refused; `gateOwnScopeTools` (default
  `true`, volatile) also requires admission for own-scope names that cannot be
  masked. Entry names shadowed by a same-name registration are refused.
- **Durable admissions**: `ctx.storageDomain` keeps one record per session
  (`{name, toolId, schemaDigest}`); store absent/broken → in-memory only, never
  blocking. Resume aligns rows against the current catalog and drops mismatches.
- **Revocation durability**: final unload uses rc.1 `table.delete`; late storage seed respects local revoke tombstones. Queued snapshots wait for open and drain before close; same-process resume reloads its session snapshot.
- **Atomic unload and request admission**: protected-name mixed batches make no partial changes; own-scope calls loaded in the same response wait for the next request. Initial injection disabled also disables core-name self-admission.
- **Mask churn**: normalize owned-filter collections and release obsolete references; pure mask changes no longer refresh every session catalog. Failed old disposers remain tracked for safe retry.
- **Live initial lists**: manual/preset initial lists reconcile consistently across engine, mask and guard on subsequent requests; bilingual effect copy follows this timing.
- **Removed config keys** (schema fields kept, inert): `ptcCompatibility`,
  `compactBuiltinToolDescriptions`, `compactBuiltinToolOverrides`,
  `requireTrustedEpoch`, `requireTrustedEpochForSubagents`,
  `allowMissingSessionQuery`. `apply.inject` no longer needs `sessionQuery`.
- **Removed peers**: `@deepseek-ai/dsh-llm` and `@deepseek-ai/dsh-tool-executor-ptc`.
- **Native/PTC unified**: masks act on `view().visible`, so the `run_code` SDK
  projection follows the same admission set with no separate path.
- The settings page (four entry cards, `gateOwnScopeTools` switch) and the
  contract document are updated; `tool_unload` descriptions are bilingual.
- **Catalog build single canonicalization**: `prepareCatalog` validates, canonicalizes
  each wire once, and derives `schemaDigest`/`revision`/categories/`searchDocumentId`
  in one pass; `buildCatalog` and `refreshCatalog` share the same prepared records, so
  a changed tool set no longer serializes parameters twice or classifies twice.
  `available:all` order names are computed at snapshot build time and frozen.
- **Incremental search index**: `buildSearchIndex` reuses tokenized documents when an
  entry's `toolId` + `searchDocumentId` is unchanged — `searchDocumentId` is now
  consumed for its designed purpose. Only actually changed entries are re-tokenized
  on each `tools/change` refresh.
- **Shared definition digests**: `bindingGenerationFor` and the registry-change
  fingerprint share a per-definition `WeakMap` cache keyed on a cheap content probe,
  so one `tools/change` no longer canonicalizes and hashes the same definitions twice.
- **Always-list memoization**: `currentAlwaysNames` shares one unrestricted view
  between the preset probe and the core self-attestation probe (previously two layer
  walks) and memoizes on scope + registry generation + live config values + preset
  generation; `tools/change` and `disposeSession` clear the cache, preset rebinding
  invalidates via the token.
- **Smaller state diagnostics**: the `invalidated` map is bounded (256 newest),
  duplicated `requireState` calls in list/search are merged, `tool_unload` resolves
  names through a prebuilt reverse map, and dead code (`toolIdFor`, `digestOfWire`,
  `protectedNames`, `sameOrderDigest`) is removed. The settings panel memoizes its
  derived rows on the snapshot so draft/notice updates no longer re-sort the catalog.

### DSH Core 0.2.2-rc.1 experimental adapter (superseded by 0.6.0)

`0.2.2-rc.1` remains `unknown` in `dshReleases`; the evidence is limited to an unpacked rc.1
anchor with a mock provider (see [current status](plugin/docs/05-current-status.md)).

- **Install admission**: added `engines.dsh: ">=0.2.1-alpha.1"`. rc.1's app-boot decides on
  `engines.dsh` alone when present; without it the optional `@deepseek-ai/dsh-tool-executor-ptc`
  peer (`>=0.2.2-alpha.3`) would make 0.2.1 hosts refuse the install. `schemastery` peer is
  `>=3.18.5-alpha.1 <4`.
- **Provider-owned declarations**: on hosts without `tools.modeFor`, disclosure is controlled by a
  per-agent `restrict` mask installed between steps; agent-own registrations may be declared but
  still cannot execute until loaded. Presentation mode is read from executor prompt sections, PTC
  SDK schemas from public `tools.definitions()`, live config from `fiber.effectiveConfig`.
- **Resume without a failed first turn**: when an agent with its own history is resumed, the
  awaited `agent/created` hook waits up to 3 s for cold restore and (strict mode) the trusted
  baseline before installing the mask. Strict legacy sessions without a record settle as blocked
  immediately instead of waiting for a `/compact` migration. On timeout creation completes, the
  existing assembly barrier still sends zero requests, and the first turn may stop with
  `STATE_NOT_READY`. Cancellation, session disposal and plugin unload abort the wait.
- **Auto-compaction after tool admission** still stops the turn rather than sending a stale tool
  set; the message now tells the user (zh/en) to resend.
- **Activation self-check**: the private registry shape (`layers`, `selectExecutor`, `view`,
  `restrict`) is validated once before activation; a mismatch rejects with
  `INCOMPATIBLE_COMPOSITION`.
- **Registry refresh**: `tools/change` events caused only by this plugin's own masks no longer
  recompute every session's catalog; reentrant third-party registrations are still reconciled in
  a microtask, and unknown registry shapes keep the full refresh.
- **Tests**: composition tests branch on `providerOwnedTools` / `legacyHost`; legacy assertions are
  kept unchanged, rc.1 branches assert the rc.1 contract. Built-in description compaction tests are
  skipped on provider-owned hosts, where the feature is unavailable.

## [0.5.1] — 2026-11-01 — request-shape validation unification

### Request-shape fixes

- Treat an empty `candidates` / `names` array as "not provided" in `tool_load`: `{"candidates": [], "names": [...]}` no longer fails with the mutually exclusive error, and neither does the mirrored form. Two empty arrays still fail as a missing input path. Field types are still checked, so a non-array value is not hidden by the tolerance.
- Derive the selection path from key presence instead of truthiness in the live commit path and history replay, so the empty-array rule cannot make a receipt disagree with the fold that consumes it.
- Reject whitespace-only `query`, `names` entries and candidate `ref` values as the empty string they are. A blank query used to succeed with an empty candidate list, which is indistinguishable from "no tool matches"; a blank name used to fail later as `TOOL_UNAVAILABLE`, pointing the model at a deleted tool instead of a malformed field. A whitespace-only `cursor` is rejected the same way at the protocol layer — it used to slip through and fail downstream as `CURSOR_UNAVAILABLE` ("restart from the first page"), misreporting a malformed field as an expired page.
- Report a known field that a view does not accept as "this view does not accept it" before validating its value: `{view:"state", limit:0}` and `{view:"state", limit:3}` no longer give contradictory guidance, `categories` + `category` no longer reads as an unknown field, and an empty `cursor` no longer claims to be a type error.
- Fix in-flight `tool_load` detection on the candidate path. The canonical input carries only `{ref, revision}`, so the guard saw no pending target and answered `TOOL_NOT_LOADED` for a tool that was about to take effect. Pending target names now come from the engine's admitted receipt snapshot, intersected with the journal's still-unsettled calls: the two sides can register out of sync (out-of-order events, restore replays, loads started through other host entries), and the intersection only reports loads both sides still hold in flight — under-reporting falls back to "not loaded", while over-reporting would assert an effect that never happens.
- Derive pending target names from the engine's admission snapshot on the names path too: a `tool_load` the engine rejected wholesale (e.g. `TOOL_UNAVAILABLE`) has no pending receipt, but the canonical input still carries the submitted name strings. The guard no longer describes such a load as "about to take effect" — the correct guidance is "not loaded". Both paths now answer from the same snapshot.

## [0.5.0] — 2026-10-26 — per-tool concise descriptions and lifecycle hardening

### Discovery and settings fixes

- Require a still-admitted same-session operation for new live canonical commits; cancelled, reset and destroyed operations cannot be replayed through the live path. Cold history continues through the dedicated restore path.
- Keep missing trusted-epoch records blocked across repeated assembly and pre-step attempts after an epoch identity divergence; a complete user migration restores the session.
- Protect pending receipt snapshots from mutation and paginate the full category collection instead of truncating it.
- Fix localized settings badge tooltips and preserve the existing settings save and disposal behavior.
- Align composition regressions with live admission, frozen-wire/execute separation and durable epoch barriers; preserve rejection, zero-request and successful-use controls.

### Per-tool concise descriptions (v2)

- Extend reviewed coverage to 28 tool names / 53 exact definition variants, including delegation capabilities, persistent shells, file search/editing, inspection, planning, reminders and terminals.
- Add `compactBuiltinToolOverrides` and individual settings switches. The original five retain their prior defaults under the master switch; newly supported tools default off. Validate dictionary keys and update only the touched setting leaf.
- Freeze the selected set in a bounded v2 bitmask and retain v1 replay with the original templates/variants only. Both master and per-tool changes wait for a new session or successful compaction without remounting.
- Add full-fingerprint, per-tool isolation, v1/v2 recovery, real-host switch/compaction and official-fixture conformance tests. Parameters and execution are unchanged.

### Optional concise built-in descriptions

- Add `compactBuiltinToolDescriptions` (off by default, native only). Reviewed English/Chinese copy covers exact official definition fingerprints for bash, pwsh, workflow, read_image and create_goal; unmatched or customized definitions keep their original text.
- Preserve parameter schemas, tool execution and host permissions. Source identity remains part of the binding identity; displayed digests, receipts, budgets and frozen wire stay consistent.
- Save the volatile toggle without remounting. Adopt it in new sessions or after successful compaction; a small control-entry revision marker restores the current epoch's presentation policy without new storage or custom session events.
- Add portable and real-host/mock-provider regression coverage, including source fixtures checked against Core 0.2.1-rc.3. No blanket compatibility or model-behavior equivalence is claimed.

## [0.4.4] — 2026-10-24 — hot-path performance and lexical search ranking

Performance and search-quality batch merged in PR #21: per-request digest and
advertisement-pass costs cut without observable semantics changes (differential probes against
the previous implementation), and rarity-weighted, synonym-concept-tiered lexical ranking.

- Optimize request-path hot spots without changing observable semantics. Canonical JSON builds its
  output by string concatenation and tracks error paths in place instead of copying a path array at
  every node. Registry binding generation reuses the previous canonical digest when the definition
  instance and its plain serialization are unchanged; the serialization probe still detects in-place
  schema rewrites, so binding-generation semantics are identical. The journal advertisement pass
  skips entries whose recorded advertisement already matches the pass field-for-field (including the
  request id consumed by `TOOL_NOT_ADVERTISED`). Names-drift diagnostics compute differences with
  sets instead of `includes` scans, and the guard's core-name lookups use a prebuilt set. Local
  micro-benchmark (`.probe`, Node 24.13): `bindingsFor` over 200 unchanged bindings drops from
  ~4.3 ms to ~0.8 ms per tools/change; single-schema digest and receipt comparison get ~20% faster.
  All 543 portable unit tests pass unchanged.
- Improve lexical search ranking. Field coverage is now rarity-weighted: document frequencies are
  computed once per index build, so a broad common term (`file`, `list`) no longer contributes the
  same coverage as a precise rare one. Synonym concepts accumulate per matched concept — concepts
  triggered by the tool's own name count at full weight, summary-only hits at half — so
  "manage-everything" summaries can no longer tie and outrank the tool whose name is the intent.
  The controlled synonym table gains ten high-frequency intent groups (delete/move/copy, archive,
  processes, environment variables, logs, time zones, database queries, scheduled tasks), and
  English stemming handles `ies` plurals and doubled-consonant gerunds (`running`→`run`).
  Word-order symmetry ("file files" ≡ "files file") is preserved and regression-tested.
- The native and PTC guard branches share one admission chain (same checks in the same order with
  the same messages and the same runtime-resolution timing); only presentation-specific entry
  admission (`run_code`, entry names) remains branch-local. PTC denial diagnostics now include the
  `visibility` field, aligning host-log payloads with the native branch; model-visible rejection
  text is unchanged.

- Bind pending-budget reservations to every version in their atomic receipt. If any definition was
  removed or revised, stop billing that whole uncommittable batch rather than reserving current bytes
  by tool ID. This prevents oversized replacement schemas borrowing an old reservation and avoids
  blocking an unrelated small load. Keep the pending operation for normal receipt/cancellation handling.
- Immediately reclaim cursors when eligibility changes; unchanged or invalid refreshes keep usable cursors.
- Record the unresolved candidate-TTL boundary: a load accepted before ref expiry can be rejected live
  at final receipt but selected by cold replay. Candidate commit semantics are unchanged in this round.

- Keep tolerated initial-baseline loads outside on-demand schema/tool quotas in pending, selected and
  frozen state. Loading an already-present baseline item no longer consumes the slot intended for a new tool.
- Allow zero-growth reloads and same-wire rebinding after a lower quota is adopted on recovery; genuinely
  new footprint remains rejected and frozen schema conflicts still require successful compaction.
- Make single-item unchecking remove every duplicate of the name, sharing the bulk membership operation
  in both the pure model and the shipped client factory.
- Do not omit skills based on another uncommitted load: an earlier failure/cancellation can otherwise leave
  the later successful selection permanently without guidance. Keep committed-version deduplication,
  schema-reservation deduplication and the actual skill-byte cap.
- Clarify existing cross-category `tool_search(category:"all")` support and avoid recommending a redundant
  load of selected candidates; direct use still requires the schema to be visible in the current request.
  Search admission/ranking is unchanged; generic action-word false positives remain a known limitation.

- Consolidate the current source contract into `plugin/docs/00-current-contract.md`, refresh the
  architecture/business map and verification guide, and separate dated historical specifications,
  review records and host evidence from current behavior without changing frozen acceptance IDs.
- Synchronize both READMEs with native/PTC modes, initial-set exceptions, schema/skill/replay semantics,
  complete-response limits and host-bound test prerequisites. Correct the documented npm environment
  to `npm`, retire unverified account/bootstrap claims, and distinguish historical DOM probes from current GUI acceptance.
- Clarify vulnerability-reporting availability and baseline exceptions; do not advertise an unverified
  GitHub-profile DM channel or describe the repository as never released.
## [0.4.3] — 2026-10-20 — discovery state and disclosure fixes

- Preserve observed native wire key order when deep-copying frozen definitions.
- Fit list/search byte-limited responses incrementally, including full-envelope metadata,
  without first materializing or serializing the entire candidate page.

- Reject same-name schema changes that conflict with the native epoch's frozen definition as
  `COMPACTION_REQUIRED`, before reserving budget. Same-schema rebinding and skill updates remain allowed.
- Recover native disclosure history separately from execution selections, using matched successful load
  receipts and subsequent same-digest headers. Removed or changed definitions remain frozen but not executable;
  inherited history and earlier compacted epochs do not restore disclosure or authority.
- Fold live and replayed load results in canonical result-commit order, retaining call seq for attribution.
  Reverse completion order no longer loses a successful selection or changes it after restart.
- Separate skill delivery/version deduplication from schema-budget deduplication, so frozen schemas no longer
  suppress newly versioned guidance or its explicit skill-byte limit.
- Require tool-specific evidence in search; category vocabulary alone no longer returns office tools for
  unrelated creation queries. Retain bilingual read-file and spreadsheet intent through controlled synonyms.
- Measure list/search byte caps against the complete successful JSON envelope, including paging metadata,
  refs and next actions. Empty results are covered; structured error envelopes are not truncated to fit.
- Clarify that optional PTC SDK rendering still lacks native-style frozen content/order and cross-restart
  SDK freezing. This disclosure gap is not fixed by the native lifecycle changes.

- Release the active-tool budget reservation when a canonical receipt is rejected for not matching the
  expected receipt. Previously the pending operation was closed but kept, so a later unrelated
  `tool_load` could fail with `BUDGET_EXCEEDED` and `tool_list(view:"state")` could report an active
  item with no selected, advertised or frozen entry.
- Normalize an empty-string or `null` candidate `revision` the same way in request validation and in
  canonical receipt folding. A `tool_load` that returned `ok: true` no longer fails later with
  `candidate-revision-mismatch`, leaving the tool silently inactive.
- Make explicit `maxListLimit` and `maxSearchLimit` bound the default page size as well; omitting `limit`
  no longer returns the default 20/5 past a smaller configured cap.
- Return the structured `INCOMPATIBLE_COMPOSITION` error for invalid engine configuration instead of
  throwing a `ReferenceError` from temporal-dead-zone shadowing.
- Do not charge an already-frozen tool a second time when it is loaded again after invalidation; the
  frozen wire is already counted by the active-tool budget.
- Throw `BUDGET_EXCEEDED` from `assertBytes` on overflow instead of `TypeError` caused by parameter
  shadowing.

## [0.4.2] — 2026-10-15 — admit newer DSH Core releases

- Open the DSH Core install constraint from the two tested alpha releases to `>=0.2.1-alpha.1` on
  every `@deepseek-ai/dsh` and `@deepseek-ai/dsh-*` peer, so a newer host release such as
  `0.2.1-alpha.3` is not refused at installation. This changes admission only. `dshReleases` still
  records compatibility evidence solely for `0.2.1-alpha.1` and `0.2.1-alpha.2`.

## [0.4.1] — 2026-10-14 — load lifecycle and PTC disclosure hardening

- Re-read selection state inside the load queue and reject queued work after disposal, session destruction,
  fail-closed transitions or an epoch change. Interleaved canonical receipts no longer bypass active-tool budgets.
- Deep-copy catalog wire before freezing it; host-owned parameter schemas remain mutable and catalog refresh
  can detect their in-place updates without mutating the previous snapshot.
- Rebuild compaction observations from the seq-deduplicated restore stream. A live summary also present in
  the snapshot no longer counts twice; genuinely duplicated summaries still do not reset the epoch.
- PTC discovery projects the public `tools:sdk` section without installing registry restrictions. Only
  adopted baseline names and valid selections enter that text; discovery still sees host-authorized tools.
  The actual branded `llm/stream` request must contain the projected SDK before selections become advertised.
  Old `run_code` headers and successful loads alone never advertise a newly selected tool. Cold restoration
  and identical-wire reloading are covered by isolated real-host composition gates for both SDK languages;
  the program backend and model are declarative fixtures, not production Node/Python workers or a remote model.
- Fold public PTC dispatch start/settlement events only after verifying the own `run_code` parent, child id,
  original arguments and final receipt/error state. Orphaned, rewritten and late settlements cannot activate
  a tool, and unresolved reservations are released when the parent completes.
- Add deduplicated lifecycle name-drift diagnostics and an evidence-inventory-based offline core-list check.
  These do not alter core self-admission or trusted-epoch authorization; automatic host inventory export
  remains unimplemented. Maintenance and activation conditions are documented in `plugin/docs/12-core-tools-maintenance.md`.
- PTC compatibility is off by default. Off: a PTC session bypasses this plugin and keeps the host
  SDK. On: discovery runs inside `run_code`; the three entries and the current preset's initial
  tools are injected into the next `run_code` SDK instead of the model tool list. `run_code` in
  the outbound header is not treated as a composition leak.
- Presentation is per scope. A non-native preset no longer aborts the turn: the host's collapsed
  wire is left intact, and the initial allowlist is the configured list plus tools registered by
  the bound preset. Activation no longer refuses the composition because the deployment default is
  native while a preset presents as `ptc`.
- Settings "Clear filtered" removes every occurrence of a name. Duplicate `alwaysVisible` entries
  are accepted by the schema; removing only the first left the set comparison unchanged, so the
  write was skipped.

## [0.4.0] — 2026-10-14 — settings home rebuild and entry copy

- Rebuild the settings home as a card layout: a header with the design invariants folded behind a
  summary, tinted status banners (saving/saved/failed/read-only/loading), the three-entry reference
  cards, feature settings as `role=switch` toggles (the four reload-triggering ones moved under the
  advanced section, next to the reload warning), and advanced fields behind native collapse. The
  manual initial list gains a toolbar — filter, select/clear filtered as single writes, restore
  default — and collapsible source groups: built-in (the DSH default list), MCP (`mcp__` prefix
  naming), and plugin/third-party, each with a selected/total count and all groups force-expanded
  while filtering. Grouping is name-based because the tool registry records no owning plugin; the
  list states that basis instead of claiming a per-plugin attribution. Save paths, snapshot
  identity, draft survival across section navigation, and every other behaviour contract are
  unchanged. Verified with the unit suite, the real-Loader composition gates, and the real
  React/DOM probe (65 assertions, real Chromium); not exercised inside an installed host GUI, and
  not installed or released by this entry.
- Sharpen the three entries' model-facing descriptions to state their actual bounds: paged
  name-only browsing for `tool_list`, candidate-card search within one controlled category for
  `tool_search`, and load by exact name or version-bound ref with no unload for `tool_load`.
  Copy only; entry behaviour is unchanged.

## [0.3.1] — 2026-10-13 — activation lifetime, home completion, and runtime hardening

- Release owned discovery runtimes through the plugin's Cordis effect on unload. Invalidate only the
  old activation's pending assembly, restoration and pre-step waits with an explicit `STATE_NOT_READY`
  error, preventing the tested unsent requests from carrying unloaded schemas; a restarted activation
  remains usable. Add six real-fiber regression gates and five portable activation-lifetime tests,
  including abort-listener cleanup. Already-sent requests are not recalled; this is not full browser
  HMR or production-installation acceptance.

- Fix the active discovery badge's foreground/background contrast and count only registered catalog
  rows in the home status strip. Keep unsaved JSON editor drafts across settings-section navigation
  within the same plugin activation; a changed saved field resets its own draft.
- Clarify the README and home copy: default core/preset tools already disclose full schemas on the
  first request; only other tools wait for explicit selection and next-turn disclosure.

- Freeze initial/baseline tool wire and its first-disclosed order within an epoch, including own-only
  cold recovery. Header observations supply bytes only, never tool selection or authorization; successful
  compaction releases the snapshot. Later baseline additions append after already-disclosed tools.
- Respect the epoch snapshot of `initialToolsEnabled` in core-tool self-admission. Disabling manual
  injection no longer lets a guessed core name silently re-enable it; ordinary `tool_load` remains available.
- Forward `pendingLoad` to the execution-state reducer so an in-flight load is reported as
  `TOOL_NOT_ADVERTISED`, not incorrectly as never loaded.
- Complete the settings tab: expose idempotent-load and exact-list switches, language selection,
  validated JSON budget/category editors, and read-only framework retention. Show actual defaults when
  the manual list is omitted; block writes during loading, read-only state or an in-flight save.
  Restore-default is unavailable without schema metadata and skips unchanged writes.
- Add real-host regression gates and expand the real React/DOM probe; its persistence channel is a
  controlled fixture, not the active user's configuration. These changes are uninstalled and unreleased;
  independent security-boundary approval remains a separate gate.
- Observability-only fixes (no behaviour change): fail-closed projections whose engine never reached
  `ready` now log like the other fail-closed classes; restore-replay compaction settlements log the
  same anomalies the live path logs; `restore:folded` reports the per-reason distribution of rejected
  pairs; the self-admission view failure and the pending-refresh failure are logged with session
  context instead of silently swallowed.
- Redesign the plugin's GUI home: the settings surface moves from a plugins-tab page to its own
  top-level settings section (Settings → Tool discovery, a `settings.section` contribution), laid out
  as a status strip, three-entry reference cards, feature switches, the manual initial list, and
  advanced fields. Behaviour, the native config surface, and the save paths are unchanged; there is
  still no rendered-DOM acceptance.
- Re-lay the README pair on the dsh-subusage structure (pain-point table, quick start, technical
  half) without changing any factual claim, and refresh the docs status bookkeeping: `05` now carries
  a dated current test baseline and the npm-published versions, and the docs index status table
  splits npm publishing from DSH STORE listing.

## [0.3.0] — 2026-10-10 — DSH STORE contract and `0.2.1-alpha.2` installability

Source version **`0.3.0`**. The three discovery entries, the frozen protocol, and the tool-card surface
are unchanged; this release makes the declared install and compatibility contract explicit, adapts the
composition harness to the current host, and moves the interface-language probe out of the domain
kernel so the kernel no longer owns any I/O.

Published to npm from tag `v0.3.0` by the Trusted Publisher workflow (GitHub Actions run
`38074858965`); npm recorded SLSA provenance for the tarball.

- `dsh.compatibility.dshReleases` now declares each release of the official window explicitly:
  `0.2.1-alpha.1` **compatible** (the release baseline) and `0.2.1-alpha.2` **compatible** (full
  suite green on that host), with `0.2.0-rc.2` **unknown**. A version range alone is never treated
  as compatibility evidence.
- `peerDependencies` widen from the exact `0.2.1-alpha.1` to `0.2.1-alpha.1 || 0.2.1-alpha.2`.
  Before this release `0.2.2` was **refused** by the DSH CLI on `0.2.1-alpha.2`
  (`incompatible-version`); `0.3.0` installs there.
- The composition harness now wires the host's real fork seam through a single `forkServices()` /
  `startFork()` pair. `0.2.1-alpha.2` made `workingDirectory` a hard dependency of
  `@deepseek-ai/dsh-subagent` — so mounting only `subagents` + `dsh-subagent-fork-in-process` left
  the service pending — and replaced `subagents.start()` with `startActivation()`.
- That release also releases an idle local-fork subagent once its turn settles, so the three
  real-fork gates take their evidence differently: `SE3` uses a new mock-provider **response gate**
  (`holdNextResponse`) to pin the subagent's active window, and `TF1` / `L03` observe the runtime
  rebuilt from that session's own durable record. All **137 composition + 401 unit** tests pass on
  the current host, and no property was loosened — "an inherited prefix pair never folds into the
  child" is still pinned by exact `selected` / `operationId` / `rejected` assertions.
- `plugin/domain/host-locale.mjs` no longer owns any I/O: it imports neither `node:fs` nor
  `process.env`. The adapter resolves the path through the host's `@deepseek-ai/dsh-home-paths` and
  injects the reader, a new `locale` config field pins the language so the file is not read at all,
  and the previously untested module now has unit coverage built on injected readers. This removes
  the **credentials** permission signal that DSH STORE's automatic fixed-source review reported for
  code that never touches a credential; the signals that remain (`files`, and the `zod` runtime
  dependency) are real capabilities, and both are disclosed in the README.
- The README pair now carries an explicit **Permissions and external dependencies** table (file
  reads/writes, session data, network, commands, credentials, logging) as the listing contract
  requires; unit suite is 401 test cases (was 375).
- The one-time Profile record for install / start / uninstall / recovery, the per-version matrix, its
  evidence, and the DSH STORE automatic-review mirror (selector, bounds, permission signals, and the
  deterministic reasons that remain) are recorded in
  [`plugin/docs/10-store-compatibility.md`](plugin/docs/10-store-compatibility.md).
- A code-review round — three independent read-only reviews plus a mirror of DSH STORE's own
  fixed-source rules — closed two fail-closed gaps in `journal`'s restore terminal exits, an O(L²)
  query-term grouping in `search`, a `pending` leak in `engine.destroySession`, and the
  interface-language probe's wrong assumption that `desktop-locale.json` is keyed by a `desktop`
  field rather than by **profile name** (it now prefers the host's own `locale.preference`). It also
  fixed the CI gate that made the composition and quality jobs unreachable. Findings, the fixed
  items with the gate that pins each one, and the four items deliberately left for a product
  decision are in [`plugin/docs/11-code-review-findings.md`](plugin/docs/11-code-review-findings.md).
- The open question "can a user narrow down the core tools?" is answered with a **switch that is off
  by default** (`respectAlwaysVisible`). Off keeps today's behaviour — DSH core tools the current
  scope actually offers are auto-enrolled and need no load. On makes the configured list the
  *ceiling*: an omitted core tool has to be loaded like any other, and the guard no longer admits it
  without disclosure. Both behaviours are wanted, so the deployment picks; being refused is not a
  deadlock because an omitted core tool is **not in the protected baseline** — one ordinary
  `tool_load` admits it on the next request (`tolerantLoadProtected` covers a different case:
  re-loading a tool that is already resident).
- Fixed a real configuration bug found while wiring that switch: `validateConfig` returns a **new
  literal**, and three declared fields were missing from it — `tolerantLoadProtected`, `locale`, and
  `respectAlwaysVisible`. Turning tolerant load off, or pinning a locale, had silently done nothing.
  A new portable gate (`plugin/tests/unit/config-passthrough.test.mjs`) now compares every field
  declared in `config.mjs` against that literal.
- `tool_list`'s `loaded` view now paginates exactly like `available` (it used to discard the
  validated `limit`/`cursor` and hard-code `truncated: false`, so `limit: 2` could return 30 names
  while claiming that was everything), and `view: "state"` is now subject to `maxListResultBytes` —
  it fails with `BUDGET_EXCEEDED` instead of silently returning an oversized body.
- The README pair documents the new switch, a starting budget profile for bounding prompt growth
  (guard-rail values vs interaction bounds), and scopes the deployment promise to a single user on a
  single profile.
- The README pair now opens with an **original title banner** (`assets/title.jpg`), npm / license /
  DSH badges, and English↔中文 cross-links (the English README had none). `assets/` sits outside
  the manifest `files` whitelist, so the banner renders on the GitHub page only — never in the npm
  package or the STORE review surface.
- `dsh.compatibility` now declares `node` explicitly (`^22.19.0 || >=24.0.0`, mirroring `engines`),
  so the declared Node range is stated in the same `dsh` namespace the STORE reads, not only in
  `engines`.
- Documentation counts were re-pinned to a full re-run on the current tree (137 composition +
  401 unit, 2026-10-11): the README pair, the `0.2.1-alpha.2` matrix row (whose “本次实测” still
  carried the 0.2.1-era 133 + 375 counts), and the §5 conclusion. The matrix now also states the
  **OS and Profile scope** of the one-time Profile acceptance (Windows, DSH NEXT Desktop; macOS /
  Linux and other host shapes untested), and §4 gained a per-version comparison against the
  STORE's four `dshOperations`: `install` / `start` / `uninstall` have records on
  `0.2.1-alpha.2` × `0.3.0`; `rollback` is **unknown** (only the failed-install recovery path has
  evidence); `0.2.1-alpha.1` has no one-time Profile operations — its `compatible` entry is test
  evidence, not operation evidence.
- SECURITY.md no longer claims `0.2.1-alpha.1` is the only reviewed version: both alpha releases
  are named, with a pointer to the per-version matrix.
- A third read-only review (GLM-5.3 Flash) confirmed the switch chain, the three bug fixes, and the
  host-fact assertions, and caught one promise the code did not keep: pinning `locale` to `zh`/`en`
  still read the profile patch (only the desktop-locale file was skipped). `localeSourcesOf` now
  short-circuits to empty sources when the language is pinned — both reads skipped as documented —
  pinned by a new adapter-level gate (`plugin/tests/unit/locale-sources.test.mjs`, five cases; the
  pinned case fails against the pre-fix behavior).

Nothing here is a product-acceptance statement, and no real Profile was installed into or restarted.

## [0.2.2] — 2026-10-09 — trusted npm publishing

Source version **`0.2.2`**. This release adds a gated npm publication path; it makes no runtime plugin
behavior changes. Version `0.2.1` was the one-time npm bootstrap publication. GitHub Actions used the
Trusted Publisher for repository `KouzakiUmi/dsh-tool-discovery` and workflow `ci.yml` to publish
`0.2.2` from tag `v0.2.2`; the npm publish job succeeded after the required CI checks passed, and
npm recorded provenance in the Sigstore transparency log.

### Changed — npm distribution

- Added `publish-npm` to the CI workflow. It runs only for matching stable `v<version>` tags after
  portable unit tests and repository checks succeed.
- Scoped `id-token: write` to the npm publish job. The publish step uses npm Trusted Publishing over
  OIDC and generates provenance; no long-lived npm write token is stored in GitHub.
- Added matching tag and manifest version validation. Pre-release tags are excluded from npm publishing.
- Kept the existing commit-derived GitHub Release asset flow for DSH profile installs.
- Verified the first automated release through GitHub Actions run `37925256780` and Sigstore log
  entry `3163619718`.

## [0.2.1] — 2026-10-09 — runtime verification & load tolerance

Source version **`0.2.1`** (bumped from `0.2.0-functional.7` in `package.json`). This version was first published to npm on 2026-10-09 as a one-time maintainer-authenticated bootstrap; the automated Trusted Publisher flow is described in `0.2.2` above.

### Added & Changed — runtime mounted tool verification & load tolerance

- **Runtime mounted tool verification (Scheme 1)**:
  - Dynamically inspects the current agent scope view (`ctx.tools.view(agentScope).visible`) and registration layers (`scopeMountedToolNamesOf`).
  - Introspects and automatically reconciles officially installed core tools (`CORE_TOOL_NAMES`) into the resident baseline even if historical user profile configurations omitted newly injected dynamic tools (e.g. `subagent`, `subagent_fork`, `list_agents`, `workflow`, `exit_plan_mode`).
  - Added synchronous guard dynamic introspection fallback in `plugin/adapters/dsh/guard.mjs`: verified official core tools present in the current agent scope are permitted and auto-enrolled into `alwaysNameSet`, eliminating `TOOL_NOT_LOADED` errors.
- **Idempotent load tolerance for resident tools (Scheme 2)**:
  - Introduced configuration option `tolerantLoadProtected` (default `true`) in `plugin/adapters/dsh/config.mjs`.
  - When enabled, `engine.handleLoad` permits loading tools present in the resident baseline (`alwaysNames`) idempotently without throwing `protectedNotLoadable` (`INVALID_ARGS`), eliminating deadlocks when LLMs attempt to load already-resident tools after encountering perception errors.
  - Hard protection for control entry points (`tool_list`, `tool_search`, `tool_load`) and framework-reserved tools (`final_answer`) remains strictly enforced and non-loadable.
- **Upstream core tool baseline sync**:
  - Reconciled `CORE_TOOL_NAMES` in `plugin/domain/core-tools.mjs` with upstream official presets (`@deepseek-ai/dsh-web-app/presets/standard.patch.yml`) and core packages, expanding the baseline to 37 tools.
- **Test coverage**:
  - Added `plugin/tests/unit/load-tolerance.test.mjs` covering idempotent loading, strict opt-out behavior, and immutable control protection (`LT1`–`LT3`).
  - Added `plugin/tests/composition/gate-runtime-verification.test.mjs` covering scope dynamic introspection, core tool auto-enrollment, non-core tool confinement, and guard dynamic fallback (`RV1`–`RV3`).
  - Total test suite expanded to 508 passing tests across 48 test files (375 unit + 133 composition).

## [0.2.0-functional.7] — 2026-10-08 — optional feature settings

Source version **`0.2.0-functional.7`** (bumped from `0.2.0-functional.6` in `package.json`). **The
package is not published to npm** — `private` is unchanged — and this round performs no profile
install, GUI reload or application restart. Whether this change set has been committed, merged or
released is decided by `main` and by whether a `build-<sha>` release exists whose tarball manifest
carries this version — **not by this entry**, which describes the source as prepared and claims no
publication.

The distribution channel is unchanged and is **not npm**: a green `main` run packs the tree, uploads
`dsh-tool-discovery.tgz` and publishes it on a commit-derived `build-<sha>` release named
`v<version> · <sha>`. Bumping the manifest changes the release *name*, never the tag — the
`build-80216ba3effa` release (`v0.2.0-functional.6 · 80216ba3effa`, target commit `80216ba…`) keeps
its identity. At the time of writing (2026-10-08) no release carried `0.2.0-functional.7`; if one
does now, this entry does not need to change, because the release name and the manifest inside the
tarball — not this text — say which version a build contains. The install/update wording lives in the
[README.en.md](README.en.md#install-and-update) (English) /
[README](README.md#安装与更新) (Chinese); this round ran none of those commands.

### Changed — optional feature settings

- The existing native settings tab is now **Tool discovery**, with four feature switches: manual initial tool injection (on by default), current-preset tool retention (on by default), strict trusted-epoch verification (off by default), and applying strict epochs to runtime-owned subagents (off by default, effective only with the main strict switch).
- Fixed false unavailable labels: the settings catalog now reads application-wide registration layers, including preloaded presets before any session exists, instead of global view plus active runtime catalogs. Missing registrations are distinguished from unconfirmed/incomplete directory data; neither claims execution failure.
- `alwaysAllowPresetTools` snapshots only the exact preset revision bound to the current agent, intersected with native visibility. It applies at the same new-session/successful-compaction boundary and does not bypass native restrictions, eligibility, or grant other presets' tools. Real Loader regressions cover pre-session registration, unloading, scope restrictions, opt-out/load-use, strict persistence and volatile updates.
- Default mode uses a per-epoch configuration snapshot without accessing the trusted-epoch store. Existing sessions are not blocked solely for missing durable records or storageDomain; outbound headers never grant initial-tool authorization. Strict mode remains opt-in and preserves durable-write barriers and user `/compact` migration requirements.
- Legacy runtime-owned subagents no longer require user `/compact` for missing epoch records by default, even when main sessions opt into strict verification. Child identity comes from live Agent registry ownership, not header/meta labels or durable lineage. The separate `requireTrustedEpochForSubagents` opt-in uses the ordinary Loader remount; eligibility, canonical receipt and native permission checks remain enforced. Real mock-provider/SDK tests cover owned resume, non-empty seeded fork, strict toggles and the main/child option matrix.
- Initial injection changes are volatile and apply only at a new session or successful compaction. The strict switch uses the ordinary Loader remount lifecycle, so turning it off can recover a missing-record session without compaction. Tool qualification, receipt and corrupt-history checks are not optional.
- The pre-step barrier retires the unsent-projection refresh callback before send, including when consecutive requests do not emit a changed header. Later compaction cannot mutate an already-sent tools array.
- Regression coverage includes real Loader switch updates, legacy history, unavailable storage, initial injection disabled with successful load/use, and rejection of unloaded tools. Browser/GUI rendering and deployment are not claimed.

### Not re-fixed by this version

The failed-load-settlement and `tool_list {}` default-navigation fix is **already merged and already
released**: it landed on `main` as **PR #10** (branch commit `3e79537`, merge commit `80216ba…`) and
is carried by the published `build-80216ba3effa` asset. It is kept below as the source record of that
round and is **not** a new fix of `0.2.0-functional.7`. The same holds for the one-command-set /
`scripts/check-repo.mjs` / temp-residue / stale-path work in `fc015b8`, and for the product fixes in
the rest of that section — all of them are already in the `main` line the
`build-80216ba3effa` asset was built from. Only the optional-feature-settings group above is new
source in this version.

### Verification boundary

- Re-run against the `0.2.0-functional.7` tree, with its exit code: `npm run test:all` → **exit 0**,
  unit **372 pass / 0 fail / 0 skip** and composition **130 pass / 0 fail / 0 skip** over the real
  DSH Core `0.2.1-alpha.1` composition (log `.probe/release-functional7-tests-20261008.log`).
- Documentation checks on the same snapshot: `npm run check` → exit **0** (package identity and 16
  published files, all relative links resolving; log
  `.probe/release-functional7-check-20261008.log`); `git diff --check` → exit **0**. Relative-link
  totals drift with documentation edits, so no count is quoted here.
- These are runs on the working tree by the change's own side, **not** independent evidence and not
  whole-feature acceptance. The bounded non-author cross-review is recorded below.
- Release metadata for the **already-published** `build-80216ba3effa` was read with `gh release
  view` (tag, target commit, asset name, size and sha256 digest). No asset was downloaded, unpacked,
  installed or reloaded, and at the time of writing **no `0.2.0-functional.7` artifact existed** — a
  future artifact's digest and payload can only be checked once a release for it has run.
- **Not claimed:** browser/DOM rendering, external real-provider wire, deployment or installation
  state, whole-feature acceptance, and any token, context or latency saving. The feature stays
  **WIP / not product-accepted**.

### Independent cross-review — bounded (2026-10-08)

This round changes the source of the configuration baseline, current-preset retention and the scope
of the strict checks, so by [`CONTRIBUTING.md`](CONTRIBUTING.md) it **cannot be signed off by its
author**. Two **non-author** reviews were completed against the six-item scope proposed in the
handoff document; both are private audit reports and are cited here as inline code only:

- `plugin/audits/release-security-pro-20261008.md` — reviewer **MiMo-V2.6-Pro**
  (`release-security-pro-20261008`): **six items passed with bounded scope**; independent re-run of
  `npm run test:all` (**502** = 372 unit + 130 composition, 0 fail / 0 skip) plus four self-built
  probe groups (**30** assertions, with positive controls) and a read-only check against the real
  installed SDK. Three non-blocking observations, no blocking defect.
- `plugin/audits/release-security-grok-20261008.md` — reviewer **Grok4.6**
  (`release-security-grok-20261008`): the same six items **passed in their specific dimensions**,
  with nine self-built unit counterexamples, six self-built composition counterexamples, and the
  related suites re-run (49 unit / 17 composition). Two residual observations that are not current
  execution bypasses.
- The maintainer checked that both reports' **nine production-file SHA256 anchors** match the current
  tree, and re-ran the four MiMo probes and the Grok nine/six counterexamples: **all exit 0**.

The six items are: registration catalog partial/unknown is not reported as execution-unavailable;
preset retention comes only from the exact bound revision intersected with native visibility;
adoption happens only at an epoch boundary and an already-sent tools array is never rewritten; child
exemption requires live runtime ownership; the main/sub switch AND relationship, real Loader
remount, bad-history / canonical-receipt / native-deny checks are preserved; and guard/projection
switching between the two modes introduces no fail-open and no rewrite of the sent array.

**Non-defect observations left for later work (no product change in this round):** the
`initialSelectionView` input contract is the normalised meta (matching the client `readMeta` output)
rather than raw `schema.meta`, and it has **no production caller** — so it is not a product bug; the
`unknown` row's `available: false` field semantics deserve unification; `presetToolNamesOf` has no
`try/catch` around `tools.view()` (fail-closed in direction, but ungraceful); and
`isRuntimeSubagent` relies on the SDK returning the same agent object from `list()` / `roots()`.
The peer stays pinned at `0.2.1-alpha.1`.

**Explicitly not covered by either review, and retained as uncovered:** browser DOM/visual
rendering, external real-provider wire, cross-process subagent ownership, in-place re-parenting
during a session, the private quality dataset, online installation, and full product acceptance.
Grok's `CX-C6` manufactured its own history rather than driving a real cold restore; the real
cold-restore plus default-mode bad-history case is covered by MiMo probe 3.

**Scope discipline:** these bounded cross-reviews do **not** sign off anything else. The
`[Unreleased]` stability/retrieval round below and the residual review debts recorded in
`plugin/docs/05-current-status.md` §5 remain unsigned, and this repository's distribution channel is
a **source build artifact** — so the uncovered list above is retained as-is and is **not** turned
into a product-acceptance gate this round.

## [Unreleased] — runtime stability and retrieval quality (source record; already merged before `0.2.0-functional.7`)

This section is kept as the record of that round, not as pending work. Everything below is already
on `main`: the failed-load-settlement and default-navigation fix as PR #10 (branch commit `3e79537`,
merge commit `80216ba…`), and before it the workflow and product fixes in `fc015b8` and its
predecessors. The optional-feature-settings group that used to sit here has moved up to
`[0.2.0-functional.7]`, because that is the only part of this section whose source is still
uncommitted in the working tree. The source version at the time this round was written was
`0.2.0-functional.6` (not bumped then). **The package is not published to npm** (`private` is
unchanged), and no round here performs an install, GUI reload or application restart. Nothing in
this section is a product-acceptance claim: see
[`plugin/docs/05-current-status.md`](plugin/docs/05-current-status.md) for the authoritative
per-item status.

### Fixed — failed load settlement and default navigation

- A `tool_load` body could reserve budget, then cancellation or a post-policy block replaced
  its result with plain error text. The canonical result removed the journal's live call but
  bypassed `applyCanonicalPair`, leaving an orphan pending reservation. The journal now cancels
  **only the matched operation** when its terminal result cannot be parsed as the protocol
  envelope. Selected tools, advertisement/frozen caches and unrelated pending calls are unchanged;
  successful results still go through receipt verification. No broad `turn/end` cancellation added.
- `tool_list {}` now returns category navigation. Omitting `view` **with** `category` still means
  `available`, preserving existing calls. Explicit `available` / `loaded` still require `category`;
  null/empty values and unknown fields are not made valid. Both language descriptions and the
  protocol specification agree with this conditional default.
- Regression tests include pre-fix RED evidence, plain/rewritten error results, success positive
  control, unrelated/duplicate/late results, unchanged selection/disclosure state, and real Loader
  post-policy rejection and user cancellation after the body. Mock provider recordings are not
  external provider wire or GUI cancellation acceptance.

### Changed — developer workflow and documentation

No product source behaviour changes in this group.

- **One command set.** `npm test`, `npm run test:composition`, `npm run test:all`, `npm run check`,
  `npm run check:quality`, `npm run clean`. `test:composition` now runs the glob
  `plugin/tests/composition/gate-*.test.mjs` instead of a 14-file list that had to be kept in sync
  by hand in `package.json` **and** `ci.yml`; a new gate file is picked up with no other edit.
- **`scripts/check-repo.mjs`** holds the identity and documentation gates that used to be inline
  shell in `ci.yml` (name match with `cordis.patch.yml`, private package, no vendor scope, no stale
  former-name references, README pair, relative-link resolution, unmeasured-saving claims). CI calls
  the same script, so the two jobs `identity` and `docs` collapse into one `repo-checks` job and the
  checks run locally. The manual composition CI job now calls `npm run test:composition`.
- **`ci.yml`**: the release-asset job runs for `main` only; the hard-coded development branch name
  `fix/discovery-functionality` is gone.
- **Composition temp files no longer accumulate.** `contracts/harness.mjs` removes every temp root a
  test process created when that process exits (`DSH_KEEP_TMP=1` keeps them). A cleanup that ran
  before host-side asynchronous persistence finished used to leave directories behind; the
  exit-time pass covers that. `plugin/fixtures/tmp/` had grown to 185 directories. `npm run clean`
  clears leftovers (`--all` also removes `.functional-dist/`).
- **Stale `progressive-v2/` paths** in source comments, usage lines and recorded `command` strings
  now say `plugin/`. The migration notes in `CONTRIBUTING.md`, `.gitignore` and `plugin/docs/` keep
  the old name on purpose, because they describe the migration.
- **Docs aligned.** [`plugin/docs/05-current-status.md`](plugin/docs/05-current-status.md) is rewritten
  as a current snapshot (conclusions, numbers, open items) instead of a layered per-round narrative:
  stale counts (unit 160, composition 42) are replaced by a dated re-run, and the per-round detail
  stays in this changelog, in `08` and in the private evidence. `plugin/docs/README.md` §2.1/§5,
  both READMEs, `plugin/README.md` and `CONTRIBUTING.md` use the npm scripts and no longer hard-code
  counts or say which suites "depend on the branch".

### Fixed — functional

- **The restore buffer is never released for a new session.** `journal.mjs` buffered every
  `session/event` — including each `request/header`, whose payload carries the full outbound tools
  array — and the buffer is bounded **by time, not by size**. It was only closed on the `restore()`
  success path or on `dispose()`, but `ensureRuntime` takes the bootstrap branch for **every**
  session with `seq === 0`, and that branch never reads a snapshot. The result was unbounded growth
  for the whole session lifetime, into an array nothing ever reads again. `stopBuffering()` is now
  explicit and idempotent on the bootstrap branch, on fail-closed and on dispose, and the file-header
  comment no longer implies a size cap. `MAX_BUFFERED_EVENTS` bounds a *different* buffer (the
  pre-runtime one) and never bounded this one.
- **Any unrelated tool registration invalidated every live candidate ref and list cursor.** The host
  broadcasts `tools/change` for a register / dispose / restrict in **any** scope, and
  `refreshCatalog` ran for every live session on every broadcast with an unconditional
  `eligibilityGeneration += 1` plus `dropForEligibility` — so one unrelated plugin registering a tool
  forced the model to redo its search. `refreshCatalog` is now **content-aware**: an order-sensitive
  identity fingerprint over exactly the fields `buildEntry` derives identity from is compared first,
  and an unchanged catalog returns without rebuilding, without bumping the generation and without
  dropping refs. Real changes keep the original path. The fingerprint includes the **derived
  categories** and the **skill text**, because those decide `orderDigestByView` and
  `searchDocumentId`. `orderDigestByView` also gained the missing **`available:all`** entry — without
  it, the most-used browsing view bound a constant cursor digest that no catalog change could kill.
  `engine.handleList`'s available view now reuses `catalog.orderedNamesFor`, so the paged order and
  the cursor digest cannot diverge.
- **`engine.cancelOperation` had no production caller**, so a `tool_load` whose turn never produced a
  canonical `tool/result` held its budget reservation for the rest of the session. It is now called
  from `abandonLiveCalls()` on the terminal discard paths. `settleCompactionEnd` deliberately does not
  call it: the following `resetCacheEpoch` already drops that session's pending entries.
- **Chinese search mostly returned nothing.** Entry documents were tokenised from the English
  controlled category ids plus (in practice) English summaries, so a Chinese query only ever matched
  through the controlled synonym table — a measured `读取文件内容` returned **0** candidates. Each
  entry's category field now also carries the category title and capability summary in **every**
  supported locale, so one language-neutral index serves both query languages.
- **Synonym evidence outranked direct name evidence**, so `read file contents` ranked `grep` above
  `read_file`. Synonym credit is now halved **only** when a document's name matched zero query terms;
  documents whose name already matched keep the previous weight, so no existing ordering moved.
- **A candidate dropped by the result byte budget still left its ref in the store.** Refs are now
  minted after the budget decision, with an equal-length placeholder so byte accounting and truncation
  boundaries are unchanged.
- **`tool_load` candidate `revision` is now genuinely optional end to end.** The behaviour already
  existed in `engine` / `state`; the model-visible description, the JSDoc types, `docs/01 §5.4` and
  `docs/02` were still describing it as required, and the wire contract accepted "absent" only as an
  **absent key** — `null` and `""`, which models routinely emit for optional fields, were rejected.
  All three spellings now mean "take the version the ref is bound to", while numbers, objects, arrays
  and booleans stay `INVALID_ARGS`. The key is **dropped** rather than passed through, because the
  engine reads `item.revision ?? rec.revision` and `??` does not catch `""`.
- **Two wrong-text defects**: `ENGINE_DISPOSED` was looked up under `error` although the key is
  top-level, so every post-`dispose()` guard rejection carried `reason: undefined`; and
  `toDomainError` fell back to English while the `DomainError` constructor fell back to the bound
  interface language, so one failure could mix languages.

### Changed — two pre-existing tests

`load.test.mjs` ("目录代次变化后旧 ref 失效") and `review-fixes.test.mjs` (R04) each triggered their
subject by refreshing with a byte-identical binding set, relying on the unconditional generation bump.
They now trigger it with a genuinely different catalog (an added tool; a changed wire). Each new
expectation matches its test name more closely than the old one did; the R04 invariant it protected
(monotonic counter, no wall clock, distinct generations under a frozen clock) is unchanged.

### Verification boundary

Commands run on this branch, with the numbers from those runs:

- `node --test plugin/tests/unit/*.test.mjs` → **349 pass / 0 fail / 0 skipped**, exit 0 (was 308
  before this round; +41 from four new files).
- `npm run test:composition` → **108 pass / 0 fail / 0 skipped**, exit 0, across **14** host
  composition files against the real DSH Core `0.2.1-alpha.1` composition on the default install root.
- `node plugin/quality/validate.mjs` → **20 PASS / 1 FAIL**, exit 1 — the **pre-existing** category
  eligibility failure (held-out H037 ×2, H044 ×1), unchanged by this round and not whitened.
- Document relative links: 16 files, 0 dangling.

### Not fixed, and why

- **A `tool_load` cancelled mid-turn still holds its reservation.** A cancelled turn produces no
  canonical `tool/result`, so the journal never observes that call again. The only abort-adjacent event
  with evidence in-repo is `turn/end`, and `plugin/contracts/gate-runtime-contract.mjs` shows only that
  it is recorded on a **normal** completion — it does not establish that it cannot race a late
  `tool/result`. Cancelling there risks discarding a legitimate late fold (leaving the tool stuck at
  `TOOL_NOT_ADVERTISED`), which is worse than the leak, so this was left alone rather than guessed.
  What is needed: a host-verified statement of the `turn/end` → `tool/result` ordering on the abort
  path. The fix is then one `turn/end` branch calling `abandonLiveCalls()`.
- **The skill capability is still not wired.** `registry.mjs` passes `skill: null` unconditionally, so
  every `tool_load` returns `skills: []`, `skillRevision` is always `none`, and `skills.mjs` is dead
  code in the only shipped adapter — while `docs/01 §1.2` lists it as one of six product capabilities.
  That is a product decision (wire it, or take it out of the capability list), not a bug fix.
- **`tool_list` with no arguments still fails.** `view` defaults to `available`, and available /
  loaded require a `category`, so the model's most natural first call lands on `INVALID_ARGS`.
- `STALE_CANDIDATE` is largely unreachable (a definition change bumps the generation and kills the ref
  first, yielding `CANDIDATE_UNAVAILABLE`); pre-existing semantics, not introduced here.
- Not touched: dead exports, the uncleaned `registry` generation / last-seen / binding-state maps,
  and the double locale accessors in `engine.mjs`. (The `docs/01 §1.3` inverted-index wording named
  here when this entry was written has since been aligned in the follow-up
  `docs/align-stale-wording` branch, together with the two duplicate `SYNONYM_GROUPS` triggers.)

### Review required

This round changes the eligibility-generation invalidation surface and the load / unload state machine
in `plugin/domain/`, so by the rule in [`CONTRIBUTING.md`](CONTRIBUTING.md) it **cannot be signed off
by its author**. A non-author review should concentrate on two judgements: whether the identity
fingerprint's field set matches exactly what downstream consumers read, and whether skipping session
invalidation on the fast path is always safe.

## [0.2.0-functional.6] — release preparation: restore settlement, TE-R strengthening, and the pending-settlement gates

Source version `0.2.0-functional.6`. **The package is not published to npm**, and this round performs
no install, GUI reload or application restart. A GitHub Release asset is built automatically by the
`publish` job on a green `main` run (`build-<sha>` tags, named `v<version> · <sha>`); **this entry is
written before that release runs and does not claim it has already happened.** No semantic tag is
created for this version: the tag-triggered job runs host-bound unit files and cannot complete on a
hosted runner.

> **Outcome, added 2026-10-08:** that run has since happened. `build-80216ba3effa`
> (`v0.2.0-functional.6 · 80216ba3effa`, target commit `80216ba…`, asset `dsh-tool-discovery.tgz`) is
> the newest published build at the time of writing. Earlier `main` commits on the same unbumped
> `version` had already produced further `build-*` releases (`build-fc015b8fa8a1`, …), which is why a
> `build-*` tag — not the release name — identifies a build. The paragraph above is kept as it was
> written; the entry below is still not an acceptance statement.

### What this version carries

Earlier entries are consolidated rather than rewritten. `0.2.0-functional.5` **is already published
as a GitHub build release** (`v0.2.0-functional.5 · 1049d47f920d`, tag `build-1049d47f920d`, commit
`1049d47f920d…`); the two `[Unreleased …]` sections **after** it were workspace work that had not been
released and are carried into this version for the first time. Those sections are kept exactly as
written — they remain the record of that moment.

- **Restore settlement (F3), two mechanisms.** A `load()` / `begin()` superseded by a later live
  user `/compact` no longer returns `PENDING` / `null` and have it adjudicated as a failure with a
  `null` attribution; and the bootstrap qualification decision and the start of the initial record now
  happen in **one synchronous block**, removing a microtask window in which a real manual migration
  could be reverted to `initial` plus the then-current configuration. No ledger API, state, reason
  or timeout was added.
- **TE-R gates strengthened** after a non-author review: a real restart is pinned, the
  scope-resolution precondition and the rejection code are asserted, and a silently skippable release
  probe was removed.
- **Pending-settlement gates (TS1 / TS2)** — one new real-host composition file with two cases, on a
  real Loader, adapter, runtime / journal / ledger, agent and user `/compact`; no `createLifecycle`
  fake and no mock `apply`. `TS1` pins the **own-segment-empty bootstrap** post-begin adjudication
  (its only injection is a `table().put` barrier); `TS2` pins the **legacy cold-restore** entry (a
  gate **before** the real `facility.open()`, a `put` barrier after the domain opens, and a read-only
  pass-by on `ledger.load` returning the same original promise). Cross-checked on private copies:
  rolling back the post-begin adjudication turns **TS1 red / TS2 green**; rolling back the legacy
  entry to its pre-F3 shape (a single `load()`, a single adjudication) turns **TS2 red / TS1 green**.
- **`TE-U19`**, one portable unit case pinning the record-key contract: the key comes from the
  identity frozen at record construction, a late-resolving old write does not overwrite the runtime
  `identity` / `names`, and a cold restore aligned to the newest identity reads that record. It makes
  no claim about the real SDK's internal commit / enqueue timing, and does not assert that the old
  write can never land.

### Verification boundary

- `npm test` → **296 pass / 0 fail / 0 skipped**; `npm run test:composition` → **108 pass / 0 fail /
  0 skipped** across **14** host-composition files, against the real DSH Core `0.2.1-alpha.1`
  composition. Earlier rounds' recorded numbers stand as written and are **not** added to these.
- Fingerprints: gate `DD691EBA…`, unit `8D37D411…`; ledger `228ADEC7…`, `lifecycle.mjs` `68AFA230…`,
  earlier settlement unit `D2451321…`, TE-R gate `3FA2A991…`. Non-author limited reviews passed on
  the TE-R gates, the F3 fix, the settlement gate file and the record-key unit.
- **This entry does not claim the absence of defects, and it is not whole-feature acceptance.**
  Still open: the `08 §2.2a` bootstrap contract gap (not demonstrated online, authorisation behaviour
  unchanged), the old **F4** window as a whole, the remaining uncovered review items, and all of
  `03 §11` stage 3 (real wire / token / TTFT / retrieval thresholds). The frozen quality result
  (21 checks, 20 PASS / 1 FAIL) is unchanged. The feature remains **WIP / not product-accepted**, and
  no token saving, latency improvement or online behaviour is measured or claimed.

## [0.2.0-functional.1] — 2026-10-07

Functional build on `fix/discovery-functionality`; not an online GUI acceptance or npm publication.

### Added

- Initial-tool settings panel with searchable live tool choices, add/remove selection, and restore
  DSH defaults. Explicit `alwaysVisible` replaces the default list; changes take effect in a new
  session or after a successful compaction, not midway through the current cache epoch.
- Real-host regression gates for cache epochs, manual/automatic compaction, restart recovery,
  and the native Config/settings metadata boundary.

### Changed

- Tool disclosure is append-only with frozen wire definitions within an epoch. Only a successful
  manual or automatic compaction resets on-demand disclosure; model-driven unload is rejected.
- Nine optional hard caps default to `null` (disabled). Explicit caps reject new work without
  evicting disclosed tools; their latency, extra-turn and context-rebuild trade-offs are documented.
- The client bundle declares its web platform and ships in the validated release payload.
- Native Config requires the tested `@deepseek-ai/schemastery` 3.18.5-alpha.1 peer.

### Verification boundary

- Local verification: 250 unit checks and 64 real-host composition checks passed against Core
  0.2.1-alpha.1. Hosted CI runs the portable subset and explicitly reports the two host-bound
  test files it cannot run without that SDK.
- Rendered DOM, online settings activation, real-provider cache savings and latency are not
  claimed. No profile installation, reload, or restart was performed in this release round.
- Commandcode interruption anomalies and unfinished browser probes are deferred, not shipped
  as fixes or used to block this functional build.

## [0.2.0-functional.2] — reload and cold-recovery hotfix

Branch `fix/review-cache-boundaries`. The package is **not published to npm**.
This entry describes the source fix. Installation state and any online status are recorded
separately, elsewhere. Nothing here is a product-acceptance statement.

### Fixed

- **A truncated outbound request was sent while cold restore was still pending.** When the runtime
  was still `restoring`, system-prompt assembly went ahead and emitted a request carrying less than
  the tools the session had already loaded. Assembly now waits for the public
  `lifecycle.whenReady(sessionId)` to settle and only then projects, so a pending restore never
  produces a short request.
- **The restore wait had no cancellation path.** The wait has **no new default timeout**: there is
  no fixed deadline that would eventually downgrade to a truncated request. Its only exits are the
  settled restore and the host's own per-turn cancellation signal (`context.signal`, injected by
  `assembleContextFor`), which aborts that turn through the host's cancellation/error pipeline
  instead of a locally imposed limit.
- **A decided restore error could be turned into a pass by waiting.** Adding the wait did not
  loosen the existing fail-closed rule: when restore settles as an error/incompatible state, the
  request is still emitted **without** the previously loaded tools, the engine stays `incompatible`,
  and a guessed tool name executes nothing.
- **Budget override `null` was rejected.** `validateConfig` now accepts `budgets: null` and treats
  it as covered by `DEFAULT_BUDGETS`, consistently with the native Config and the domain defaults.
  The defaults themselves are unchanged, existing limits still apply, and a malformed non-object
  budget value is still rejected.
- **Duplicate definitions in the real incoming array.** System-prompt assembly now checks the full
  incoming tool array for same-name duplicate definitions and reports
  `INCOMPATIBLE_COMPOSITION`, with a single-definition positive control. The previous duplicate
  check covered the initial baseline allowed set only, not the loaded tools, so a duplicate among
  loaded tools was not detected.

### Changed

- `version` is `0.2.0-functional.2`. `test:composition` additionally runs
  `plugin/tests/composition/gate-review-boundaries.test.mjs`; `plugin/tests/unit/projection.test.mjs`
  is already covered by the existing `test` glob. Dependencies, `private`, publishing policy, and
  publishing policy are unchanged. The host-composition CI command also includes the new boundary
  suite. **No new storage SDK peer dependency is added.**

### Not claimed by this work

- The trusted-baseline / storage-migration task was interrupted and is **not** part of this
  delivery. Nothing here says the trusted baseline is fixed.
- No GUI verification or online acceptance was performed, and **no cache saving, token reduction,
  or latency improvement is measured or claimed.**
- The historical header authorization defect discussed in
  [`plugin/docs/07-lifecycle-recovery-coverage.md`](plugin/docs/07-lifecycle-recovery-coverage.md)
  **remains outstanding for later work**; it is not fixed by this round. This round also **does not
  enable any old-session migration** for it.
- The timing counterexample is driven by a monotonic-clock loop with `finally` cleanup rather than
  a single wall-clock sample, so the assertion does not depend on one `Date.now()` reading.
- No pass counts are asserted in this entry.

## [Unreleased]

Direction branch `fix/lifecycle-recovery-coverage`. **Not merged.** The implementation and the code
review ran on the **same model in different sessions**, and the documentation alignment and this
round's review likewise. Both chains therefore carry a **correlated error from the shared model
source** and are **not equivalent to independent cross-model evidence**. The primary evidence in
this round is **machine-reproducible assertions and command exit codes**; the pull request is left to
maintainer review and is **not auto-merged**. None of this is product acceptance, and none of it puts
the branch on `main`.

### Added

- `plugin/tests/composition/gate-adapter-event-seq.test.mjs` — 8 composition cases covering the
  event-`seq` gate and the sealed state: a malformed canonical `result` fails closed, a repeat valid
  `result` does not revive a sealed state, a restore after sealing does not return to ready,
  non-canonical tools and ordinary events are not sealed, the own-only boundary is not widened, and
  the outbound request after sealing carries only the three entries. Malformed `seq` values are
  injected synthetically, since the host does not naturally produce them.
- `plugin/tests/composition/gate-adapter-recovery.test.mjs` — 13 composition cases, 8 of them
  against a real Cordis Loader and a real host fork, covering fail-closed recovery on a missing
  session query and on a failed `readSession`, real fork isolation, unload and candidate load
  across a cold restart, registry churn, and recovery intersected with current eligibility.
- `plugin/tests/composition/fixtures/registry-churn.mjs` — fixture that triggers a real
  `tools/change` generation bump.

### Fixed

- **A malformed canonical event `seq` did not stop execution.** When a canonical `tool`/`result`
  pair carried an `undefined`, `NaN`, non-integer, negative, unsafe-integer, `null`, or missing
  `seq`, the undo was dropped while the pair was still counted as allowed. A valid `seq` is now
  required to be a non-negative safe integer, and events are classified by whether they affect
  state. An uncertain pending state call is sealed conservatively: the calls buffer is cleared and
  gates are placed before and after restore, `activeSelectedNames` returns `[]` while not ready so
  the outbound **mock provider** recording's final `GenerateOptions.tools` carries only the three
  entries, and a repeat of a pending event does not revive the sealed state. This is an
  availability-for-safety trade, not a universal claim: a malformed `seq` with a pending state call
  seals, a valid `seq` does not pass through this gate, and a valid-`seq` damaged load is
  unauthorised because it cannot be paired. Scope is `journal.mjs` only — projection, kernel, and
  guard are unchanged. On the real bus, `session.append` validates against its own `SessionSeq`
  before emitting, so a malformed or forged `seq` never reaches the journal; the defence is
  therefore exercised by driving `journal.onEvent` directly, and a real malformed bus is **not**
  covered.

- **A cold-recovery case that passed vacuously.** The previous `L01` case disposed its composition,
  which deleted the session `jsonl`, and read state through a `ctx.expose` handle that was always
  `undefined`, so the assertion block was skipped entirely. The harness is fixed and the case now
  asserts strictly.
- **Fork parent events entered the child session's restore fold.** *Proven:* a parent session's
  `tool_load` canonical pairs did reach the child's restore folding, where the kernel rejected them
  on `revision-mismatch`. *Not proven, and not claimed:* that a parent tool was ever activated,
  disclosed, or executed in the child — the child's first request carried only the three entries
  and a guessed parent tool never executed. Fork `reset` therefore held only because `revision`
  happened to differ between parent and child, with no ownership semantics behind it.
- **Own-only `seq` boundary in `plugin/adapters/dsh/journal.mjs`.** Only canonical pairs at
  `seq >= inheritedEventCount` are folded. The boundary is cross-checked between the public
  `query.readSession()` result and the live session; filtering works on `seq` values rather than a
  blind array slice; the merged stream must be contiguous from 0. Restore folding, the
  recovery-window buffer, and the live event path all apply the same boundary, so the inherited
  prefix is never folded, never observed, and never buffered. A missing, malformed, conflicting,
  or out-of-range boundary, or a gap in the `seq` stream, fails closed.

### Not claimed by this work

- The `readSession`-failure case is driven by **fault injection**; it does not represent a natural
  host fault.
- Cases `L03b1`–`L03b4` are **synthetic counterexamples**: they establish the boundary's semantics
  without claiming the host naturally produces malformed or same-`revision` event streams. The
  malformed `seq` values in the event-`seq` suite are likewise synthetic.
- **The `seq` gate and the event-`seq` suite have been independently reviewed and passed, within a
  scope limited to this round's three code files.** That is a code-level review result, not product
  acceptance, and it does not cover any source outside those three files.
- The author's assertion that host `seq` values are well-formed holds **only within the contract
  actually read**; this does not claim corruption is impossible. The end-to-end value of a
  corrupted persisted log is still unverified, and long fork sessions remain unverified at the
  product level.
- Compaction, the crash/fsync window, HMR, the receipt meta channel, and multi-scope concurrent
  registry churn remain uncovered. Coverage is not upgraded for them.
- The frozen quality result (21 checks, 20 PASS / 1 FAIL) and the public test prerequisites are
  unchanged by this branch.

## [0.2.0-functional.3] — trusted epoch baselines, and tool-churn cache consistency

Branch `feat/trusted-cache-epochs`. This entry describes **source** delivered by pull request.
The package is **not published to npm**, and no profile installation, GUI reload or application
restart is part of this delivery. Nothing here is a product-acceptance statement; the authoritative
per-item status is [`plugin/docs/05-current-status.md`](plugin/docs/05-current-status.md) and the
contract is [`plugin/docs/08-trusted-epoch-baselines.md`](plugin/docs/08-trusted-epoch-baselines.md).

`version` moves to `0.2.0-functional.3` because `0.2.0-functional.2` is already taken by the
released `build-c4a111c` asset; reusing it would make two different source states indistinguishable
to the plugin manager.

### Added

- **Durable epoch records replace outbound observation as the trust source.** A session's resident
  tool names are now read from and written to a record on the host-provided storage domain. An
  outbound `request`/`header` is an observation and is no longer treated as authorization: a model
  that guesses a name which once appeared in a persisted header no longer executes it.
- **A session with no epoch record stops explicitly and blocks its request.** The terminal state has
  **no default timeout** and never degrades to a reduced request. The current configuration hash is
  neither an epoch identity nor a trust predicate. A record that does not match its schema, and a
  storage service that cannot be opened, are reported as two separate terminal states with separate
  wording; a bad record is neither deleted nor overwritten by the current configuration.
- **One real user-initiated `/compact` migrates an old session**, and only when the canonical chain
  holds in one own session: run `compact` from `user`; `start.sourceCommandId` present with `turn`
  null; exactly one summary, correctly ordered; `end` without error; `done` successful with
  `sourceEventSeq == summary.seq`. Any failed condition means no migration, with no retry and no
  inference. A historical command chain is never a migration authorisation.
- **An already-trusted session keeps refreshing normally.** Any successful manual **or automatic**
  compaction adopts the latest configuration, writes a new epoch record and resets. Automatic
  compaction is a normal path and is not blocked; within one epoch the record alone is authoritative
  and is not replaced by the current configuration; a new epoch adopts the boundary configuration
  snapshot in full, without intersecting or inheriting the previous epoch's list.
- **Three new real-host gate suites** cover the authorisation surface, the I/O timing and fork
  isolation, the fourth baseline state, and the tool-churn cache path. Within one epoch, the write
  is awaited on the post-next agent / pre-step barrier, because SDK assembly runs before automatic
  compaction.

### Fixed

- **Late storage arrival could authorize a session that had to be migrated.** When the storage
  service became available after a session had already been blocked, the retry path reused the
  bootstrap path without checking whether the session had its own outbound history, and could write
  an initial record for it. A missing record is not by itself a qualification to create one: only a
  session with no outbound fact in its own segment qualifies, and the qualification now sits at the
  single exit through which all three bootstrap entry points pass.
- **A decided restore stopped emitting requests at all.** When the journal was sealed or
  `readSession` failed, the session's baseline stayed pending forever, which was read as "baseline
  not settled" and suppressed every outbound request — a hang, not the pre-existing fail-closed
  behaviour. That state is now a distinct fourth baseline state: the request is still emitted with
  the baseline only, the engine stays `incompatible`, and execution is still refused. Folding it into
  a blocked state would have invented a new "must not emit" rule and misaligned the request queue of
  other sessions in the same composition.
- **A removed-then-re-added tool became permanently uncallable.** The host appends `request/header`
  only when the header actually changes. After a tool was removed, re-added and loaded again, the
  outbound wire was byte-identical, so no new header event arrived, while the invalidation and the
  version change had both cleared its advertisement record — the tool stayed on the wire and in the
  selection yet every call failed with `TOOL_NOT_ADVERTISED` until the session was restarted. The
  journal now remembers the last observed header and replays the disclosure bookkeeping against it.
  No rejection rule is loosened: the digest is still compared byte for byte and the request identity
  is still the same header. This matters in production whenever an MCP server drops and reconnects.
- **Tool removal had no real-host coverage at all.** The existing churn fixture only ever **added**
  a tool, and the registry unit suite covered only the generation counter. Removal is a real
  production shape, so it now has a fixture that is removed by disposing its entry fiber, and gates
  asserting that a removed selection stops executing, that its old candidate reference is refused,
  and that an unrelated tool is unaffected.

### Changed (metadata only)

- `dependencies.zod` (`^4.4.3`) and an **optional** peer `@deepseek-ai/dsh-storage-domain`
  `0.2.1-alpha.1`. A production capture without that SDK blocks explicitly instead of attaching a
  provider automatically, and no storage backend is added. `private`, `files`, `exports` and the
  publishing policy are unchanged. The declared `zod` range is anchored to the real `4.4.3`
  observed in the host-provided SDK; the adapter takes `zod` from the host's own storage-domain
  dependency, so **dependency-isolated installation is still unverified** and is not claimed here.
- `test:composition` and the explicit host-composition list in CI both name the new gate files. CI
  installs no SDK implicitly and the portable skip list is unchanged; the portable unit and epoch
  suites stay pure portable.

### Verification boundary

- Local runs, commands and exit codes: `npm test` → **283 pass / 0 fail**, exit **0**;
  `npm run test:composition` → **103 pass / 0 fail / 0 skipped**, exit **0**. These were run by the
  author of this round against the real DSH Core `0.2.1-alpha.1` composition.
- One **non-author** review of the three security-boundary fixes returned **pass** on all three, and
  added the `failed-closed` and bad-record gates. Its own evidence is an internal report and is not
  part of this tree.
- **A known contract-level gap remains open and is not fixed here.** On the bootstrap branch the
  session's own-history qualification is derived from live counters without cross-checking stored
  history; an independent reviewer demonstrated the shape in memory but could not establish that a
  real host reports the contradictory counters it requires. It is recorded in
  [`plugin/docs/08-trusted-epoch-baselines.md`](plugin/docs/08-trusted-epoch-baselines.md), not
  silently closed.
- The review also left nine items uncovered, notably the canonical `tool_load` receipt chain as a
  positive authorisation source and the whole-domain open failure. Until those are covered this
  feature is **not** product-accepted.
- **Not claimed:** real-provider wire behaviour, token reduction, latency, GUI rendering and online
  migration are unverified. No cache-saving or latency measurement is claimed. The frozen quality
  result (21 checks, 20 PASS / 1 FAIL) is unchanged by this branch and the scoring data is still
  not publishable.

## [0.2.0-functional.4] — TE-R coverage for the canonical tool_load receipt chain

Branch `feat/tool-load-receipt-authorization`. **This round changes tests and documentation only; no
product source file is modified.** The package is **not published to npm**, and no profile
installation, GUI reload or application restart is part of this delivery. Nothing here is a
product-acceptance statement.

`version` moves to `0.2.0-functional.4` because `0.2.0-functional.3` is already taken by the released
`build-3c2ed533706e` asset; reusing it would make two different source states indistinguishable to the
plugin manager.

### Added

- **The canonical `tool_load` receipt chain is now gated as a positive authorisation source (TE-R).**
  The previous round's independent review listed TE-R among nine uncovered items, and it is the one
  that matters most for this feature: the durable epoch record is the authority for a session's
  **resident** names, but an **on-demand** tool must still be authorised by the canonical
  `tool/call`→`tool/result` chain. Nothing had proven that the record had not quietly replaced that
  chain as the authorisation source.
  The new gates make the two authorisation surfaces **separately** observable:
  - **TER0** — with the resident baseline explicitly empty, a real `tool_load` fold must produce the
    tool's selection, and the name must appear in **neither** `alwaysNameSet` nor the trusted record's
    `names`. Without both negatives the rest of the group would be a vacuous pass.
  - **TER1** — across a **real restart** (all services genuinely closed, the loader reopened on the
    same root, session resumed), the selection must be rebuilt by replaying the receipt chain from the
    persisted log, and a direct execution must reach the tool body (`isError:false`, body count 1).
    The baseline is empty for the whole sequence, so there is no other authorisation surface to borrow.
  - **TER2** — in that same restored session, a sibling hidden tool that was **never** loaded must
    still be refused with a zero body count. This is the anti-vacuity control: TER1 must not be
    obtainable by allowing everything after a restore.
- The gates resolve the selection through the **same** path the product uses
  (`plugin/domain/state.mjs:429` filters `selected.values()` by `.name`), because `selected` is a map
  keyed by canonical tool id (`global::…`), not by bare tool name.

### Fixed

- Nothing. No behavioural defect was found in this round: TE-R's property already held, and the gap
  was coverage. This entry therefore records **no** product change and claims no fix.

## [0.2.0-functional.5] — one bad stored record no longer stops every session

Branch `feat/trusted-epoch-isolated-bad-record`. This entry describes **source** delivered by pull
request. The package is **not published to npm**, and no profile installation, GUI reload or
application restart is part of this delivery. Nothing here is a product-acceptance statement; the
contract is [`plugin/docs/08-trusted-epoch-baselines.md`](plugin/docs/08-trusted-epoch-baselines.md).

`version` moves to `0.2.0-functional.5` because `0.2.0-functional.3` is already taken by the
released `build-3c2ed533706e` asset, and `0.2.0-functional.4` is carried by the separate TE-R
coverage branch, which has since merged into `main` and whose entry is recorded above.

### Fixed

- **One unreadable stored record stopped every session in the domain.** When the host's storage
  domain opened the trusted-epoch table it validated *every* stored record, and a single failure
  aborted the whole open. The damage was local — one unreadable row — but the effect was global:
  sessions whose own records were perfectly healthy, and which had nothing to do with that row,
  were driven into a terminal state as well. A bad record now stops **only its own session**, and
  the rest carry on: ready, and actually sending requests.
- The trusted-epoch table's SDK-side schema is now a **transport shape** rather than the authority.
  Judgement moved back to the module's own per-session validators, which were already there and are
  in fact stricter than the schema they replace: they compare the record's key set exactly, reject
  duplicate names, and additionally check the record against the current epoch identity.
  **No media is touched.** A bad record is still never deleted, overwritten, or quarantined.

### Changed

- The SDK ships an escape hatch for exactly this, `invalidRecords: 'backup-and-skip'`, and this
  release deliberately does **not** use it. It requires the unit to implement `backupRecord`, which
  exists only on the `per-record` layout unit; this spec declares `layout: 'single'`, whose unit has
  no `backupRecord`, so the SDK would throw at the very same line and the flag would be a no-op.
  Switching layouts would additionally require replacing the `JSON.stringify([...])` record key with
  a path-safe one, which is a destructive change with a data migration attached.
- The unit test that pinned the old contract — asserting the table schema was a `strictObject`
  whose field list matched the validator — now pins the new one: the transport schema accepts
  anything, **and** every record the old schema used to reject is still rejected by the per-session
  validators. Moving the authority is only legitimate if the authority is demonstrably intact.

### Verification boundary

The two entries above are **separate rounds**; their workspace numbers are recorded per round and are
**not** additive claims.

- `0.2.0-functional.4` round (TE-R, author-run): `npm test` → **283 pass / 0 fail**, exit **0**;
  `npm run test:composition` → **105 pass / 0 fail / 0 skipped**, exit **0** (was 103; +2), against
  the real DSH Core `0.2.1-alpha.1` composition on that machine. The gates were mutation-checked:
  short-circuiting `engine.applyCanonicalPair` in `plugin/adapters/dsh/journal.mjs` turns TER0 and
  TER1 **red**, together with the pre-existing TE0 and TE1c; the mutation was reverted and
  `journal.mjs` is byte-identical to `main`.
- `0.2.0-functional.5` round (bad-record isolation, author-run): `npm test` → **283 pass / 0 fail**,
  exit **0**; `npm run test:composition` → **104 pass / 0 fail / 0 skipped**, exit **0** (was 103;
  +1), against the real DSH Core `0.2.1-alpha.1` composition. The new criterion was written
  **before** the fix and went red first: with the schema strict, the bystander session received
  `incompatible` instead of `ready`. It covers four things — the affected session still ends
  `INVALID` with zero outbound requests (**not** relaxed by this fix), the innocent session in the
  same domain is `ready` **and** emits requests, the bad record is still on disk unmodified, and the
  injection provably touched only the one row. Discriminating power was mutation-checked: restoring
  a `strictObject` transport schema turns the new criterion red. The mutation was reverted.
- **Both rounds merged into one tree, re-run in this workspace (2026-10-07, exit codes as recorded):
  `npm test` → 283 pass / 0 fail, `npm run test:composition` → 106 pass / 0 fail / 0 skipped**
  (103 baseline + BR4 + TER0 + TER1/TER2), logs in `.probe/pr5-merge-unit.log` and
  `.probe/pr5-merge-comp.log`. This is a third author-side run; it merges the two suites and claims
  no new criterion.
- **Non-author review, limited scope (2026-10-07, PR5): pass.** The reviewer is not the author of
  that round. Scope is **only** the bad-record isolation fix and the conflict merge — it is **not**
  feature-wide acceptance. Independent re-runs: `npm test` → **283 pass / 0 fail**,
  `npm run test:composition` → **106 pass / 0 fail / 0 skipped**; documentation cross-references and
  section numbering check out with no broken links. Discriminating power was reproduced
  independently on a **private copy**: restoring the old `strictObject` transport turns **BR4b red**
  (bystander session `incompatible` instead of `ready`, exit **1**). **Product source was not
  touched**; the mutation exists only in that private copy. The author-side records above are kept as
  written and are not rewritten.
- **TE-R non-author review, limited scope (2026-10-07): pass.** Scope is **only** the TE-R gates and
  their strengthening, over baseline snapshot `1049d47` plus the final gate file
  (SHA256 `3FA2A991…B320401`). Reviewer measurements: gate file **14/14 green**; cutting the
  cold-restore replay leaves **TER0 green** and turns **TER1 red** (so TER1 is not a restatement of
  TER0); an over-permissive guard turns **TER2 red**; a fake close (`closeServices` as a no-op) turns
  **TE9 and TER1 red** with `actual: false / expected: true`. The three **test** findings — TER1 not
  pinning a real restart, TER2 missing the scope-resolution precondition and the rejection code, and
  TE9's release probe being silently skippable — are **closed**.
  **Naming:** that third finding is a *test* finding (TE9's probe could be skipped); it is **not** the
  product-side **restore-settlement race**, which is handled separately in the follow-up section below.
  This review excludes the concurrent `lifecycle.mjs` work and the newly added unit gate and is
  **not** feature-wide acceptance.
- **What is still open:** the `08 §2.2a` contract gap (not demonstrated online, no change to the
  authorisation behaviour), the remaining uncovered review items, and all of `03 §11` stage 3. The
  feature as a whole is **still not product-accepted** and still **WIP**.

## [Unreleased follow-up] — restore-settlement (F3) narrow fix, limited review, not published

**Not a release.** The source version stays `0.2.0-functional.5` and `package.json` is unchanged; this
is workspace work **after** that entry and belongs to no published version. Nothing here is published,
installed or restarted.

### Fixed

- **`PENDING/null` was mis-adjudicated as a failure.** When a `load()` / `begin()` is superseded by a
  later live user `/compact` adopt inside its own `await` window it returns early with
  `PENDING/null`. The caller judged the state once and ran `blockBaseline`, producing a `reason=null`
  attribution, an emptied name set, a fail-closed engine and `restoring` flipped to `false` while the
  real state later flipped back. Settlement now follows the newest in-flight work to a terminal state.
- **A microtask TOCTOU after the bootstrap qualification check.** If the "missing and eligible"
  decision handed back a snapshot and the initial record only started after an outer `await`, a live
  migration arriving in that gap was superseded by the stale initial record — a real manual migration
  silently reverted to `initial` plus the then-current configuration. Decision and initiation now
  happen in the **same synchronous block**; only the resulting promise is awaited outside. Awaiting the
  newest in-flight write is not bypassed, and **no** ledger API, state, reason or timeout was added.

### Verification boundary

- The canonical `/compact` chain, the scheduling point and the fake store are **declaratively
  injected counterexamples against the product code**; they show product behaviour under that
  ordering and are **not** a claim that the window reproduces online. The real-host regression
  evidence is `npm run test:composition` → **106 pass / 0 fail / 0 skipped**.
- Non-author **limited** review (read-only snapshot): new unit **12/12**, real-Loader subset
  **37/37**, the new case turning red when the synchronous initiation is reverted, and the pre-existing
  legacy / post-begin cases still red. Independent final check: `npm test` **295/295**,
  `npm run test:composition` **106/106/0 skip**, no broken links across the doc set. Snapshot
  fingerprints: `lifecycle.mjs` SHA256 `68AFA23071A78AEC…`, new unit `D245132120B5C790…`;
  `trusted-epoch.mjs` (`228ADEC7…`) and the TE-R gate (`3FA2A991…`) are **byte-identical to base**.
- **Still open:** the `08 §2.2a` contract gap (not demonstrated online, authorisation behaviour
  unchanged), the old **F4** narrow window (unreviewed), `retryBaseline`'s existing `restoring=false`
  window that still reuses the previous blocked reason and keeps **0 requests** (unchanged this round),
  and all of `03 §11` stage 3. Whole-feature acceptance is **not** claimed; the tree stays **WIP**.

### Follow-up added after the entry above — pending-settlement gates and the record-key unit

Tests and documentation only; the product source exercised is the unpublished F3 change above.
Version stays `0.2.0-functional.5`; nothing is published, installed, reloaded, restarted or bumped.

- One new real-host composition file with **two cases**
  (`gate-trusted-epoch-settlement.test.mjs` (removed in 0.6.0)):
  `TS1` is **own-segment-empty bootstrap** (only injection: a `table().put` barrier on the real
  storage domain); `TS2` is **legacy cold restore** (injections: a gate **before the real
  `facility.open()`**, a `put` barrier after the domain opens, and a **read-only** pass-by on
  `ledger.load` returning the **same original promise**). Neither may settle or authorise inside the
  window; once the **newest `manual` write** is released both must be `ready` / `trusted` with the
  boundary-captured names, an epoch matching the journal and the durable record, and the **same**
  pending user turn then emitting **exactly one** request. Rollbacks cross: post-begin → **TS1 red /
  TS2 green**; legacy in its pre-F3 shape → **TS2 red / TS1 green** (a rollback dropping the `load()`
  altogether only fails a precondition and is not decisive). They pin separately repeatable
  settlement contracts and do **not** show that a real host naturally produces either window.
- One new portable unit case `TE-U19`
  (`unit/trusted-epoch.test.mjs` (removed in 0.6.0)): a declaratively injected
  test store pins record-key isolation, no runtime overwrite by a late write, and cold restore by
  newest identity, making **no claim about the real SDK's internal commit / enqueue timing**.
- `test:composition` names that one file; the explicit host list in CI gains one line.
- `npm test` **296/296/0 skip**; `npm run test:composition` **108/108/0 skip** over **14** files.
  Fingerprints: gate `DD691EBA…`, unit `8D37D411…`; ledger `228ADEC7…`, `lifecycle.mjs` `68AFA230…`,
  earlier settlement unit `D2451321…`, TE-R gate `3FA2A991…` are **byte-identical to the previous
  round**. Earlier rounds' numbers stand as written and are **not** added or whitened.
- Still **WIP**: the old **F4** window is **not closed as a whole**, `08 §2.2a` and the remaining
  uncovered items and `03 §11` stage 3 are open, the frozen quality result is unchanged, and this is
  **not** whole-feature acceptance. Detail: [08 §5.6](plugin/docs/08-trusted-epoch-baselines.md).

## [0.1.0] — prepared 2026-10-06, not published

> **Outcome, added after the fact:** this tree became the initial publish commit on `main`.
> The history was later rebuilt, so the commit IDs named in older entries no longer resolve; the
> entry below is kept as it was written at freeze time.
> No tag, no GitHub release, no npm publish, and no profile install accompanied it.

The first source baseline. This entry records what the tree contains; it does **not** describe a
publication event. As of this writing nothing has been pushed or released: no tag, no GitHub
release, no npm publish, no installation into any profile. The date is the day the tree was
frozen, not a release date.

### Added

- `plugin/domain/` — host-independent kernel: catalog, paginated list, natural-language search,
  candidate refs, canonical receipts, session state machine, budgets, error codes. Imports only
  `node:crypto` and its own relative modules.
- `plugin/adapters/dsh/` — DSH adapter: entry definitions, registry adapter, journal,
  system-prompt projection, execution guard, session and registry-change lifecycle, and a
  whole-group rollback path.
- Three-entry control protocol — `tool_list` / `tool_search` / `tool_load` — replacing a
  single-entry approach with a host-independent kernel behind it.
- `plugin/contracts/` — host seam probes that check the adapter's assumptions against a real
  Cordis Loader (`gate-runtime-contract.mjs`, `smoke-loader.mjs`, `install-resolver.mjs`).
- `plugin/tests/` — 8 kernel unit files (160 cases) and two real-Loader composition suites
  (14 + 7 gates).
- `plugin/quality/` — offline quality validator and freeze tooling.
- `plugin/docs/` — requirements and architecture, frozen protocol and data model, implementation
  and acceptance matrix, runtime evidence, and current status.
- `plugin/audits/`, `plugin/reports/` — internal review and implementation evidence. **Not
  published**; see the root README.
- Root documentation: bilingual README, `CONTRIBUTING.md`, `SECURITY.md`, and a pull request
  template.

### Fixed

- **D1** — the `load` candidate path did not check entry and framework-retained tool protection,
  so a `search → load(candidates) → fold` sequence could place a framework tool into the selected
  set.
- **D2** — the protection set was snapshotted once at engine construction and did not follow
  catalog refreshes.
- **D-1** — when `journal.restore()`'s `readSession` failed and the event buffer held no tool
  events, the state was set to ready through the "new session" branch, violating fail-closed
  semantics.
- An experimental `ok:false` → throw mapping on the entry error shell was reverted by cross-review;
  the three entries return the standard error envelope, and activation is enforced by the two-part
  `isError` / `ok` check on the fold side.

### Changed

- Layout migrated from the phase-codename `progressive-v2/` to the responsibility-named `plugin/`.
  Same-volume subtree rename; internal relative paths unchanged. Recorded in the internal
  migration report.
- Root `package.json` repointed at `plugin/adapters/dsh/index.mjs` and `plugin/domain/index.mjs`,
  with `@deepseek-ai/dsh` and `@deepseek-ai/dsh-tools` at `0.2.1-alpha.1` declared as peer
  dependencies (host-provided; the adapter imports `defineTool` by bare package name when no
  injection is supplied).
- Stale `0.0.1-rc.2` `minimumReleaseAgeExclude` entries removed from `pnpm-workspace.yaml`.
- `.gitignore` anchored to the new layout; the root `docs/` pattern is now `/docs/` so it no
  longer swallows `plugin/docs/`, and the private evidence directories are ignored by their new
  paths.

### Known issues

- The quality validator reports **20 PASS / 1 FAIL** and exits 1. The failure is a category
  eligibility defect in the frozen dataset: three held-out samples (`H037` ×2, `H044` ×1) expect
  answers whose `trustedCategory` differs from the queried category, so they are unreachable by
  construction.
- `check:quality` cannot run on a fresh clone, because the frozen scoring dataset is not
  published. This is a consequence of that dataset being AI-synthesized and not human-reviewed,
  not a broken script.
- Token reduction, TTFT, and real-provider wire behaviour are unmeasured. No performance claim is
  made anywhere in this repository.
- Two review-signature debts remain open: the author of the entries rollback fix was also the
  cross-reviewer, and the D-1 fix author is unattributed. Both are awaiting a fresh independent
  review, per the "authors do not sign their own security boundaries" rule.

[0.6.0]: https://github.com/KouzakiUmi/dsh-tool-discovery/releases/tag/v0.6.0
