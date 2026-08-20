# 千问办公 Dream Skin 设计

日期：2026-08-20  
分支：`feat/qwenwork-skin`  
状态：已确认（架构 / 启动与选择器 / 安装包）

## 目标

把本仓库从「千问桌面 App 换肤」改成只服务 **千问办公（QwenWorkCN）**。用户侧对齐 Codex-Dream-Skin：双击 `Setup.exe` 安装，托盘换肤，不改官方安装目录。开发者仍可用 `npm start`。

## 产品身份

| 项 | 值 |
|---|---|
| 显示名 | 千问办公 Dream Skin |
| npm `name` | `qwenwork-dream-skin` |
| 状态目录 | `%LOCALAPPDATA%\QwenWorkDreamSkin` |
| 安装目录 | `%LOCALAPPDATA%\Programs\QwenWorkDreamSkin` |
| 安装器文件名 | `QwenWorkDreamSkin-Setup-vX.Y.Z.exe` |
| 装饰层 DOM id | `qwenwork-dream-skin` |
| 环境变量 | `QWENWORK_EXE`、`QWEN_CDP_PORT`、`QWEN_THEME_DIR` |
| 默认调试端口 | `9335`（仅 `127.0.0.1`） |

仓库文件夹名可以继续叫 `Qwen-Dream-Skin`。本分支不再发现、启动或注入 `qianwen.exe` / `qianwen.com`。

官方应用：

- 安装根：本机实测 `D:\software\QwenWorkCN`
- 入口快捷方式：`Launcher.exe`
- 真正进程：`{installRoot}\{currentVersion}\QwenWorkCN.exe`（Electron 37）
- 版本清单：`{installRoot}\updater.cfg` 的 `currentVersion` + `appExecutableName`

## 架构

沿用现有 Node 骨架，只换适配层：

```text
start.mjs
  → resolve QwenWorkCN.exe（updater.cfg）
  → 必要时关掉无调试口的主进程
  → 带 loopback CDP 参数启动 QwenWorkCN.exe
  → injector.mjs 轮询 /json/list
  → probe 命中稳定标记才注入皮肤
  → tray.ps1 切换主题 / 一键还原
```

不 fork Codex-Dream-Skin，不拷贝它的微软商店包发现、`config.toml` 备份或 `windows/` 脚本。对照的是用户体验和安全边界：当前用户安装、自带 Node、托盘、不改官方文件。

| 保留 | 重写 | 本分支不做 |
|---|---|---|
| 注入循环、主题包契约、`pointer-events: none` 装饰层、托盘、还原事务、loopback CDP | `launch` / `win` 进程发现、target 过滤、DOM 探针、皮肤 CSS、文案与状态目录 | 主题 zip 导入、macOS、画布/写作/幻灯片工作台、代码签名 |

## 启动与 CDP

### 解析可执行文件

`resolveExecutable` 的候选根目录（存在则用）：

1. `--exe` 指向的文件；若是 `Launcher.exe` 或安装根，则按下面规则解析到版本目录里的 `QwenWorkCN.exe`
2. `QWENWORK_EXE`
3. `D:\software\QwenWorkCN`
4. `%LOCALAPPDATA%\Programs\QwenWorkCN`
5. `%ProgramFiles%\QwenWorkCN`

解析规则：

- 若路径是 `QwenWorkCN.exe` 且文件存在，直接用。
- 若路径是安装根或 `Launcher.exe`，读同根目录 `updater.cfg`：  
  `{installPath}\{currentVersion}\{appExecutableName}`。
- `updater.cfg` 缺失或版本目录不存在时，扫描安装根下一层含 `QwenWorkCN.exe` 的目录，取按目录名排序的最后一个。
- 找不到则抛错，提示传入 `--exe`。

启动调试会话时直接 spawn 解析出的 `QwenWorkCN.exe`，不要 spawn `Launcher.exe`（避免丢掉调试参数）。还原后用户从官方「千问办公」快捷方式重开。

### 主进程

`isMainQwenWorkProcess`：

- 文件名大小写不敏感，必须是 `QwenWorkCN.exe`
- `ExecutablePath` 与解析出的 exe 为同一路径
- 命令行不含 `\s--type=`

只停主进程，不杀 GPU / renderer / crashpad。

启动策略与现在相同：已有本机调试口则 `reuse`；在跑但无调试口且允许 restart 则先停再开；`--no-restart` 则拒绝；端口被其他程序占用则失败，不乱杀。

### 调试参数

```
--remote-debugging-port=<port>
--remote-debugging-address=127.0.0.1
```

地址不是 loopback 则拒绝。Electron 37 若 CDP HTTP 能开但 WebSocket 被跨源拦，再追加：

```
--remote-allow-origins=http://127.0.0.1:<port>
```

禁止 `--remote-allow-origins=*`。是否需要第三参数由第一阶段实机冒烟决定，写入 `lib/launch.mjs` 的 `buildDebugArgs`，不要做成用户开关。

## Target 与选择器

过滤（`lib/targets.mjs`）：

1. 必须有 `webSocketDebuggerUrl`，且 host 是 `127.0.0.1` / `localhost` / `::1`
2. `type` 只能是 `page` 或 `other`
3. 排除 `chrome:`、`chrome-extension:`、`about:`、`blob:`、`data:`（除非实机证明主窗被列成某种需放行的内部 URL；Quark 的 `chrome://newtab/` 蒙皮规则默认删除）
4. 允许的 URL 方案以实机 `/json/list` 为准：可能是 `https:`、`file:`、`app:` 或千问办公自定义 scheme（本机 renderer 已出现 `local-file`）。允许列表写死在 `lib/targets.mjs`，用 host / 路径前缀约束，禁止「任意 http(s)」
5. 探针仍未命中稳定标记 → 打印 `skip <id>: no-stable-markers`，不注入

