'use strict'
// /mcqq admin commands for the QueQiao bridge:
// help, status, check, bind, unbind, rcon, temp.

const HELP_TEXT = [
  '/mcqq help — 查看帮助',
  '/mcqq status — 查看连接与绑定状态',
  '/mcqq check — 检查 QueQiao 连接状态',
  '/mcqq rcon <命令> — 执行 RCON 命令（管理员）',
  '/mcqq temp <条数> — 临时广播 N 条消息',
  '/mcqq unbind — 解绑当前频道',
].join('\n')

/** Parse and run one /mcqq command. Returns a reply string, or null if not a command. */
async function runCommand({ text, state, client }) {
  const raw = String(text ?? '').trim()
  if (!raw.startsWith('/mcqq')) return null
  const parts = raw.split(/\s+/)
  const sub = (parts[1] || 'help').toLowerCase()

  switch (sub) {
    case 'help':
      return HELP_TEXT
    case 'status':
    case 'check': {
      const connected = client?.ws?.readyState === 1
      return `QueQiao 连接: ${connected ? '已连接' : '未连接'} | 会话数: ${state.mcToAi.size}`
    }
    case 'rcon': {
      const cmd = parts.slice(2).join(' ')
      if (!cmd) return '用法: /mcqq rcon <命令>'
      try {
        const result = await client.sendRconCommand(cmd)
        return `RCON 结果: ${typeof result === 'string' ? result : JSON.stringify(result)}`
      } catch (err) {
        return `RCON 执行失败: ${err.message}`
      }
    }
    case 'temp': {
      const n = Number(parts[2])
      if (!Number.isInteger(n) || n <= 0) return '用法: /mcqq temp <正整数条数>'
      state.tempBroadcast = { remaining: n }
      return `已开启临时广播: ${n} 条`
    }
    case 'unbind':
      state.mcToAi.clear()
      return '已清空所有会话上下文'
    default:
      return HELP_TEXT
  }
}

module.exports = { runCommand, HELP_TEXT }
