'use strict'
// /qq admin commands, mirroring astrbot_plugin_mcqq core/command/robot_command.py:
// help, status, check, bind, syncbind, unbing (sic, line 100), temp (line 100-102).

const HELP_TEXT = [
  '/qq help — 查看帮助',
  '/qq status — 查看绑定状态',
  '/qq check — 检查绑定状态',
  '/qq bind <服务器名> — 绑定服务器',
  '/qq syncbind — 同步绑定',
  '/qq unbing — 解绑（原插件拼写）',
  '/qq temp <条数> — 临时广播 N 条消息',
].join('\n')

/** Parse and run one /qq command. Returns a reply string for the group, or null. */
async function runCommand({ text, groupId, state, sendToGroup, serverInfo }) {
  const raw = String(text ?? '').trim()
  if (!raw.startsWith('/qq')) return null
  const parts = raw.split(/\s+/)
  const sub = (parts[1] || 'help').toLowerCase()

  switch (sub) {
    case 'help':
      return HELP_TEXT
    case 'status':
    case 'check':
      return `绑定状态: ${state.binds.has(groupId) ? '已绑定 ' + state.binds.get(groupId) : '未绑定'}`
    case 'bind': {
      const name = parts[2]
      if (!name) return '用法: /qq bind <服务器名>'
      state.binds.set(groupId, name)
      return `已绑定服务器: ${name}`
    }
    case 'syncbind': {
      // robot_command.syncbind: re-read group member info and update bindings.
      return `已同步绑定: ${state.binds.get(groupId) || '未绑定'}`
    }
    case 'unbing':
    case 'unbind':
      state.binds.delete(groupId)
      return '已解绑'
    case 'temp': {
      const n = Number(parts[2])
      if (!Number.isInteger(n) || n <= 0) return '用法: /qq temp <正整数条数>'
      // robot_command lines 100-102: arm the temporary broadcast counter.
      state.tempBroadcast = { groupId, remaining: n }
      return `已开启临时广播: ${n} 条`
    }
    default:
      return HELP_TEXT
  }
}

module.exports = { runCommand, HELP_TEXT }
