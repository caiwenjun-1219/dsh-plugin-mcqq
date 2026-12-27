# Minecraft QueQiao bridge (DSH plugin)

Bridges [QueQiao](https://github.com/17TheWord/QueQiao) (a Minecraft server Mod/Plugin) to a
DeepSeek Harness agent.

QueQiao is the WebSocket message hub for Minecraft servers: it dispatches player events
(chat/join/quit/death/achievement/command) and offers APIs for broadcast, private message,
title, action-bar and RCON command. This plugin connects to QueQiao as a WebSocket client and
implements **player chat → agent → in-game broadcast**, with RCON command support.

## What it does

- **Player chat reaches the model**: QueQiao's `PlayerChatEvent` carries full player context
  (nickname, uuid, server name, timestamp) into the DSH agent.
- **Agent replies broadcast back**: replies go out via QueQiao `broadcast` (Minecraft JSON text
  components: color, hover, click actions).
- **RCON command support**: the agent can run server commands (`/list`, `/give`, `/tp`, ...) via
  the `mcqq_rcon` tool or `/mcqq rcon <command>` in chat, and get the output.
- **Notice event awareness**: join/quit/death/achievement/command notices also reach the model.
- **`/mcqq` admin commands**: help, status, check, rcon, temp, unbind.
- **Per-server isolated rolling conversation context**.

## Install

Install this directory as a bundle in Plugin Manager (Local directory installation), then enable
`dsh-plugin-mcqq`. Configure through the plugin row's config (see `config.schema.json` for every field).

## Configure

- `queqiaoUrl` — QueQiao WebSocket server URL (default `ws://127.0.0.1:8080`).
- `selfName` — adapter name sent in the `x-self-name` header; must match QueQiao's `server_name`.
- `accessToken` — optional Bearer token matching QueQiao's `auth_token`.
- `reconnectInterval` / `reconnectMaxTimes` — reconnect interval (seconds) and max attempts (0 = unlimited).
- `sessionLimit` / `maxMessageLength` — conversation window and message slicing length.

## Usage

1. Install [QueQiao](https://github.com/17TheWord/QueQiao) on the Minecraft server, enable
   `websocket_server` in `config.yml`, and set `server_name`.
2. Install and enable this bundle, point `queqiaoUrl` at the QueQiao WebSocket address and set
   `selfName` to QueQiao's `server_name`.
3. Chat in-game to talk to the agent; replies broadcast to all players with an `[AI] ` prefix.
4. `/mcqq help` lists admin commands; `/mcqq rcon list` tests RCON.

## QQ group message sync

QueQiao does not talk to QQ directly. To sync QQ group messages into MC chat (where the agent can
read them), pair this with any QueQiao adapter in the ecosystem (e.g.
[nonebot-plugin-mcqq](https://github.com/17TheWord/nonebot-plugin-mcqq),
[mc-plugin](https://github.com/CikeyQi/mc-plugin)): they forward QQ group messages into QueQiao
broadcast and MC chat events back to QQ groups. The agent simply listens to the QueQiao channel.

## Notes

- `ws` (npm) is required at runtime; it is the only dependency.
- Protocol reference: [QueQiao docs](https://queqiao-docs.pages.dev/api/v2/) (V2: `{api, data, echo}` JSON frames).
