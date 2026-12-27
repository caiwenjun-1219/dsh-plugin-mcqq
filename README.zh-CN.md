# Minecraft 鹊桥（QueQiao）DSH 插件

把 [QueQiao](https://github.com/17TheWord/QueQiao)（MC 服务端 Mod/Plugin）接入 DeepSeek Harness 智能体。

QueQiao 是 Minecraft 服务端的 WebSocket 消息中枢：分发玩家事件（聊天/加入/离开/死亡/成就/指令），并提供广播、私聊、标题、RCON 命令等 API。本插件作为 QueQiao 的 WebSocket 客户端对接，实现 **玩家聊天 → AI → 游戏内广播**，并支持 AI 执行 RCON 命令。

## 功能

- **玩家聊天进模型**：QueQiao 的 `PlayerChatEvent` 事件携带完整玩家上下文（昵称、UUID、服务器名、时间戳）送入 DSH 智能体。
- **AI 回复广播回游戏**：AI 的回答通过 QueQiao `broadcast` 接口发回 Minecraft 聊天（支持 Minecraft JSON 文本组件：颜色、悬浮提示、可点击动作）。
- **RCON 命令支持**：AI 可通过 `mcqq_rcon` 工具或聊天内 `/mcqq rcon <命令>` 执行服务器命令（`/list`、`/give`、`/tp` 等），并拿到执行结果。
- **通知事件感知**：玩家加入/离开/死亡/成就/执行指令等通知事件也送入模型，让 AI 了解服务器动态。
- **`/mcqq` 管理指令**：help、status、check、rcon、temp、unbind。
- **按服务器隔离的滚动会话上下文**。

## 安装

把本目录作为 bundle 安装（Plugin Manager → 本地目录安装），然后启用 `dsh-plugin-mcqq`。
配置项见 `config.schema.json`。

## 配置

- `queqiaoUrl` —— QueQiao WebSocket 服务端地址（默认 `ws://127.0.0.1:8080`）。
- `selfName` —— 对接端名称，通过 `x-self-name` 请求头发送，必须与 QueQiao `config.yml` 的 `server_name` 一致。
- `accessToken` —— 可选鉴权令牌，与 QueQiao `config.yml` 的 `auth_token` 一致（为空则不发）。
- `reconnectInterval` / `reconnectMaxTimes` —— 断线重连间隔（秒）与最大次数（0 = 不限）。
- `sessionLimit` / `maxMessageLength` —— 会话上下文窗口与消息切割长度。

## 使用

1. 在 Minecraft 服务器安装 [QueQiao](https://github.com/17TheWord/QueQiao) 插件/Mod，`config.yml` 启用 `websocket_server`（如 `host: 0.0.0.0, port: 8080`），并设置 `server_name`（如 `MyServer`）。
2. 安装并启用本 bundle，配置 `queqiaoUrl` 指向 QueQiao 的 WebSocket 地址，`selfName` 填 QueQiao 配置的 `server_name`。
3. 在游戏内聊天与 AI 对话；AI 回复以 `[AI] ` 前缀广播到全服聊天。
4. `@机器人`/直接提问即触发 AI 回复（当前实现为所有聊天进模型，由 agent 决定是否回复）。
5. `/mcqq help` 查看管理指令；`/mcqq rcon list` 测试 RCON。

## QQ 群消息同步

QueQiao 本身不直接对接 QQ。要让 QQ 群消息进入 MC 聊天并被 AI 读到，可在 QueQiao 生态中搭配任一对接端（如 [nonebot-plugin-mcqq](https://github.com/17TheWord/nonebot-plugin-mcqq)、[mc-plugin](https://github.com/CikeyQi/mc-plugin) 等）：它们把 QQ 群消息转发进 QueQiao 广播接口、把 MC 聊天事件转发回 QQ 群。AI 只要监听 QueQiao 频道消息就能看到 QQ 群同步进来的内容并参与讨论。

## 说明

- 唯一运行时依赖是 `ws`（npm）。
- 协议参考 [QueQiao 文档](https://queqiao-docs.pages.dev/api/v2/)（V2：`{api, data, echo}` JSON 帧）。
