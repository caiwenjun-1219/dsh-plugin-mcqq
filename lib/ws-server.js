'use strict'
// OneBot 11 forward WebSocket server. Mirrors astrbot_plugin_mcqq
// core/utils/fake_adapter.py (signature check, lines 25-46) and adapter.py
// (OneBotv11 path, access_token, JSON event handling).

const http = require('node:http')
const crypto = require('node:crypto')

/** Verify X-Signature-Sha256 = HMAC-SHA256(secret, raw body), hex (fake_adapter.py:25-46). */
function verifySignature(secret, rawBody, signatureHeader) {
  if (!signatureHeader) return false
  const expected =
    'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex')
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signatureHeader))
}

class OneBotServer {
  /**
   * @param {{ port: number, path?: string, secret?: string, token?: string, logger?: any }} opts
   */
  constructor(opts) {
    this.port = opts.port
    this.path = opts.path || '/OneBotv11'
    this.secret = opts.secret || ''
    this.token = opts.token || ''
    this.logger = opts.logger
    this.sockets = new Set()
    this.onEvent = null
    this.server = null
    this.wss = null
  }

  /** Start the HTTP server and attach the WebSocket upgrade handler. */
  start() {
    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => {
        // Fake adapter accepts POST events too (fake_adapter.py), for HTTP-post bots.
        if (req.method !== 'POST') {
          res.writeHead(404)
          res.end()
          return
        }
        const chunks = []
        req.on('data', (c) => chunks.push(c))
        req.on('end', () => {
          const raw = Buffer.concat(chunks)
          if (this.secret && !verifySignature(this.secret, raw, req.headers['x-signature-sha256'])) {
            res.writeHead(403)
            res.end('signature mismatch')
            return
          }
          try {
            const event = JSON.parse(raw.toString('utf8'))
            this._dispatch(event)
          } catch {
            /* ignore malformed */
          }
          res.writeHead(200)
          res.end('{}')
        })
      })
      this.server.on('upgrade', (req, socket, head) => this._upgrade(req, socket, head))
      this.server.listen(this.port, () => {
        this.logger?.info?.(`mcqq onebot server listening on :${this.port}${this.path}`)
        resolve()
      })
      this.server.on('error', reject)
    })
  }

  _upgrade(req, socket, head) {
    let url = req.url || ''
    const qIndex = url.indexOf('?')
    const pathname = qIndex === -1 ? url : url.slice(0, qIndex)
    if (pathname !== this.path) {
      socket.destroy()
      return
    }
    if (this.token) {
      const auth = String(req.headers.authorization || '')
      const query = qIndex === -1 ? '' : url.slice(qIndex + 1)
      const hasToken =
        auth === `Bearer ${this.token}` || new RegExp(`access_token=${this.token}`).test(query)
      if (!hasToken) {
        socket.destroy()
        return
      }
    }
    const key = req.headers['sec-websocket-key']
    const accept = crypto
      .createHash('sha1')
      .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
      .digest('base64')
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    )
    this.sockets.add(socket)
    let buffer = Buffer.alloc(0)
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk])
      for (;;) {
        const frame = this._decodeFrame(buffer)
        if (!frame) break
        buffer = frame.rest
        if (frame.opcode === 8) {
          socket.destroy()
          return
        }
        if (frame.opcode === 1 || frame.opcode === 2) {
          try {
            this._dispatch(JSON.parse(frame.payload.toString('utf8')))
          } catch {
            /* ignore malformed */
          }
        }
      }
    })
    socket.on('close', () => this.sockets.delete(socket))
    socket.on('error', () => this.sockets.delete(socket))
  }

  _decodeFrame(buf) {
    if (buf.length < 2) return null
    const opcode = buf[0] & 0x0f
    const masked = (buf[1] & 0x80) !== 0
    let len = buf[1] & 0x7f
    let offset = 2
    if (len === 126) {
      if (buf.length < 4) return null
      len = buf.readUInt16BE(2)
      offset = 4
    } else if (len === 127) {
      if (buf.length < 10) return null
      len = Number(buf.readBigUInt64BE(2))
      offset = 10
    }
    const maskLen = masked ? 4 : 0
    if (buf.length < offset + maskLen + len) return null
    let payload = buf.subarray(offset + maskLen, offset + maskLen + len)
    if (masked) {
      const mask = buf.subarray(offset, offset + 4)
      const out = Buffer.allocUnsafe(len)
      for (let i = 0; i < len; i++) out[i] = payload[i] ^ mask[i & 3]
      payload = out
    }
    return { opcode, payload, rest: buf.subarray(offset + maskLen + len) }
  }

  _encodeFrame(payload) {
    const data = Buffer.from(payload)
    let header
    if (data.length < 126) {
      header = Buffer.alloc(2)
      header[1] = data.length
    } else if (data.length < 65536) {
      header = Buffer.alloc(4)
      header[1] = 126
      header.writeUInt16BE(data.length, 2)
    } else {
      header = Buffer.alloc(10)
      header[1] = 127
      header.writeBigUInt64BE(BigInt(data.length), 2)
    }
    header[0] = 0x81
    return Buffer.concat([header, data])
  }

  _dispatch(event) {
    if (typeof this.onEvent === 'function') this.onEvent(event)
  }

  /** Send a OneBot action request (e.g. send_group_msg) to all connected bots. */
  sendAction(action, params = {}) {
    const payload = JSON.stringify({ action, params })
    const frame = this._encodeFrame(payload)
    for (const socket of this.sockets) socket.write(frame)
    return this.sockets.size > 0
  }

  stop() {
    for (const socket of this.sockets) socket.destroy()
    this.sockets.clear()
    this.server?.close()
  }
}

module.exports = { OneBotServer, verifySignature }
