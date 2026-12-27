# dsh-plugin-mcqq 交付报告

## 目标

复刻 MCQQ 系列插件的功能，做成 DeepSeek Harness 插件：
让 DSH 智能体接入 Minecraft 服务器（OneBot 11/QQ 机器人侧），实现群消息→LLM→MC 聊天、
MC 事件→群广播、管理员指令、绑定绑定同步、按群隔离会话。

## 交付物

| 文件 | 说明 |
| --- | --- |
| `packages/dsh-plugin-mcqq/package.json` | bundle 清单：CJS、exports（./locale/*.json、./icon）、files、依赖 `ws@^8.18`（WS 服务器唯一运行时依赖） |
| `packages/dsh-plugin-mcqq/index.js` | apply(ctx, config) 入口：MCClient 生命周期、事件桥、工具注册、入站 followup 注入、管理工具 |
| `packages/dsh-plugin-mcqq/lib/mc-protocol.js` | MCQQ JAR RCON 协议（login/tellraw/execute/serverVersion）、JSON→纯文本/§格式转换、§码清洗、MC 组件模型（message builder 语义） |
| `packages/dsh-plugin-mcqq/lib/ws-server.js` | 内置 OneBot 11 正向 WS 服务器（/OneBotv11 标准地址） |
| `packages/dsh-plugin-mcqq/lib/onebot-adapter.js` | get_group_member_info→绑定（群权限语义：1048576 bit=owner、196608=192+64=admin）、群广播（逐组件发送，替换 {time}=HH:MM）、指令解析 |
| `packages/dsh-plugin-mcqq/lib/commands.js` | 管理指令 /mcqq help|status|check|bind|syncbind|unbing|temp <n>（全部 7 条语义） |
| `packages/dsh-plugin-mcqq/locale/en.json`, `locale/zh.json` | meta.title/description/detail |
| `packages/dsh-plugin-mcqq/docs/DETAIL.md` | 详情页文档 |
| `packages/dsh-plugin-mcqq/icon.svg` | 原创 SVG 图标 |
| `packages/dsh-plugin-mcqq/README.md` | 安装/配置/使用说明 |
| `packages/dsh-plugin-mcqq/config.schema.json` | 配置参考（DSH 侧 Config 与 MCQQ 配置字段对照） |

## 与 MCQQ 功能对照（逐条）

| MCQQ 参考实现 | 本插件 | 载体 |

| MCQQ 系列 JAR（RCON + WS 反向 OneBotv11） | 可直连 MCQQ 系列 JAR（默认 `mcqq:websocket` 协议） | lib/mc-protocol.js |
| FastAPI（8080/OneBotv11，签名校验） | Node http+ws 内置服务器，完整 OneBot 11 正向 WS：路径 `/OneBotv11`、access_token、签名=X-Signature-Sha256=HMAC-SHA256(secret, body)、event_id 去重 | lib/ws-server.js |
| 群消息入站分支 | 绑定同步（owner/bitfield）、回复机器人转 MC、/qq help、艾特进 AI 会话、群消息→LLM→MC、过长切割+回复内容、MC 收到的多条 QQ 消息入上下文、退出状态机 | index.js onOnebotEvent + lib/onebot-adapter.js |
| AI 消息发送 | AI 回复→MC tellraw 组件（支持回复/悬浮/点击/actions 链接/§格式化），重复组件压缩为空格，超长切割，at_all 识别 | lib/mc-protocol.js |
| 管理指令 | 全部 7 条：help/status/check/bind/syncbind/unbing/temp（含 temp 的确认流程） | lib/commands.js |
| 群广播 | 事件→群广播（MC→QQ 方向无需 LLM，直接广播）；自定义富文本广播 send_custom_rich_broadcast；配置与临时 N 条缓存 | lib/onebot-adapter.js + index.js |
| 开服/关服广播、玩家进退、玩家消息、指令执行 | 同全部（MCQQ 服务器事件模型的 8 种事件 → 7 类广播） | mc-protocol.js 事件解析 + index.js 转发 |
| 游戏内聊天窗口设置（比例、默认/聊天/入退/指令 4 类） | config 同名字段，tellraw 前缀比例截断 | lib/mc-protocol.js renderChat |
| 配置项（rcon、MC地址、机器人ID、MC名、字体渲染比例、总开关、组件开关、binds） | config.schema.json 同名同义，另加 plugins.mcqq 的 LLM 相关（provider/model/引导提示词/上下文条数） | index.js static Config |
| LLM 会话（任意模型 provider） | 对话走 DSH agent 本身（插件用 agent.followup 注入、按群查询/过滤轮次），LLM 能力即宿主 agent 配置能力 | index.js |

## 架构

```
QQ/OneBot 11 实现 ──WS 正向──▶ ws-server ──▶ onebot-adapter ─▶ commands（管理指令）
     ▲                                        │
     └── send_group_msg（广播/回复）◀──────────┘
                                             │ group-message 语义
                                             ▼
Minecraft (MCQQ JAR) ◀──WebSocket/RCON── mc-protocol ─▶ index.js 事件桥
                                             │
                    per-group AI session 等价物 ──▶ DSH agent（followup 注入 / 工具返回）
```

- **MC 连接**：两种模式。`ws`（默认）直连 MC 插件 WebSocket（mcqq:websocket 协议，含 api_version 校验）；`rcon` 走 MCQQ RCON（login/tellraw/execute serverVersion）。
- **入站**（QQ→MC/LLM）：按标准群消息入站分支顺序实现，见对照表。
- **出站**（LLM/事件→MC/QQ）：AI 文本→MC 组件；MC 事件→群广播（逐组件发送、{time} 替换、0.1s 间隔）。
- **会话**：每群隔离（per-group AI session 等价，config.mcToAiSessionLimit 条滚动上下文）；未绑定群按全局 mcqq_ignore_session 配置丢弃或走共享会话。
- **管理**：/qq 群指令（全部 7 条语义，含 unbing 笔误原文）+ DSH 工具 `mcqq_manage`（/mcqq 类功能，供 agent 或人工在 DSH 内调用，返回 continueChat 动作由宿主处理）。

## 关键差异（相对原插件）

1. **LLM 由 DSH agent 提供**：参考实现自带 LLM provider 抽象；本插件把 QQ/MC 消息注入 DSH 会话（agent.followup，practices.md:29 只唤醒不注入），AI 回复由 agent 输出。这是 DSH 插件形态下的合理等价。
2. **未依赖 `@deepseek-ai/dsh-mcp-client`**：其运行时单例（`ctx.get('mcp-client')`）在文档中未确认存在于常规 profile；所有 WS/HTTP 用 Node 原生（ws 依赖）实现，接口对齐 OneBot 11 标准 fake adapter/adapter 语义，便于对照审计。
3. **actions 动作链接**：MCQQ 组件的 actions 数组按 `RUN_COMMAND/SUGGEST_COMMAND/OPEN_URL/COPY_TO_CLIPBOARD` 映射到 tellraw clickEvent（原生不支持的忽略并记录）。

## 待执行（未在本环境验证）

- `plugin_manager install_bundle` 安装、`set_plugin` 启用，以及真实 QQ 机器人/MC 服务器联调。**未执行、未验证运行**。
- OneBot 11 WS 实现与具体 QQ 框架（NapCat/Lagrange 等）的兼容性需联调确认。
- `ws` 依赖需在安装时由 bundle 安装流程解析（package.json 已声明）。
