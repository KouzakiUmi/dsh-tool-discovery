// Core 工具基线回归钉：Alpha 3 跟版差集、rc.1 兼容保留项与名单唯一性。
import test from 'node:test'
import assert from 'node:assert/strict'
import { CORE_TOOL_NAMES } from '../../domain/core-tools.mjs'

const ALPHA3_ADDITIONS = [
  'cordis_inspect', 'document_convert', 'document_recalculate', 'document_render',
  'enter_worktree', 'exit_worktree', 'subagent_oar',
  'timeline_pull', 'timeline_read', 'timeline_reply', 'timeline_tasks', 'timeline_tree',
  'user_terminal_list', 'user_terminal_read',
]

// Alpha 3 composition 已没有这些注册，但 0.2.2-rc.1 仍受支持。
// 基线是跨受支持宿主的并集；宿主只投影自己实际提供的名字。
const RC1_RETAINED = [
  'cordis_inspect_list', 'cordis_inspect_query', 'create_worktree',
  'propose_action', 'spawn_teammate', 'working_directory',
]

// Core 0.4.0-alpha.1 的官方 IM bundle。
const CORE04_ADDITIONS = [
  'im_history', 'im_members', 'im_read', 'im_read_file', 'im_read_image', 'im_reply', 'im_send', 'im_send_file',
]

test('CTB1: 并集基线共 84 项（此前 76 项 + 0.4 的 8 项）且无重复', () => {
  assert.equal(CORE_TOOL_NAMES.length, 84)
  assert.equal(new Set(CORE_TOOL_NAMES).size, CORE_TOOL_NAMES.length)
})

test('CTB4: 0.4 的 IM 工具在基线中，主机切换工具不默认常驻', () => {
  const names = new Set(CORE_TOOL_NAMES)
  for (const name of CORE04_ADDITIONS) assert.ok(names.has(name), name)
  for (const name of ['change_host', 'list_host']) assert.equal(names.has(name), false, name)
})

test('CTB2: Alpha 3 新增/改名的 14 个工具都在基线中', () => {
  const names = new Set(CORE_TOOL_NAMES)
  for (const name of ALPHA3_ADDITIONS) assert.ok(names.has(name), name)
})

test('CTB3: rc.1 专属的 6 个工具继续保留在并集基线中', () => {
  const names = new Set(CORE_TOOL_NAMES)
  for (const name of RC1_RETAINED) assert.ok(names.has(name), name)
})
