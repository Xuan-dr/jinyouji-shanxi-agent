# 晋游记 · 山西旅行智能体

一个可以直接试用的山西旅行 AI 智能体：能对话、能语音、能查景点细节、能排逐日路线。部署者可以用 `.env` 配置厂商 API；访客也可以直接在页面里填写自己的 OpenAI 兼容模型 API，Key 只在服务端使用。

预览地址（本机服务已启动）：<http://127.0.0.1:4173>

手机可以先安装为 PWA：用 Chrome 安卓版 / iOS Safari 的“安装应用 / 添加到主屏幕”，它会以独立窗口打开。也可以用 GitHub → Render 免费部署，不再依赖本机。

## 现在能做什么

- **景点问答**：内置 11 个地市、60 处山西核心景点，包含看点、建议时长、参考门票、开放时间、最佳时段和避坑提醒。
- **路线规划**：按天数、同行人（父母/亲子/轻松/紧凑）和兴趣（古建、晋商、黄河、太行、礼佛）生成逐日路线；支持自定义城市与景点、出发地、跨城交通、住宿落点和费用估算。
- **多轮追问**：路线生成后可问“第二天怎么安排”“门票大概多少”“住宿呢”“轻松一点”；景点回答后可继续问“门票”“几月去最好”“怎么去”。
- **语音对话**：
  - 手机/触屏默认使用后端录音识别：点麦克风后显示录音计时，说完再点“结束并识别”（后端用 Vosk 本地模型或厂商 ASR 转写）；
  - 桌面浏览器优先用 Web Speech API 实时转写；识别服务不可用或失败时自动降级到后端录音识别；
  - 回答以流式文字逐步出现，同时逐句朗读（浏览器 TTS 或后端厂商 TTS）；
  - 语音回答结束后自动继续聆听；点麦克风或“打断”可立即停止朗读并再次说话。
- **知识库侧栏**：按城市筛选、搜索、打开景点知识卡；移动端变为侧滑抽屉。
- **模型接入**：OpenAI 兼容的 `/chat/completions`，支持 DeepSeek、OpenAI、硅基流动、Groq 等；调用失败时自动回落本地演示引擎，并明确提示。
- **访客自带 API**：页面右上角点“接入 API”，每个访客可以填写自己的 Base URL、模型和 Key；后端测试通过后才启用，Key 不回显、不写前端存储，按浏览器访客 Cookie 隔离。
- **语音 API 接入**：`/audio/transcriptions` 与 `/audio/speech` 都由后端代理，前端不接触厂商 Key。

## 启动

环境：Node.js 20+；可选 Python 3 + `vosk` + `ffmpeg`（用于本地中文语音识别）。

```bash
cd /root/workspace/shanxi-agent
node server.js
# 打开 http://127.0.0.1:4173
```

端口和绑定地址可用环境变量调整：

```bash
PORT=4173 HOST=127.0.0.1 node server.js
```

`HOST=127.0.0.1` 只允许本机访问；如需手机上的其他局域网设备或调试工具访问，可设为 `0.0.0.0`（请只在可信网络使用）。

## 部署为长期在线服务（Render）

不想让服务一直挂在手机上，可以直接用 GitHub 仓库部署到 Render 的免费 Web Service，不需要购买服务器：

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Xuan-dr/jinyouji-shanxi-agent)

1. 点击上面的按钮，用 GitHub 账号登录 Render（没有 Render 账号时按提示用 GitHub 注册）。
2. 确认创建 Blueprint 里的一个 Free Web Service，等待 Docker 构建完成。
3. 得到 `https://<服务名>.onrender.com` 后，手机浏览器就能使用，不再依赖这台手机。

