# 进展与结论

日期：2026-08-20  
工作区：`D:\vibe_coding\Qwen-Dream-Skin`

## 千问办公适配（2026-08-21）

分支：`feat/qwenwork-skin`  
产品改为只服务 **QwenWorkCN**（Electron 37），不再注入 `qianwen.exe`。

### CDP 冒烟（SPIKE_PASS）

启动：`node scripts/start.mjs --once --no-tray --foreground`  
调试口 **没有被丢掉**，不需要 `--remote-allow-origins`。

当时 `/json/list`：

| type | title | url | 是否注入 |
|---|---|---|---|
| page | QwenWorkCN | `file:///.../out/renderer/index.html#windowId=main` | **要（主窗）** |
| page | Voice Input | `file:///.../out/renderer/voice-overlay.html` | 否 |

主窗 1320×800。稳定标记：`[data-voice-input-target="chat-input"]`、`.chat-input-editor-text`。禁止 radix id 与 Tailwind。

`scripts/qwenwork-spike.mjs`：皮肤 `pointer-events: none`，`elementFromPoint` 打在输入框内部（`hitInsideInput=true`，`hitIsSkin=false`）。未改 `app.asar`。

---

日期：2026-08-20  
工作区：`D:\Vibe_Coding\qianwen-dream-skin`  
参考上游：[Fei-Away/Codex-Dream-Skin](https://github.com/Fei-Away/Codex-Dream-Skin)（MIT）  
同类先例：[zhouwei713/WorkBuddy-Dream-Skin](https://github.com/zhouwei713/WorkBuddy-Dream-Skin)（同一 CDP 模式，按目标 App 重写适配层）

## 结论

**方案可行。** 可以按 Codex-Dream-Skin 的模式做「只支持千问桌面 App」的换肤工具：

1. 千问接受 `--remote-debugging-port`，本机 `127.0.0.1:9335/json/list` 有返回。
2. 主界面 target 能定位，可用 CDP `Runtime.evaluate` 改 DOM / CSS。
3. 已在实机注入全窗背景层：`pointer-events: none`，`elementFromPoint` 打在输入框内部，不是皮肤上。
4. 不需要、也没有修改 `D:\software\QianwenApp`。

**不能**把 Codex-Dream-Skin 换个 exe 路径就跑。Windows 版写死商店包 `OpenAI.Codex`，DOM/CSS 也全是 Codex 选择器。

## 千问客户端是什么

`D:\software\QianwenApp` 是 **Chromium / 夸克系** 桌面客户端，不是 Electron。

依据：

- 根目录 `qianwen.exe` + `unins000.exe`（普通安装包，不是微软商店）
- 内核在 `4.1.0.175\qianwen.dll`（约 280MB）
- 有 `quark_app_shared.dll`、`resources.pak`、`WidevineCdm`、`v8_context_snapshot.bin`
- **没有** `app.asar` / Electron
- 同时带 `AliSafeProxy.dll`、`SecurityGuardSDK64.dll`、`anti_piracy_sdk.dll`
- `qianwen.dll` 内含 `remote-debugging-port` 字符串；命令行实测 **没有被丢掉**

产品形态是「夸克壳 + 线上页面」，主 UI 在 `https://www.qianwen.com/...`，不是本地 `app://`。皮肤会跟网页发版一起坏，不只跟客户端 `4.1.0.175` 坏。

## CDP 冒烟（用户实机）

启动：

```powershell
& "D:\software\QianwenApp\qianwen.exe" --remote-debugging-port=9335 --remote-debugging-address=127.0.0.1
Invoke-RestMethod http://127.0.0.1:9335/json/list
```

当时看到的 target：

| type | title | url | 是否注入 |
|---|---|---|---|
| other | 千问-Qwen最新模型体验-通义千问 | `https://www.qianwen.com/desktop-pages/launcher?biz_id=ai_qwen` | **要（主界面）** |
| page | AI 截图 | `chrome://ai-desktop-plugin/screenshot/` | 否 |
| other | 共享屏幕和应用 | `chrome://ai-desktop-plugin/screen-share/` | 否 |
| page | 新标签页 | `chrome://newtab/` | 否 |
| service_worker | 扩展后台 | `chrome-extension://...` | 否 |

Codex-Dream-Skin 过滤条件是 `type === "page"` 且 URL 以 `app://` 开头。**原样搬会漏掉千问主窗。**

建议过滤器：

1. URL 匹配 `https://www.qianwen.com/`（桌面页域名以实机为准）
2. `type` 为 `page` **或** `other`
3. DOM 探针命中下面任一稳定标记
4. 排除 `chrome://`、`chrome-extension://`、service worker

## 主窗 DOM 探针

对 launcher target 执行 `Runtime.evaluate` 的结果：

| 标记 | 用途 |
|---|---|
| `body.root-launcher-normal` | 探针 |
| `.qianwen-quark-page-wrapper.chat-page-launcher` | 探针 / 容器 |
| `#chat-input-wrapper` | 输入区外壳 |
| `[role="textbox"]` | 输入框（contenteditable，**不是** textarea） |

不要绑定：

- `chat-room-ZW1u53` 这类 CSS Module 哈希
- `flex w-full rounded-[28px] ...` 这类 Tailwind 工具类

计算样式要点：

- 不透明底色在 `body`：`rgb(247, 248, 250)`
- `#root`、页面 wrapper、输入外壳当时已是透明
- 当时视口 **400×112**，是启动搜索条，不是整屏聊天页

## 注入试验（SPIKE_PASS）

脚本：`inject-spike.mjs`  
报告：`artifacts/spike-report.json`

做了什么：

- 把 `body` 底色改成透明
- 插入 `#qwen-dream-skin-spike`：`position: fixed; inset: 0; z-index: 0; pointer-events: none`
- 蓝青到紫的渐变 + 左上角文案 `Qianwen Dream Skin spike`
- `#root` / 页面容器 `z-index: 1`，输入区 `z-index: 2` 且保持 `pointer-events: auto`

校验（报告原文）：

| 项 | 值 |
|---|---|
| `injected.ok` | true |
| `skinPointerEvents` | none |
| `textboxPointerEvents` | auto |
| `inputWrapPointerEvents` | auto |
| `bodyBg` | `rgba(0, 0, 0, 0)` |
| `layerCoversViewport` | true |
| `hitIsSkin` | false |
| `hitInsideInput` | true |
| `hitTag` | `p`（输入框内部） |
| 视口 | 400×112 |

`Page.captureScreenshot` 超时，没有 PNG。小窗合成器卡住在 WorkBuddy 换肤里也出现过。以 DOM 命中测试和肉眼看启动条为准。

还原方式：刷新 launcher，或退出后用官方图标重开（无调试口则皮肤不会再贴）。当前脚本只改当前文档，没有 `Page.addScriptToEvaluateOnNewDocument`。

## 和 Codex-Dream-Skin 的差异

| | Codex | 千问（本机） |
|---|---|---|
| 壳 | Electron（商店包 `OpenAI.Codex`） | Chromium / 夸克，路径安装 |
| 启动发现 | `Get-AppxPackage` | 直接启动 `qianwen.exe` |
| 主窗 URL | `app://...` | `https://www.qianwen.com/desktop-pages/launcher?...` |
| CDP type | 多为 `page` | 主窗是 `other` |
| 选择器 | Codex 专用合同 | 要新建千问合同 |
| 发版风险 | 客户端改 DOM | 客户端 + 线上网页都会改 |

可复用：CDP 注入循环、主题 zip 契约思路、托盘切换、一键还原、装饰层 `pointer-events: none`、只绑 `127.0.0.1`。

必须重写：进程发现、启动参数、target 过滤、页面探针、CSS、多窗口路由。

## 安全边界（后续实现必须遵守）

- CDP 只绑 `127.0.0.1`，无认证；换肤期间不要跑不信任的本机程序
- 不改安装目录、dll、pak、签名
- 不写 API Key / 登录态 / 中转地址
- 不注入 `chrome://` 与扩展 service worker
- 暂停注入器不会关掉已打开的调试口；完整还原要退出后从官方入口重开

## 常驻注入器（2026-08-20 下午）

入口：`scripts/injector.mjs`  
逻辑：`lib/targets.mjs`、`lib/probe.mjs`、`lib/skin.mjs`、`lib/injector.mjs`  
对照：隔壁 `WorkBuddy-Dream-Skin` 的 watch 循环，见 [REFERENCES.md](./REFERENCES.md)

行为：

- 轮询 `http://127.0.0.1:9335/json/list`
- 只收 `page` / `other` 且 URL 在 `qianwen.com`、调试口在 loopback 的 target
- DOM 探针命中稳定标记才注入；失败打印 `skip ...: no-stable-markers`，不贴 `chrome://` / 扩展
- 监听 `Page.loadEventFired`，刷新后再探针再贴

实机 `--once`：只注入了 launcher `9BE6F48A...`（`https://www.qianwen.com/desktop-pages/launcher?...`），同列表里的 `chrome://newtab/`、截图页、screen-share、两个 service worker 都没贴。单元测试：`npm test`（12 pass）。

## 多窗选择器（2026-08-20 傍晚）

合同：`assets/selectors.json`  
抓取：`scripts/capture-dom.mjs` → `artifacts/dom-capture.json`

| surface | URL | 稳定标记（可绑） | 实机 |
|---|---|---|---|
| launcher | `/desktop-pages/launcher` | `body.root-launcher-normal`、`.chat-page-launcher`、`#chat-input-wrapper` | 400×112，已注入 |
| chat | `https://www.qianwen.com/chat` | `#qianwen-main-area`、`#qw-chat-content`、`#new-nav-tab-wrapper`、`#qianwen-left-panel` | 1520×732，已注入 |

禁止：CSS Module 哈希（`chat-room-ZW1u53`）、Tailwind 工具类、`radix-:` id。只靠 `[role=textbox]` 不够，避免贴到下载页之类。

办公助理没有单独 target；完整对话页就是带侧栏（新建对话 / 云空间 / AI创作）的主界面。

实机 `--once`：`chat` + `launcher` 各贴一次。`npm test` 14 pass。

## 主题包（2026-08-20 傍晚）

默认：`assets/themes/dusk-bloom`（`theme.json` + `background.svg` + 可选 `theme.css`）

- 背景图转 data URL 铺在 `#qwen-dream-skin`，`pointer-events: none`
- 图片必须在主题目录内，单张 ≤ 10MB
- `theme.css` 禁止 `@import` / 远程 `url(http` / `javascript:`
- `--theme-dir` 切换目录

实机 `--once`：加载 `dusk-bloom` 后同时注入 chat + launcher。`npm test` 22 pass。

## 启动器（2026-08-20 傍晚）

入口：`scripts/start.mjs`（`npm start`）  
包装：`scripts/start-qianwen-skin.ps1`  
逻辑：`lib/launch.mjs`

- 解析 `qianwen.exe`：`--exe` / `QIANWEN_EXE` / `D:\software\QianwenApp\qianwen.exe`
- 只杀主进程，丢掉 Chromium `--type=` 子进程
- 调试参数写死 `--remote-debugging-address=127.0.0.1`，拒绝 `0.0.0.0`
- 已有本机调试口则 `reuse`；无调试口的旧进程默认 `restart`；`--no-restart` 拒绝杀进程；端口被别人占用则失败
- `--dry-run` 只打印计划

实机：当时千问已开着调试口，`--dry-run` 给出 `reuse`；`node scripts/start.mjs --once` 复用进程后注入 chat + launcher。`npm test` 40 pass。

## 托盘与还原（2026-08-20 晚）

入口：`npm start` 默认后台注入器 + `scripts/tray.ps1`  
还原：`npm run restore` / 托盘「一键还原（关闭千问）」  
状态：`%LOCALAPPDATA%\QianwenDreamSkin\state.json`

- 托盘菜单：状态、切换主题、一键还原、退出托盘
- 预设：`dusk-bloom`（暮色）、`ink-night`（墨夜）；主题 id 不能带 `..`
- 还原会停注入器并关闭带调试口的千问，然后从官方图标重开；不会杀没有调试口、也没有 state 的官方会话
- `--foreground` 仍可把注入器绑在当前终端

实机：`npm start` 判定 reuse 后托盘状态为「暮色 已启用」；`--theme-dir ink-night` 后状态变为「墨夜 已启用」。`npm test` 53 pass。

## 未做

- 主题 zip 导入 / 安装器
- 稳定截图链路

## 建议的下一步

1. 主题 zip 导入与多套预设 UI。
2. 安装器。
