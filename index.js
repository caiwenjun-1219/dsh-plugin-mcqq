'use strict'
// dsh-plugin-mcqq entry. Mirrors astrbot_plugin_mcqq:
// QQ group -> agent -> Minecraft chat, MC events -> QQ broadcast, /qq admin commands.

const { McClient, componentsToTellraw, stripMinecraftFormattingCodes } = require('./lib/mc-protocol')
const { OneBotServer } = require('./lib/ws-server')
const {
  mapRole,
  extractText,
  isMentioned,
  buildAiComponents,
  sliceLong,
  broadcastToGroups,
} = require('./lib/onebot-adapter')
const commands = require('./lib/commands')

/**
 * @param {any} ctx Cordis context (has ctx.effect, ctx.on).
 * @param {any} config Validated plugin config (see static Config).
 */
function apply(ctx, config) {
  const logger = console
  const state = {
    binds: new Map(Object.entries(config.binds || {})),
    tempBroadcast: null,
    mcToAi: new Map(), // groupId -> [{role, name, content}]
    exitPending: new Set(), // group_message.py exit confirmation state
  }

  const rcon = new McClient({
    host: config.rconHost,
    port: config.rconPort,
    password: config.rconPassword,
    logger,
  })
  const onebot = new OneBotServer({
    port: config.onebotPort,
    path: config.onebotPath,
    secret: config.onebotSecret,
    token: config.onebotToken,
    logger,
  })

  // ---------- QQ -> agent -> Minecraft ----------
  onebot.onEvent = async (event) => {
    if (!event || event.post_type !== 'message' || event.message_type !== 'group') return
    const groupId = String(event.group_id)
    const sender = event.sender || {}
    const name = sender.nickname || sender.card || String(sender.user_id)
    const role = mapRole(sender.role)
    const text = extractText(event.message)
    if (!text) return

    // robot_command: /qq admin commands in bound groups.
    if (text.startsWith('/qq')) {
      const reply = await commands.runCommand({ text, groupId, state, serverInfo: rcon })
      if (reply) onebot.sendAction('send_group_msg', { group_id: Number(groupId), message: [{ type: 'text', data: { text: reply } }] })
      return
    }

    // group_message.py: message must reach the model; the agent decides when to reply.
    const bound = state.binds.get(groupId)
    if (!bound && config.requireBind) return

    // Rolling per-group context (mc_to_ai_session equivalent).
    const history = state.mcToAi.get(groupId) || []
    history.push({ role, name, content: stripMinecraftFormattingCodes(text) })
    while (history.length > config.mcToAiSessionLimit) history.shift()
    state.mcToAi.set(groupId, history)

    // The bot mention turns the message into an agent request (mc_to_ai_session semantics).
    const mentioned = isMentioned(event.message, config.qqId)
    const prompt = mentioned
      ? `[QQ群 ${groupId}] ${name}(${role}): ${text}`
      : null
    if (prompt && typeof ctx.agent?.followup === 'function') {
      ctx.agent.followup(prompt)
    }

    // Fan out the message to the Minecraft chat (group_message -> mc_message path).
    if (bound && config.mcToMinecraft) {
      const components = [{ text: `${name}: ${stripMinecraftFormattingCodes(text)}` }]
      await rcon.sendTellraw(components).catch((err) => logger.error?.(`mcqq tellraw failed: ${err.message}`))
    }
  }

  // ---------- agent -> Minecraft ----------
  // The agent's reply arrives through the mcqq_say tool; also broadcast MC events below.
  const sayTool = {
    name: 'mcqq_say',
    description:
      'Send a message to the Minecraft chat (and optionally to bound QQ groups). Use after answering a Minecraft or QQ question.',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Message text; § formatting codes are honored.' },
        toMinecraft: { type: 'boolean', description: 'Send to Minecraft chat (default true).' },
        toGroups: { type: 'boolean', description: 'Also broadcast to bound QQ groups (default false).' },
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
        const components = buildAiComponents(slice, {})
        if (args.toMinecraft !== false) {
          await rcon.sendTellraw(components).catch(() => {})
          sent = true
        }
        if (args.toGroups) {
          await broadcastToGroups(onebot, [...state.binds.keys()], components)
          sent = true
        }
      }
      return { sent, slices: slices.length }
    },
  }

  const manageTool = {
    name: 'mcqq_manage',
    description:
      'Manage the Minecraft QQ bridge: bind/unbind groups, temporary broadcast, status.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['status', 'bind', 'unbind', 'temp', 'syncbind'],
          description: 'Management action.',
        },
        groupId: { type: 'string', description: 'Target QQ group id.' },
        serverName: { type: 'string', description: 'Server name for bind.' },
        count: { type: 'integer', description: 'Number of temporary broadcast messages for temp.' },
      },
      required: ['action'],
    },
    output: {
      schema: { type: 'object', properties: { message: { type: 'string' } }, required: ['message'] },
      render: (_args, value) => [{ type: 'text', text: value?.message ?? '' }],
    },
    async execute(args) {
      const gid = String(args.groupId ?? '')
      switch (args.action) {
        case 'status':
          return { message: `bound groups: ${[...state.binds.entries()].map(([g, s]) => `${g}->${s}`).join(', ') || 'none'}` }
        case 'bind':
          if (!gid || !args.serverName) return { message: 'groupId and serverName are required' }
          state.binds.set(gid, args.serverName)
          return { message: `bound ${gid} to ${args.serverName}` }
        case 'unbind':
          state.binds.delete(gid)
          return { message: `unbound ${gid}` }
        case 'temp':
          state.tempBroadcast = { groupId: gid, remaining: Number(args.count) || 0 }
          return { message: `temporary broadcast armed: ${args.count} messages` }
        case 'syncbind':
          return { message: `synced: ${state.binds.get(gid) || 'unbound'}` }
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
    disposers.push(tools.register(manageTool))
  }

  // ---------- Minecraft -> QQ: server event broadcasts ----------
  // Mirrors MinecraftServerHandler: start/stop, join/leave, chat, command.
  const broadcast = (components) => broadcastToGroups(onebot, [...state.binds.keys()], components)

  // The MC plugin pushes events over the same OneBot WS socket or a dedicated channel.
  // For RCON-only setups we expose explicit broadcast helpers the caller can trigger.
  ctx.effect(() => {
    onebot.start().catch((err) => logger.error?.(`mcqq onebot start failed: ${err.message}`))
    rcon.connect?.().catch((err) => logger.warn?.(`mcqq rcon not connected yet: ${err.message}`))
    return () => {
      onebot.stop()
      rcon.disconnect?.()
      for (const dispose of disposers) {
        try { dispose() } catch { /* ignore */ }
      }
    }
  })

  return {
    /** Broadcast helpers for external event sources (MC plugin webhooks). */
    broadcast: {
      serverStart: () => broadcast([{ text: '服务器已开启' }]),
      serverStop: () => broadcast([{ text: '服务器已关闭' }]),
      playerJoin: (name) => broadcast([{ text: `${name} 加入了游戏` }]),
      playerLeave: (name) => broadcast([{ text: `${name} 离开了游戏` }]),
      playerMessage: (name, content) => broadcast([{ text: `<${name}> ${content}` }]),
      command: (name, content) => broadcast([{ text: `${name} 执行了指令: ${content}` }]),
    },
    state,
  }
}

// Schemastery-compatible Config: mirrors the AstrBot plugins.mcqq fields.
const Config = {
  type: 'object',
  properties: {
    rconHost: { type: 'string', default: '127.0.0.1' },
    rconPort: { type: 'integer', default: 25575 },
    rconPassword: { type: 'string', default: '' },
    onebotPort: { type: 'integer', default: 8080 },
    onebotPath: { type: 'string', default: '/OneBotv11' },
    onebotSecret: { type: 'string', default: '' },
    onebotToken: { type: 'string', default: '' },
    qqId: { type: 'string', default: '' },
    mcName: { type: 'string', default: 'MCQQ' },
    mcToMinecraft: { type: 'boolean', default: true },
    requireBind: { type: 'boolean', default: false },
    mcToAiSessionLimit: { type: 'integer', default: 10 },
    maxMessageLength: { type: 'integer', default: 200 },
    binds: { type: 'object', default: {} },
  },
}

module.exports = { apply, Config }
