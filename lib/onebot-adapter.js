'use strict'
// OneBot adapter: group-message semantics of the MCQQ reference plugin
// (inbound group handling) and broadcast semantics of its broadcast sender
// (per-component sends, {time}=HH:MM).

const STRIP = (s) => String(s ?? '').replace(/§[0-9a-fk-or]/gi, '')

/**
 * Map a QQ permission integer to the MCQQ role:
 * 1048576 bit => owner, 196608 (192|64) => admin.
 */
function mapRole(perm) {
  const p = Number(perm) || 0
  if ((p & 1048576) !== 0) return 'owner'
  if ((p & 196608) === 196608) return 'admin'
  return 'member'
}

/** Extract plain text from a OneBot message array (text + at segments). */
function extractText(message) {
  if (typeof message === 'string') return message
  if (!Array.isArray(message)) return ''
  let out = ''
  for (const seg of message) {
    if (seg.type === 'text') out += seg.data?.text ?? ''
    else if (seg.type === 'at') out += `@${seg.data?.qq ?? ''}`
  }
  return out
}

/** Whether the bot itself is mentioned (at segment with qq == self id or 'all'). */
function isMentioned(message, selfId) {
  if (!Array.isArray(message)) return false
  return message.some(
    (seg) =>
      seg.type === 'at' &&
      (String(seg.data?.qq) === String(selfId) || seg.data?.qq === 'all'),
  )
}

/**
 * Build the AI reply message components:
 * plain text with optional § formatting, replies, hover, click and actions.
 */
function buildAiComponents(text, opts = {}) {
  const components = []
  if (opts.replyText) {
    components.push({ text: String(opts.replyText), hoverText: opts.hoverText || '' })
  }
  components.push({ text: STRIP(text) })
  for (const action of opts.actions || []) {
    components.push({
      text: '',
      clickAction: action.action,
      clickValue: action.value,
      hoverText: action.hoverText || '',
    })
  }
  return components
}

/** Long-message slicing: split by length. */
function sliceLong(text, maxLen = 200) {
  const s = String(text ?? '')
  if (s.length <= maxLen) return [s]
  const out = []
  for (let i = 0; i < s.length; i += maxLen) out.push(s.slice(i, i + maxLen))
  return out
}

/**
 * Broadcast one message to all bound QQ groups (rich broadcast):
 * each component goes as its own message, 0.1s apart, with {time} replaced.
 */
async function broadcastToGroups(server, groupIds, components, { intervalMs = 100 } = {}) {
  let any = false
  for (const groupId of groupIds) {
    for (const component of components) {
      const text = String(component.text ?? '').replace(/\{time\}/g, new Date().toTimeString().slice(0, 5))
      server.sendAction('send_group_msg', {
        group_id: Number(groupId),
        message: [{ type: 'text', data: { text } }],
      })
      any = true
      if (intervalMs > 0) await new Promise((r) => setTimeout(r, intervalMs))
    }
  }
  return any
}

/** Custom rich broadcast (send_custom_rich_broadcast). */
async function sendCustomRichBroadcast(server, groupIds, textContent, clickValue, hoverText, clickAction = 'SUGGEST_COMMAND') {
  return broadcastToGroups(server, groupIds, [
    { text: textContent, clickValue, hoverText, clickAction },
  ])
}

module.exports = {
  mapRole,
  extractText,
  isMentioned,
  buildAiComponents,
  sliceLong,
  broadcastToGroups,
  sendCustomRichBroadcast,
}
