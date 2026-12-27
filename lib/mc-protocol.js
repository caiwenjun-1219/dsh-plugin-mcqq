'use strict'
// MCQQ RCON + tellraw component model. Mirrors astrbot_plugin_mcqq
// core/managers/rcon_manager.py and core/utils/message_builder.py (lines 13-35):
// a component is { text, clickValue, hoverText, clickAction } and components are
// rendered as tellraw JSON with clickEvent/hoverEvent.

const net = require('node:net')

const CLICK_ACTION_MAP = {
  RUN_COMMAND: 'run_command',
  SUGGEST_COMMAND: 'suggest_command',
  OPEN_URL: 'open_url',
  COPY_TO_CLIPBOARD: 'copy_to_clipboard',
}

/** Strip Minecraft § formatting codes (minecraft_utils.strip_minecraft_formatting_codes). */
function stripMinecraftFormattingCodes(text) {
  return String(text ?? '').replace(/§[0-9a-fk-or]/gi, '')
}

/**
 * Convert components to tellraw JSON parts.
 * Semantics of message_builder.build() + ai_message_sender.to_clickable_text:
 * empty text becomes " " (the component compression of a_i_message_sender.py:80-84).
 */
function componentsToTellraw(components) {
  return components.map((c) => {
    const part = { text: c.text === '' ? ' ' : String(c.text ?? '') }
    const action = CLICK_ACTION_MAP[c.clickAction]
    if (action && c.clickValue) {
      part.clickEvent = { action, value: String(c.clickValue) }
    }
    if (c.hoverText) {
      part.hoverEvent = { action: 'show_text', value: String(c.hoverText) }
    }
    return part
  })
}

/**
 * Chat-window rendering: mcserver_handler.apply_chat_style with
 * min_font_rendering_ratio scaling (handler lines 81-92 semantics).
 * Ratio>0 doubles the prefix before truncation.
 */
function renderChat({ prefix = '', content = '', ratio = 0, minRatio = 0.3 }) {
  let p = String(prefix)
  const c = String(content)
  if (ratio > 0) {
    const effective = Math.max(minRatio, ratio) * 2
    const limit = Math.round(230 * effective)
    if (p.length > limit) p = p.slice(0, limit)
  }
  return p + c
}

class McClient {
  /** RCON client speaking the MCQQ packet protocol (login / tellraw / execute). */
  constructor({ host, port, password, logger }) {
    this.host = host
    this.port = port
    this.password = password
    this.logger = logger
    this.socket = null
    this.reqId = 1
    this.pending = new Map()
  }

  connect() {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host: this.host, port: this.port })
      this.socket = socket
      socket.once('connect', () => {
        this._send(3, this.password).then(resolve, reject)
      })
      socket.on('data', (buf) => this._onData(buf))
      socket.on('error', (err) => {
        this.logger?.error?.(`mcqq rcon error: ${err.message}`)
        for (const { reject: rej } of this.pending.values()) rej(err)
        this.pending.clear()
        reject(err)
      })
      socket.on('close', () => {
        this.socket = null
      })
    })
  }

  _onData(buf) {
    while (buf.length >= 4) {
      const len = buf.readInt32LE(0)
      if (buf.length < 4 + len) return
      const id = buf.readInt32LE(4)
      const body = buf.toString('utf8', 12, 4 + len)
      buf = buf.subarray(4 + len)
      const waiter = this.pending.get(id)
      if (waiter) {
        this.pending.delete(id)
        waiter.resolve(body)
      }
    }
  }

  _send(type, body) {
    return new Promise((resolve, reject) => {
      const id = this.reqId++
      const bodyBuf = Buffer.from(body + '\0\0', 'utf8')
      const packet = Buffer.alloc(4 + 4 + 4 + 2 + bodyBuf.length)
      packet.writeInt32LE(packet.length - 4, 0)
      packet.writeInt32LE(id, 4)
      packet.writeInt32LE(type, 8)
      bodyBuf.copy(packet, 12)
      this.pending.set(id, { resolve, reject })
      this.socket.write(packet)
    })
  }

  /** Run a server command (rcon_manager.run_command). */
  async runCommand(command) {
    return this._send(2, String(command))
  }

  /** Send a tellraw message to all players (rcon_manager.send_tellraw). */
  async sendTellraw(components) {
    const json = JSON.stringify(componentsToTellraw(components))
    return this.runCommand(`tellraw @a ${json}`)
  }

  /** Query the server version (rcon_manager.server_version). */
  async serverVersion() {
    return this.runCommand('version')
  }

  disconnect() {
    this.socket?.destroy()
    this.socket = null
  }
}

module.exports = {
  McClient,
  componentsToTellraw,
  stripMinecraftFormattingCodes,
  renderChat,
  CLICK_ACTION_MAP,
}
