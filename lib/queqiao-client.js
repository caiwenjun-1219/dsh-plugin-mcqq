'use strict'
// QueQiao V2 WebSocket API client.
// Connects to a QueQiao server (MC Mod/Plugin) as an external adapter:
//   - sends V2 API calls ({api, data, echo}) to broadcast messages / run RCON
//   - receives V2 events pushed by the server (PlayerChatEvent etc.)
// Ref: https://queqiao-docs.pages.dev/api/v2/

const WebSocket = require('ws')

/**
 * QueQiao WebSocket client.
 * @param {{ url: string, selfName: string, accessToken?: string, logger?: any, reconnectInterval?: number, reconnectMaxTimes?: number }} opts
 */
class QueQiaoClient {
  constructor(opts) {
    this.url = opts.url
    this.selfName = opts.selfName || 'dsh-mcqq'
    this.accessToken = opts.accessToken || ''
    this.logger = opts.logger
    this.reconnectInterval = opts.reconnectInterval ?? 5000
    this.reconnectMaxTimes = opts.reconnectMaxTimes ?? Infinity
    this.ws = null
    this.echoSeq = 1
    this.pending = new Map() // echo -> {resolve, reject, timer}
    this.onEvent = null // (event) => void
    this.onClose = null
    this.reconnectAttempts = 0
    this.closedByUser = false
  }

  connect() {
    return new Promise((resolve, reject) => {
      const headers = { 'x-self-name': this.selfName }
      if (this.accessToken) headers['Authorization'] = `Bearer ${this.accessToken}`
      const ws = new WebSocket(this.url, { headers })
      this.ws = ws

      ws.on('open', () => {
        this.reconnectAttempts = 0
        this.logger?.info?.(`mcqq queqiao connected: ${this.url}`)
        resolve()
      })
      ws.on('message', (data) => this._onMessage(data))
      ws.on('error', (err) => {
        this.logger?.error?.(`mcqq queqiao error: ${err.message}`)
        reject(err)
      })
      ws.on('close', () => {
        this.ws = null
        // Fail all pending requests.
        for (const { reject: rej } of this.pending.values()) rej(new Error('connection closed'))
        this.pending.clear()
        if (typeof this.onClose === 'function') this.onClose()
        if (!this.closedByUser) this._scheduleReconnect()
      })
    })
  }

  _scheduleReconnect() {
    if (this.reconnectAttempts >= this.reconnectMaxTimes) {
      this.logger?.error?.('mcqq queqiao: max reconnect attempts reached')
      return
    }
    this.reconnectAttempts++
    setTimeout(() => {
      if (this.closedByUser) return
      this.connect().catch(() => {})
    }, this.reconnectInterval)
  }

  _onMessage(data) {
    let msg
    try {
      msg = JSON.parse(data.toString('utf8'))
    } catch {
      return
    }
    // Response to a request (has echo + post_type === 'response').
    if (msg.post_type === 'response' && msg.echo != null) {
      const waiter = this.pending.get(String(msg.echo))
      if (waiter) {
        this.pending.delete(String(msg.echo))
        clearTimeout(waiter.timer)
        if (msg.status === 'SUCCESS' || msg.code === 200) waiter.resolve(msg.data ?? msg.message)
        else waiter.reject(new Error(msg.message || 'queqiao request failed'))
      }
      return
    }
    // Pushed event (post_type is e.g. 'message' / 'notice').
    if (typeof this.onEvent === 'function') this.onEvent(msg)
  }

  /** Send a V2 API request and await its response. */
  callApi(api, data = {}, timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('queqiao not connected'))
        return
      }
      const echo = String(this.echoSeq++)
      const timer = setTimeout(() => {
        this.pending.delete(echo)
        reject(new Error(`queqiao api timeout: ${api}`))
      }, timeoutMs)
      this.pending.set(echo, { resolve, reject, timer })
      this.ws.send(JSON.stringify({ api, data, echo }))
    })
  }

  /** Broadcast a message (JSON text component) to all players. */
  broadcast(message) {
    return this.callApi('broadcast', { message })
  }

  /** Send a private message to one player (by uuid or nickname). */
  sendPrivateMsg({ uuid, nickname, message }) {
    return this.callApi('send_private_msg', { uuid: uuid ?? null, nickname: nickname ?? null, message })
  }

  /** Send a title (+ optional subtitle). */
  sendTitle({ title, subtitle, fadeIn, stay, fadeOut }) {
    return this.callApi('send_title', {
      title,
      subtitle: subtitle ?? null,
      fade_in: fadeIn ?? 20,
      stay: stay ?? 70,
      fade_out: fadeOut ?? 20,
    })
  }

  /** Send an action-bar message. */
  sendActionbar(message) {
    return this.callApi('send_actionbar', { message })
  }

  /** Execute an RCON command on the Minecraft server. Returns the command output string. */
  sendRconCommand(command) {
    return this.callApi('send_rcon_command', { command: String(command) })
  }

  disconnect() {
    this.closedByUser = true
    this.ws?.close()
    this.ws = null
    for (const { reject: rej } of this.pending.values()) rej(new Error('client disconnected'))
    this.pending.clear()
  }
}

module.exports = { QueQiaoClient }
