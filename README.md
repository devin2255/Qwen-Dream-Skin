# 千问办公 Dream Skin

给 **千问办公（QwenWorkCN）Windows 桌面 App** 换肤的外部工具。

思路对齐 [Codex-Dream-Skin](https://github.com/Fei-Away/Codex-Dream-Skin)：本机 CDP 注入 CSS / 装饰层，**不修改**官方安装目录和 `app.asar`。非阿里官方产品。对照代码见 [docs/REFERENCES.md](docs/REFERENCES.md)。设计见 [docs/superpowers/specs/2026-08-20-qwenwork-dream-skin-design.md](docs/superpowers/specs/2026-08-20-qwenwork-dream-skin-design.md)。

**结论（2026-08-21）：方案可行。** 调试口能开、主窗 `index.html#windowId=main` 能认、输入框点击不被皮肤吃掉。必须从本工具启动千问办公，官方图标不会开调试口。

完整调研与试验记录见 [docs/PROGRESS.md](docs/PROGRESS.md)。

## 本机环境

| 项 | 值 |
|---|---|
| 安装目录 | `D:\software\QwenWorkCN` |
| 启动器 | `D:\software\QwenWorkCN\Launcher.exe` |
| 主程序 | `{install}\updater.cfg` 里的 `currentVersion` + `QwenWorkCN.exe` |
| 实测版本 | `0.1.8-26081406`（Electron 37） |
| 调试端口 | `9335`（仅 `127.0.0.1`） |

## 日常启动（推荐）

官方图标不会开调试口。用本工具拉起千问办公并贴皮肤：

```powershell
npm start
```

或：

```powershell
.\scripts\start-qwenwork-skin.ps1
```

行为：

- 已带 `127.0.0.1:9335` 调试口 → 复用进程，只拉注入器
- 千问办公在跑但没有调试口 → 关掉主进程，再带调试口重开
- 没开 → 直接带调试口启动
- 9335 被别的程序占用 → 失败退出，不会乱杀

调试口只绑 `127.0.0.1`。先看计划、不真正启停：

```powershell
node .\scripts\start.mjs --dry-run
```

不想关掉当前千问办公：

```powershell
node .\scripts\start.mjs --no-restart
```

指定安装路径 / 主题：

```powershell
node .\scripts\start.mjs --exe "D:\software\QwenWorkCN\Launcher.exe" --theme-dir .\assets\themes\ink-night
```

`npm start` 会在后台跑注入器并拉起托盘。托盘可换图、导入 ZIP、保存主题、粘贴 DreamSkin 一键链接、暂停皮肤，或一键还原。不要用官方图标当换肤入口。

```powershell
npm run restore
node .\scripts\restore.mjs --dry-run
```

还原后从官方图标重开。前台调试注入器用 `--foreground`。

## 只注入、不负责启动

千问办公已经用调试口开着时：

```powershell
node .\scripts\injector.mjs --watch
node .\scripts\injector.mjs --once
```

默认主题是 `assets/themes/dusk-bloom`（暮色），另有 `ink-night`（墨夜）和 `arina-hashimoto`（桥本有菜，对照 Codex 预设）。换自己的图：

```powershell
node .\scripts\injector.mjs --watch --theme-dir .\assets\themes\dusk-bloom
```

主题目录必须包含 `theme.json` + 本地背景图（png/jpg/webp/gif/svg，最大 10MB），可选 `theme.css`。图片不能是远程 URL，也不能用 `..` 逃出主题目录。

探针失败会打印 `skip <id>: no-stable-markers`，不会静默贴到语音浮层或 `chrome://`。刷新后若注入器还在跑，皮肤会再贴；完整还原用托盘或 `npm run restore`，再从官方图标重开。

```powershell
npm test
```

## 它能做什么

- **真·可交互**：侧栏和输入框是原生控件，装饰层 `pointer-events: none`
- **真背景层**：一张壁纸铺满整窗；默认不对整窗压暗纱（对标 Codex `--ds-theme-image-dim: 0`），任务页只加一层约 10% 的降干扰纱
- **可换图**：托盘选一张图，会按 Codex 同款算法估焦点 / 安全区；外观跟官方浅色/暗色走，不会因为壁纸偏暗就把字色和纱一起压黑
- **浅色 / 暗色**：托盘「外观」可选跟随官方、浅色、暗色。浅/暗会钉千问办公的 `html[data-theme]`，皮肤字色和侧栏跟着宿主壳走
- **可存主题**：Windows 托盘保存、切换 `%LOCALAPPDATA%\QwenWorkDreamSkin\themes`
- **一键换肤**：在 [DreamSkin.cc](https://dreamskin.cc) 上点一下，会唤起本机 `dreamskin://apply?version=ver_…`。弹出确认框后，只向 `https://api.dreamskin.cc` 拉元数据，核对大小与 SHA-256 再导入并贴上。`npm start` 或安装器都会注册该协议。
- **可导入主题包**：普通 `.zip`（最大 32MiB / 32 条目），拒绝路径穿越和嵌套压缩包
- **可恢复**：托盘一键还原，或 `npm run restore`
- **相对安全**：只绑 `127.0.0.1` CDP，不改官方二进制与签名

用户安装包：见 [docs/install-windows.md](docs/install-windows.md)。

```powershell
npm run build:installer
```