部署配置在 [render.yaml](render.yaml) 和 [Dockerfile](Dockerfile)：容器会安装 Python / ffmpeg / Vosk 并在构建时下载中文小模型；`HOST=0.0.0.0`。Render 免费实例的限制：**0.1 CPU / 512 MB，大约 15 分钟无访问会休眠，重新唤醒约 1 分钟**（见 [Render 免费实例说明](https://render.com/docs/free)）。个人 API 配置只保存在进程内存中，所以免费实例休眠/重启后，访客需要重新填写自己的 API；如果要做成长期稳定、不休眠的站点，应升级实例或用常驻保活方案。

### 手机 App（PWA）

页面已内置 PWA：

- `public/manifest.webmanifest`：应用名称、图标、独立窗口、主题色；
- `public/icons/`：192 / 512 / maskable / Apple touch 图标；
- `public/sw.js`：仅缓存页面外壳，`/api/*` 始终走网络。

在 HTTPS 下用 Chrome 安卓版打开，菜单中的“安装应用”或“添加到主屏幕”即可生成桌面图标；iOS Safari 用“共享 → 添加到主屏幕”。它仍是网页应用，不是独立 APK。如果一定要安卓 APK，需要后续用 Android 构建环境或 PWA 打包服务单独处理。

## 接入厂商 API

复制 `.env.example` 为 `.env`，填写后重启服务。完整示例见 [.env.example](.env.example)。

### 大模型（当前最有用的一项）

```dotenv
LLM_API_KEY=sk-...
LLM_BASE_URL=https://api.deepseek.com/v1
LLM_MODEL=deepseek-chat
```

- 需要 OpenAI 兼容的 `/chat/completions` 流式接口。
- 换成 OpenAI：`LLM_BASE_URL=https://api.openai.com/v1`，模型例 `gpt-4.1-mini`。
- 后端调用模型时，会先注入山西知识库命中内容、当前结构化行程和本会话的上一版行程，并要求模型不要把已经确定的逐日方案改掉。
- 模型调用失败（网络错误、限流、Key 错误、超时）时自动使用本地演示引擎兜底，事件流里会发送 `meta`（`mode: "demo", fallback: true`）和一句 `notice`。
- `FORCE_DEMO=1` 可以强制不调用大模型。

### 访客自带的 API（页面内）

如果希望“每个使用者用自己的 Key”，不需要改 `.env`：在页面顶部点“接入 API”，填写 OpenAI 兼容的 Base URL、模型名称和 Key，后端会先用一条很短的请求测试，通过后才保存并启用。

- 预置了 DeepSeek、OpenAI 和自定义兼容接口；Base URL 与模型名称都可以改。
- 每个浏览器用随机 `HttpOnly` 访客 Cookie 隔离，每个访客最多保存一份配置；不会看到别人的 Key。
- Key 只存在 Node 进程内存中，不会回传到页面或写进日志；服务重启或 24 小时不用后会失效。
- 个人 API 优先于 `.env` 中的全局模型配置；`FORCE_DEMO=1` 时会禁止保存个人 API。
- 只接受 HTTPS 公网地址；拒绝 `localhost`、本机和内网地址，测试请求也不跟随重定向（本地联调可临时设置 `USER_API_ALLOW_PRIVATE=1`）。
- 目前个人 API 只用于聊天/路线问答；语音识别与合成仍走部署服务器的 Vosk、浏览器语音或 `.env` 里的全局 ASR/TTS 配置。

### 语音识别（可选）

```dotenv
ASR_API_KEY=...
ASR_BASE_URL=https://api.openai.com/v1
ASR_MODEL=whisper-1
```

后端会把浏览器录下来的音频发送到 `<ASR_BASE_URL>/audio/transcriptions`；`ASR_BASE_URL` 不填时默认跟大模型一致。前端不会收到 Key。

### 语音合成（可选）

```dotenv
TTS_API_KEY=...
TTS_BASE_URL=https://api.openai.com/v1
TTS_MODEL=tts-1
TTS_VOICE=alloy
```

后端代理 `<TTS_BASE_URL>/audio/speech`。未配置时使用浏览器自身的 `speechSynthesis`；配置后前端会优先请求后端 TTS，失败时回退到浏览器朗读。

> 这里的厂商适配使用 OpenAI 兼容协议，而不是每家厂商的私有协议；如果对接火山、通义、讯飞、MiniMax 等私有接口，需要再加一个小的适配层。

## 本地语音识别（Vosk）

本地预览环境已经准备好：

- `ffmpeg`（转码浏览器录音）
- Python `vosk`
- `models/vosk-model-small-cn-0.22`（约 66 MB 的小模型）

从零开始准备可以运行：

```bash
bash scripts/setup-voice.sh
```

不用本地识别时，把 `.env` 里的 `LOCAL_ASR=0` 即可；这不影响浏览器实时识别和厂商 ASR。小模型适合短句和清晰普通话，但没有云端大模型准确；正式产品建议接厂商 ASR。

## API 一览

### `GET /api/status`

返回当前运行模式、模型信息、知识库数量，以及语音能力：

```json
{
  "mode": "demo",
  "voice": {
    "asr": { "mode": "local", "vendor": false, "local": true },
    "tts": { "mode": "browser", "vendor": false }
  }
}
```

### `GET /api/settings`

返回当前浏览器访客的个人 API 配置摘要（不包含 Key 本身），以及当前生效的模型模式。

### `POST /api/settings`

请求体 `{ "baseUrl": "https://api.deepseek.com/v1", "model": "deepseek-chat", "apiKey": "sk-..." }`。后端会验证地址安全性、并发一条测试请求，成功后才按访客保存。已保存过 Key 时，`apiKey` 可以留空沿用。

### `DELETE /api/settings`

清除当前浏览器访客保存的 API 配置，后续回答回到演示引擎。

### `GET /api/knowledge`

返回 11 个城市、60 处景点摘要、21 种风物。

### `GET /api/attractions/:id`

返回单个景点完整知识卡，例如 `/api/attractions/yungang`。

### `POST /api/chat`

请求体：

```json
{
  "sessionId": "一个稳定的会话 id",
  "voice": false,
  "messages": [
    { "role": "user", "content": "帮我规划大同、五台山、平遥6天行程" }
  ]
}
```

响应为 SSE（`text/event-stream`），事件包括：

| 事件 | 用途 |
| --- | --- |
| `meta` | 模式、厂商、模型、会话 id、语音能力 |
| `stage` | “理解 / 查阅 / 规划 / 组织回答”等分析步骤的 running / done |
| `sources` | 可作为知识卡片的景点摘要 |
| `plan` | 结构化逐日路线（前端绘制行程卡） |
| `delta` | 回答文字片段 |
| `notice` | 降级、模型中断等提示 |
| `done` / `error` | 结束或错误 |

行程事件完整字段见 `src/planner.js` 的 `planFromBlocks` 返回值。

### `POST /api/voice/transcribe`

请求体是原始音频二进制（`audio/webm`、`audio/mp4`、`audio/wav` 等），`Content-Type` 表示格式。返回：

```json
{ "text": "大同有什么好玩的", "engine": "local-vosk" }
```

### `POST /api/voice/synthesize`

请求体 `{ "text": "要朗读的一小段文字" }`，返回 `audio/mpeg` 等厂商音频流。未配置 TTS 时返回 503。

## 目录结构

```text
shanxi-agent/
├── server.js                  HTTP、SSE、会话与静态文件
├── src/
│   ├── config.js              .env 读取与能力开关
│   ├── knowledge.js           知识检索、实体抽取、数据序列化
│   ├── data/                  城市、景点、风物的结构化数据
│   ├── analyzer.js            意图识别、上下文追问、路线参数
│   ├── planner.js             逐日积木、路线模板、定制路线
│   ├── demo-engine.js         不调用大模型时的回答生成
│   ├── llm.js                 厂商模型 message 组装与流式读取
│   ├── voice.js               厂商 ASR/TTS 代理与本地 Vosk 调用
│   ├── user-config.js         访客自带 API 的隔离、校验与连接测试
│   ├── voice_worker.py        Vosk + WAV 转写 worker
├── public/
│   ├── index.html
│   ├── styles.css             移动端优先的界面样式
│   ├── app.js                 对话、语音、知识卡片与行程卡交互
│   ├── manifest.webmanifest   PWA 安装清单
│   ├── sw.js                  PWA 离线外壳
│   ├── icons/                 PWA 应用图标
│   └── favicon.svg
├── scripts/
│   ├── setup-voice.sh
│   └── smoke-test.js
├── models/                    Vosk 模型（本地运行用，Git 忽略；Docker 构建时下载）
├── Dockerfile                  Render / 容器部署镜像
├── render.yaml                Render Blueprint（免费 Web Service）
├── .env.example
└── README.md
```

## 设计与实现说明

- **知识库检索**：当前没有引入向量数据库；用别名/城市/主题标签做轻量检索，再配合模型上下文。优点是零依赖、可预测，缺点是问法很绕时需要模型兜底。
- **路线分段**：`src/planner.js` 把“一个可执行的旅行日”做成积木（例如“云冈石窟与大同古城”“应县木塔与朔州崇福寺”），模板负责组合，`buildCustomPlan` 根据用户点名的城市/景点重新拼装，优先少折返顺序，并能补足点名的景点。
- **路线卡与回答文字分工**：移动端 / 桌面端逐日细节由行程卡承担；回答正文负责总览、每日一句话和提醒，避免文字和卡片重复。
- **语音状态机**：手机/触屏默认后端录音，界面持续显示录音计时和“结束并识别”；桌面优先浏览器实时转写，出错自动切后端录音。权限拒绝、无语音和转写失败都有明确反馈。
- **访客 API 隔离**：`src/user-config.js` 用 HttpOnly 访客 Cookie + 服务端内存保存个人 API；保存前做 HTTPS、DNS 公网地址检查和测试请求，API Key 不回显、不写日志。
- **Key 安全**：全局 Key 只在服务端 `.env` 读取；个人 Key 只在服务端内存中；`/api/status`、`/api/settings` 都不回传完整 Key；浏览器只访问同源的 `/api/*`，不会直接调用厂商接口。
- **兜底策略**：大模型失败 → 本地演示引擎；后端 TTS 失败 → 浏览器 TTS；浏览器实时转写失败 → 后端录音识别；浏览器朗读不可用 → 文字展示并禁用自动朗读。

## 限制（预览阶段，真实产品需要继续补）

1. **知识库是精选 60 处核心景点，不是字面意义上的“山西每一个景点”**。山西国保单位数量多，且小众点位信息变化频繁，后续应继续扩充，并接开放数据/检索服务。当前每个景点的票价、开放时间也都标注为“参考价”。
2. **演示引擎是规则与本地知识库，不调用厂商 API**。访客可以在页面里接入自己的模型 API；如果部署者也希望默认使用真实模型，需要在 `.env` 配置全局 Key。
3. **本地 Vosk 小模型是手机录音识别的默认后端**，对专有名词和口音识别有限；生产建议接厂商 ASR（目前厂商 ASR 通过部署者 `.env` 全局配置）。
4. **浏览器朗读依赖系统语音包**。部分 WebView 或无中文语音包的浏览器可能没有朗读音色；这时会禁用自动朗读，可在 `.env` 配 `TTS_API_KEY` 接厂商 TTS。
5. **厂商适配是 OpenAI 兼容协议**；需要私有协议时再封装。
6. **没有登录、数据库、真实票务、实时班次/天气接口**；会话上下文与个人 API 配置都保存在进程内存里，重启即清空，多用户共用时没有账号级鉴权。
7. **没有做全双工语音检测**。手机录音识别需要用户点一次“结束并识别”；语音回答流式文字 + 逐句朗读后自动续听，点麦克风/打断可随时停止。
8. **没有速率限制与审计**。公开部署前需要加限流、监控、滥用防护和隐私政策。
9. **个人 API Key 目前只存在内存，没有加密持久化或账号体系**；正式产品应接入登录、加密数据库和 Key 管理策略。
10. **个人 API 目前只支持模型，不支持个人语音 API**；需要个人 ASR/TTS 时还要再扩展设置接口与语音路由。
11. **Render 免费实例不是真正的常驻服务**：15 分钟无访问会休眠，重启后内存中的个人 API 配置和会话上下文会丢失；语音识别在 0.1 CPU 上也会比较慢。
12. **手机端目前是 PWA，不是独立 APK**：可以安装到主屏幕，但仍需访问部署后的 HTTPS 站点；真正 APK 需要另行打包。

## 测试

```bash
node scripts/smoke-test.js
```

脚本会临时启动一个演示模式服务（端口 4191），验证状态、知识库、景点详情和一条流式路线问答，结束后自动关闭。个人 API 与语音的状态机另外通过浏览器/模拟厂商接口做了端到端验证。

## 源码速查

- 路线模板：`PRESETS`（`src/planner.js`）
- 可执行日积木：`DAY_BLOCKS`（`src/planner.js`）
- 意图与上下文：`analyzeQuery`（`src/analyzer.js`）
- 模型提示词：`buildSystemPrompt`（`src/llm.js`）
- 语音状态机：`startListening`、`startBrowserRecognition`、`startServerRecording`、`startChatStream`（`public/app.js`）
- 访客 API：`ensureVisitorCookie`、`savePersonalApi`、`getTurnContext`（`src/user-config.js`）
- 行程卡渲染：`buildPlanHtml`（`public/app.js`）
