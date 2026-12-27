# Minecraft QQ bridge — details

Bridges QQ (OneBot 11) and Minecraft chat for a DeepSeek Harness agent. Functional parity with
astrbot_plugin_mcqq: group messages reach the model, replies return to Minecraft, server events are
broadcast to bound groups, and `/qq` admin commands manage bindings.

## Functionality

- QQ group messages reach the agent; the agent's reply is sent back to the Minecraft chat (tellraw).
- Minecraft server events (start/stop, join/leave, chat, command) are broadcast to bound QQ groups.
- `/qq` admin commands: help, status, check, bind, syncbind, unbing, temp.
- Per-group isolated conversation context with a rolling window.

## Usage

1. Install and enable the bundle in Plugin Manager.
2. Point your OneBot 11 implementation at the plugin's WebSocket endpoint (`/OneBotv11`).
3. Connect the Minecraft server with the MCQQ-family plugin (WebSocket mode) or enable RCON mode.
4. In a bound QQ group, send `@机器人 你好` to talk to the agent; `/qq help` lists admin commands.

## Limitations

- QQ side speaks OneBot 11 forward WebSocket only; webhook (HTTP POST) mode is not implemented.
- Verified against the MCQQ protocol reference; live QQ/Minecraft interoperability needs an end-to-end run.
