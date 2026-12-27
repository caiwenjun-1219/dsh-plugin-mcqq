# Minecraft QQ 桥（DSH 插件）

把 QQ（OneBot 11）和 Minecraft 聊天接入 DeepSeek Harness 智能体。

## 功能

- QQ 群消息进模型，AI 回复发回 Minecraft 聊天（tellraw，支持 § 格式化）。
- Minecraft 服务器事件（开服/关服、进服/退服、聊天、指令）广播到绑定的 QQ 群。
- `/qq` 管理指令（语义与原插件一致）：help、status、check、bind、syncbind、unbing、temp。
- 按群隔离的滚动会话上下文。

## 安装

把本目录作为 bundle 安装（Plugin Manager → 本地目录安装），然后启用 `dsh-plugin-mcqq`。
配置项见 `config.schema.json`。

## 配置

- `rconHost` / `rconPort` / `rconPassword` —— MCQQ RCON 模式连接参数。
- `onebotPort` / `onebotPath` / `onebotSecret` / `onebotToken` —— OneBot 11 正向 WebSocket 参数。
- `qqId` / `mcName` —— 机器人身份。
- `mcToMinecraft` / `requireBind` / `mcToAiSessionLimit` / `maxMessageLength` —— 行为开关与窗口大小。
- `binds` —— 初始 `群号 -> 服务器名` 绑定；运行时用 `/qq bind` 追加。

## 使用

1. 安装并启用本 bundle。
2. 让 OneBot 11 实现（NapCat/Lagrange 等）连接本插件的 WebSocket 端点（`/OneBotv11`）。
3. Minecraft 服务器侧使用 MCQQ 系列插件（WebSocket 模式），或启用 RCON 模式。
4. 在绑定的 QQ 群里 `@机器人 你好` 与智能体对话；`/qq help` 查看管理指令。

## 说明

- 唯一运行时依赖是 `ws`（npm）。
- QQ 侧只实现了 OneBot 11 正向 WebSocket；HTTP POST（webhook）模式未实现。
- 签名校验按 OneBot 11 规范（`X-Signature-Sha256` = HMAC-SHA256(secret, body)）。
