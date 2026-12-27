# Minecraft QueQiao bridge — details

Bridges QueQiao (Minecraft server Mod/Plugin) to a DeepSeek Harness agent: player chat reaches the
model with full player context (nickname, uuid, server name), replies broadcast back to the game,
RCON commands are supported, and `/mcqq` admin commands manage the bridge.

## Functionality

- Player chat (`PlayerChatEvent`) reaches the agent; replies broadcast back via QueQiao `broadcast`.
- Notice events (join/quit/death/achievement/command) reach the model for awareness.
- RCON command execution via QueQiao `send_rcon_command` (tool `mcqq_rcon`, or `/mcqq rcon <cmd>`).
- Per-server isolated rolling conversation context with a window of `sessionLimit` messages.

## Usage

1. Install and enable the bundle in Plugin Manager.
2. Install QueQiao on the Minecraft server and enable its `websocket_server`.
3. Point `queqiaoUrl` at the QueQiao WebSocket address; `selfName` must match QueQiao's `server_name`.
4. Chat in-game to talk to the agent; `/mcqq help` lists admin commands.

## Architecture

```
QQ group <--[adapter e.g. nonebot-plugin-mcqq]--> QueQiao (MC Mod/Plugin) <--ws--> this plugin --> DSH agent
```

The agent receives QueQiao events (player chat with id/uuid, notices) and responds through
`mcqq_say` (broadcast) and `mcqq_rcon` (server commands).