`assets/selectors.json` 在冒烟抓 DOM 之前只放占位 surface `chat`，标记来自实机稳定 id/role，禁止：

- CSS Module 哈希
- Tailwind 工具类
- `radix-:` id

v1 只保证主对话窗。画布、写作、幻灯片、扩展市场等窗口即使出现在 target 列表里，没命中 `chat` 标记就不贴。

皮肤 CSS（`lib/skin.mjs`）在探针合同确定后重写：透明底、全窗 `#qwenwork-dream-skin`、输入区 `z-index` 更高且 `pointer-events: auto`。注入后必须用 `elementFromPoint` 确认点击落在输入框内部，不是皮肤层。

## 主题、托盘、还原

- 预设仍为 `dusk-bloom`（暮色）、`ink-night`（墨夜）；主题包格式不变
- 状态文件 `%LOCALAPPDATA%\QwenWorkDreamSkin\state.json`，字段把 `qianwenPid` 改成 `qwenworkPid`
- 托盘互斥名 `Local\QwenWorkDreamSkinTray`
- 文案：「一键还原（关闭千问办公）」；确认框说明之后从官方图标重开（无调试口）
- 还原：停注入器 → 关掉带本工具调试口的 `QwenWorkCN` 主进程 → 不杀没有调试口、也没有 state 的官方会话
- 脚本改名：`scripts/start-qwenwork-skin.ps1` 替换 `start-qianwen-skin.ps1`；`startQianwen` 改名为 `startQwenWork`

## 安装包

对齐 Codex 的「普通用户双击 Setup.exe」，实现保持本仓 Node 架构。

- Inno Setup 6，`PrivilegesRequired=lowest`，最低 Windows 10 x64
- 默认安装到 `%LOCALAPPDATA%\Programs\QwenWorkDreamSkin`
- 构建脚本下载官方 Node win-x64 zip（固定版本 + 公布的 SHA-256），只打进安装包里的 `runtime/node/`，**不提交** `node.exe` 到 git
- 开始菜单快捷方式：
  - 「千问办公 Dream Skin」→ 启动（后台注入器 + 托盘）
  - 「千问办公 Dream Skin - 还原」→ `restore.mjs`
- 快捷方式用 `RemoteSigned` 调 PowerShell 包装器，不要 `Bypass`
- 覆盖安装保留 `%LOCALAPPDATA%\QwenWorkDreamSkin` 下的主题和 `state.json`
- 卸载：先走还原（关掉调试会话）；还原失败则中止卸载；数据目录默认保留
- 安装器不打包、不修改 `D:\software\QwenWorkCN`；若解析不到 `QwenWorkCN.exe`，向导给出「请先安装官方千问办公」并失败
- v1 不购买代码签名；`docs/install-windows.md` 写明 SmartScreen「更多信息 → 仍要运行」
- 本分支不接 GitHub Release 自动发版流水线；先能在本机编出 Setup.exe

源码用户继续：已装 Node 22+ 时 `npm start` / `npm test`。

## 安全边界

- CDP 只绑 `127.0.0.1`，无认证；文档写明换肤期间不要跑不信任的本机程序
- 不修改官方安装目录、`app.asar`、dll、签名
- 不写 API Key / 登录态 / 中转地址
- 不注入 `chrome://`、扩展 service worker
- 暂停注入器不会关掉已打开的调试口；完整还原后从官方入口重开
- 主题 CSS 继续禁止 `@import`、远程 `url(http`、`javascript:`

## 测试

- 单元测试：`updater.cfg` 解析、主进程过滤、debug 参数、target 分类、探针、还原文案/状态目录
- 实机冒烟（第一阶段，写入 `docs/PROGRESS.md` + `artifacts/` 报告，不提交大图）：
  1. 带调试口启动后 `127.0.0.1:9335/json/list` 有返回
  2. 主窗 target 能定位
  3. 注入层 `pointer-events: none`，`elementFromPoint` 打在输入框内
  4. 官方图标启动的会话没有调试口
- `npm test` 必须在适配层落地后保持全绿，再做安装器

## 实施顺序

1. **CDP 冒烟**：解析 exe、带端口启动、抓 `/json/list` 和主窗 DOM，更新 `selectors.json` 与 target 允许列表。
2. **适配层**：launch / win / targets / probe / skin / restore / tray / README；开发者 `npm start` 可用。
3. **安装器**：Inno 脚本、bundled Node 构建、安装说明。

## 明确不做

- 同时支持千问（`qianwen.exe`）
- 主题 zip / DreamSkin.cc 一键换肤
- macOS / HarmonyOS
- 画布、写作、幻灯片工作台皮肤
- 代码签名证书与 CI 发版
- 修改或替换官方 `QwenWorkCN.exe`

## 风险

- Electron 可能丢掉 `--remote-debugging-port`：冒烟失败则停止适配，不改 `app.asar` 另找后门。
- 主 UI 若在多层 iframe / `local-file` 里，探针要进正确 target，不能贴错窗口。
- 官方发版改 DOM 会让皮肤失效，合同只绑稳定标记。
