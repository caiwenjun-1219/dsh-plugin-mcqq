# Minecraft QQ bridge

Bridges QQ (OneBot 11) and Minecraft chat for a DeepSeek Harness agent, mirroring
[kterna/astrbot_plugin_mcqq](https://github.com/kterna/astrbot_plugin_mcqq).

## What it does

- QQ group messages reach the agent; the agent's reply is sent back to the Minecraft chat (tellraw, with § formatting).
- Minecraft server events (start/stop, join/leave, chat, command) are broadcast to bound QQ groups.
- `/qq` admin commands in bound groups: help, status, check, bind, syncbind, unbing, temp (same semantics as the AstrBot plugin).
- Per-group isolated conversation context with a rolling window.

## Install

Install this directory as a bundle in Plugin Manager (Local directory installation), then enable
`dsh-plugin-mcqq`. Configure through the plugin row's config (see `config.schema.json` for every field).

## Configure

- `server.rcon` — RCON host/port/password for the MCQQ RCON mode.
- `server.websocket` — WebSocket endpoint of the MC plugin (default `ws://127.0.0.1:32767/mcqq:websocket`).
- `bot.qqId` / `bot.mcName` — identity used in messages.
- `channels` — which events are broadcast (server start/stop, join/leave, chat, command) and the
  Minecraft chat window ratios exactly like `plugins.mcqq` in AstrBot.
- `binds` — initial `groupId -> mcServer` bindings; `/qq bind` adds more at runtime.

## Notes

- `ws` (npm) is required at runtime; it is the only dependency.
- The QQ side speaks standard OneBot 11 forward WebSocket (`/OneBotv11`), so NapCat/Lagrange style
  frameworks can connect directly. Signature verification follows the OneBot 11 spec
  (`X-Signature-Sha256` = HMAC-SHA256 over the raw body with the secret).
