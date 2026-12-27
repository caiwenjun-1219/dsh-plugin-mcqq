'use strict'
// QueQiao message helpers: build Minecraft JSON text components for the V2 API,
// format incoming events into agent-friendly prompts, and slice long replies.

const STRIP = (s) => String(s ?? '').replace(/§[0-9a-fk-or]/gi, '')

/**
 * Build a plain text component array from a string (supports § formatting stripped).
 * The QueQiao broadcast/send_private_msg `message` field accepts a JSON text component.
 */
function textToComponents(text, { color, prefix } = {}) {
  const parts = []
  if (prefix) parts.push({ text: String(prefix), color: 'aqua' })
  parts.push({ text: STRIP(text), color: color || undefined })
  // remove undefined color key
  return parts.map((p) => (p.color === undefined ? { text: p.text } : p))
}

/**
 * Build AI reply components: optional reply prefix + body + optional hover/click actions.
 */
function buildAiComponents(text, opts = {}) {
  const components = []
  if (opts.replyText) {
    components.push({ text: String(opts.replyText), color: 'gray' })
    if (opts.hoverText) {
      components.push({ text: ' ', hoverEvent: { action: 'show_text', value: String(opts.hoverText) } })
    }
    components.push({ text: ' ' })
  }
  components.push({ text: STRIP(text) })
  for (const action of opts.actions || []) {
    const part = { text: String(action.text ?? '') }
    if (action.hoverText) part.hoverEvent = { action: 'show_text', value: String(action.hoverText) }
    if (action.action && action.value) {
      const CLICK_MAP = { RUN_COMMAND: 'run_command', SUGGEST_COMMAND: 'suggest_command', OPEN_URL: 'open_url', COPY_TO_CLIPBOARD: 'copy_to_clipboard' }
      const mapped = CLICK_MAP[action.action] || action.action
      part.clickEvent = { action: mapped, value: String(action.value) }
    }
    components.push(part)
  }
  return components
}

/**
 * Format a QueQiao PlayerChatEvent into an agent prompt string with full player context.
 * Ref: PlayerChatEvent fields — server_name, server_version, server_type, timestamp,
 * message_id, raw_message, player {uuid, nickname, ...}, message (plain text).
 */
function formatChatEvent(event) {
  const p = event.player || {}
  const name = p.nickname || p.name || p.username || 'unknown'
  const uuid = p.uuid || ''
  const server = event.server_name || 'MC'
  const ts = event.timestamp ? new Date(event.timestamp).toISOString() : ''
  const msg = STRIP(event.message ?? event.raw_message ?? '')
  return `[MC ${server}] ${name}${uuid ? `(uuid:${uuid})` : ''}: ${msg}`
}

/** Format a non-chat notice event (join/quit/death/achievement/command). */
function formatNoticeEvent(event) {
  const p = event.player || {}
  const name = p.nickname || p.name || p.username || 'unknown'
  const server = event.server_name || 'MC'
  const kind = event.event_name || event.notice_type || event.post_type || 'event'
  const detail = event.message || event.raw_message || ''
  return `[MC ${server}] (${kind}) ${name}: ${detail}`
}

/** Long-message slicing: split by length (QueQiao broadcast has no hard limit, but chunk for readability). */
function sliceLong(text, maxLen = 200) {
  const s = String(text ?? '')
  if (s.length <= maxLen) return [s]
  const out = []
  for (let i = 0; i < s.length; i += maxLen) out.push(s.slice(i, i + maxLen))
  return out
}

/** Replace {time} placeholders with current HH:MM (broadcast sender semantics). */
function applyTimePlaceholders(text) {
  return String(text ?? '').replace(/\{time\}/g, new Date().toTimeString().slice(0, 5))
}

module.exports = {
  textToComponents,
  buildAiComponents,
  formatChatEvent,
  formatNoticeEvent,
  sliceLong,
  applyTimePlaceholders,
  STRIP,
}
