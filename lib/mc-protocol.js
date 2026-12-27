'use strict'
// Minecraft message component model for the QueQiao V2 API.
// The V2 API accepts Minecraft JSON text components directly (no manual tellraw parsing needed),
// so this module keeps only the lightweight helpers used across the plugin.

/** Strip Minecraft § formatting codes. */
function stripMinecraftFormattingCodes(text) {
  return String(text ?? '').replace(/§[0-9a-fk-or]/gi, '')
}

/**
 * Convert a flat component spec ({text, hoverText, clickAction, clickValue}) to a
 * Minecraft JSON text component object suitable for the QueQiao V2 `message` field.
 */
function toTextComponent(c) {
  const part = { text: c.text === '' ? ' ' : String(c.text ?? '') }
  const CLICK_ACTION_MAP = {
    RUN_COMMAND: 'run_command',
    SUGGEST_COMMAND: 'suggest_command',
    OPEN_URL: 'open_url',
    COPY_TO_CLIPBOARD: 'copy_to_clipboard',
  }
  const action = CLICK_ACTION_MAP[c.clickAction] || c.clickAction
  if (action && c.clickValue) {
    part.clickEvent = { action, value: String(c.clickValue) }
  }
  if (c.hoverText) {
    part.hoverEvent = { action: 'show_text', value: String(c.hoverText) }
  }
  return part
}

function componentsToTextJson(components) {
  return components.map(toTextComponent)
}

module.exports = {
  stripMinecraftFormattingCodes,
  toTextComponent,
  componentsToTextJson,
}
