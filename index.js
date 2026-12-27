'use strict'
// dsh-plugin-mcqq entry:
// QueQiao (Minecraft server Mod/Plugin) WebSocket -> agent -> Minecraft chat broadcast,
// with RCON command support via QueQiao's send_rcon_command API.

const { QueQiaoClient } = require('./lib/queqiao-client')
const {
  textToComponents,
  buildAiComponents,
  formatChatEvent,
  formatNoticeEvent,
  sliceLong,
  applyTimePlaceholders,
  STRIP,
} = require('./lib/queqiao-api')
const { stripMinecraftFormattingCodes } = require('./lib/mc-protocol')
const commands = require('./lib/commands')

/**
 * @param {any} ctx Cordis context (has ctx.effect, ctx.on).
 * @param {any} config Validated plugin config (see static Config).
 */
function apply(ctx, config) {
  const logger = console
  const state = {
    tempBroadcast: null,
    mcToAi: new Map(), // channelKey -> [{role, name, content}]
  }

  const client = new QueQiaoClient({
    url: config.queqiaoUrl,
    selfName: config.selfName,
    accessToken: config.accessToken,
    reconnectInterval: (config.reconnectInterval ?? 5) * 1000,
    reconnectMaxTimes: config.reconnectMaxTimes ?? Infinity,
    logger,
  })

  // ---------- QueQiao event -> agent ----------
  client.onEvent = async (event) => {
    if (!event || typeof event !== 'object') return

    // Only handle event pushes (post_type is 'message'/'notice', not 'response').
    if (event.post_type === 'response') return

    // /mcqq admin commands from any channel.
    const rawText = STRIP(event.message ?? event.raw_message ?? '')
    if (rawText.startsWith('/mcqq')) {
      const reply = await commands.runCommand({ text: rawText, state, client })
      if (reply) {
        await client.broadcast(textToComponents(reply, { prefix: '[MCQQ] ' })).catch(() => {})
      }
      return
    }

    // Rolling per-server context (per-server_name isolated conversation window).
    const channelKey = event.server_name || 'default'
    const history = state.mcToAi.get(channelKey) || []

    let prompt = null
    if (event.event_name === 'PlayerChatEvent' || event.sub_type === 'player_chat') {
      const p = event.player || {}
      const name = p.nickname || p.name || p.username || 'unknown'
      const role = p.is_op ? 'op' : 'player'
      history.push({ role, name, content: rawText })
      while (history.length > config.sessionLimit) history.shift()
      state.mcToAi.set(channelKey, history)

      // Chat message reaches the model with full player context (id, uuid, server).
      prompt = formatChatEvent(event)
    } else if (event.post_type === 'notice') {
      // Join/quit/death/achievement/command notices: also reach the model for awareness.
      prompt = formatNoticeEvent(event)
    }

    if (prompt && typeof ctx.agent?.followup === 'function') {
      ctx.agent.followup(prompt)
    }

    // Optional: temp broadcast mode — echo N messages back to chat.
    if (state.tempBroadcast && state.tempBroadcast.remaining > 0) {
      state.tempBroadcast.remaining--
      await client
        .broadcast(textToComponents(`[广播] ${rawText}`, { color: 'yellow' }))
        .catch(() => {})
    }
  }

  // ---------- agent -> QueQiao (Minecraft chat) ----------
  const sayTool = {
    name: 'mcqq_say',
    description:
      'Send a message to the Minecraft chat via QueQiao broadcast. Use after answering a Minecraft question.',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Message text; supports Minecraft JSON text component array or plain string.' },
        color: { type: 'string', description: 'Optional Minecraft color name (e.g. aqua, yellow, red).' },
      },
      required: ['text'],
    },
    output: {
      schema: {
        type: 'object',
        properties: { sent: { type: 'boolean' }, slices: { type: 'integer' } },
        required: ['sent'],
      },
      render: (_args, value) => [{ type: 'text', text: `sent=${value?.sent} slices=${value?.slices ?? 1}` }],
    },
    async execute(args) {
      const slices = sliceLong(args.text, config.maxMessageLength)
      let sent = false
      for (const slice of slices) {
        const components = textToComponents(applyTimePlaceholders(slice), { color: args.color, prefix: '[AI] ' })
        await client.broadcast(components).catch(() => {})
        sent = true
      }
      return { sent, slices: slices.length }
    },
  }

  const rconTool = {
    name: 'mcqq_rcon',
    description:
      'Execute a Minecraft server RCON command via QueQiao and return its output. Use for /list, /give, /tp, server queries etc.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'RCON command to execute, e.g. "list" or "give @a diamond 1".' },
      },
      required: ['command'],
    },
    output: {
      schema: { type: 'object', properties: { output: { type: 'string' } }, required: ['output'] },
      render: (_args, value) => [{ type: 'text', text: value?.output ?? '' }],
    },
    async execute(args) {
      try {
        const output = await client.sendRconCommand(args.command)
        return { output: typeof output === 'string' ? output : JSON.stringify(output) }
      } catch (err) {
        return { output: `RCON error: ${err.message}` }
      }
    },
  }

  const manageTool = {
    name: 'mcqq_manage',
    description: 'Manage the Minecraft QueQiao bridge: status, clear session context.',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['status', 'clear'], description: 'Management action.' },
      },
      required: ['action'],
    },
    output: {
      schema: { type: 'object', properties: { message: { type: 'string' } }, required: ['message'] },
      render: (_args, value) => [{ type: 'text', text: value?.message ?? '' }],
    },
    async execute(args) {
      switch (args.action) {
        case 'status': {
          const connected = client.ws?.readyState === 1
          return { message: `QueQiao: ${connected ? 'connected' : 'disconnected'} | sessions: ${state.mcToAi.size}` }
        }
        case 'clear':
          state.mcToAi.clear()
          return { message: 'session context cleared' }
        default:
          return { message: `unknown action: ${args.action}` }
      }
    },
  }

  // Register tools on the tools service when the profile provides one.
  const tools = ctx.tools ?? ctx.get?.('tools')
  const disposers = []
  if (tools && typeof tools.register === 'function') {
    disposers.push(tools.register(sayTool))
    disposers.push(tools.register(rconTool))
    disposers.push(tools.register(manageTool))
  }

  // ---------- lifecycle ----------
  ctx.effect(() => {
    client.connect().catch((err) => logger.error?.(`mcqq queqiao connect failed: ${err.message}`))
    return () => {
      client.disconnect()
      for (const dispose of disposers) {
        try { dispose() } catch { /* ignore */ }
      }
    }
  })

  return { client, state }
}

// Schemastery-compatible Config.
const Config = {
  type: 'object',
  properties: {
    queqiaoUrl: { type: 'string', default: 'ws://127.0.0.1:8080' },
    selfName: { type: 'string', default: 'dsh-mcqq' },
    accessToken: { type: 'string', default: '' },
    reconnectInterval: { type: 'integer', default: 5 },
    reconnectMaxTimes: { type: 'integer', default: 0 },
    sessionLimit: { type: 'integer', default: 10 },
    maxMessageLength: { type: 'integer', default: 200 },
  },
}

module.exports = { apply, Config }
