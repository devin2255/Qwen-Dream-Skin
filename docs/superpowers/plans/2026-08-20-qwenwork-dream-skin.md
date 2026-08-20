# 千问办公 Dream Skin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 把本仓库改成只给千问办公（QwenWorkCN）换肤，开发者 `npm start` 可用，并做出当前用户 Inno Setup 安装包。

**Architecture:** 保留 Node 注入器 + PowerShell 托盘。启动器读 `updater.cfg` 找到版本目录里的 `QwenWorkCN.exe`，带 loopback CDP 启动。target / 探针 / 皮肤 CSS 按实机 DOM 重写。安装器只打包本工具和固定 Node，不改官方 `app.asar`。

**Tech Stack:** Node.js 22+（内置 `node:test`）、PowerShell 5.1、Inno Setup 6、CDP HTTP/WebSocket。

**Spec:** `docs/superpowers/specs/2026-08-20-qwenwork-dream-skin-design.md`

---

## File map

| 文件 | 职责 |
|---|---|
| `lib/launch.mjs` | 解析 `updater.cfg`、debug 参数、主进程过滤、启动计划 |
| `lib/win.mjs` | 列出 `QwenWorkCN.exe`、spawn、等 CDP |
| `lib/targets.mjs` | loopback + 允许的 URL 规则 |
| `assets/selectors.json` | 主对话窗稳定标记（冒烟后锁定） |
| `lib/probe.mjs` | 按 href + 标记认 surface |
| `lib/skin.mjs` | 装饰层 CSS（id=`qwenwork-dream-skin`） |
| `lib/restore.mjs` | `%LOCALAPPDATA%\QwenWorkDreamSkin`、托盘文案、`qwenworkPid` |
| `scripts/start.mjs` / `restore.mjs` / `tray.ps1` / `tray-info.mjs` | 入口与托盘 |
| `scripts/start-qwenwork-skin.ps1` | 替换 `start-qianwen-skin.ps1` |
| `scripts/capture-dom.mjs` / `inject-spike.mjs` | 实机抓 DOM / 冒烟注入 |
| `installer/qwenwork-dream-skin.iss` | Inno Setup |
| `scripts/build-installer.ps1` | 下载并校验 Node，编译 Setup.exe |
| `docs/install-windows.md` / `README.md` / `docs/PROGRESS.md` | 用户文档与实机记录 |
| `test/*.test.mjs` | 与上面对应的单元测试 |

主题目录 `assets/themes/*` 格式不变。

---

### Task 1: 解析 updater.cfg 并解析 QwenWorkCN.exe

**Files:**
- Modify: `lib/launch.mjs`
- Test: `test/launch.test.mjs`

- [ ] **Step 1: Write the failing tests**

在 `test/launch.test.mjs` 顶部增加（可先只加这一组，旧的 `qianwen.exe` 测试先留着，本任务结束后再改路径常量）：

```js
import {
  parseUpdaterCfg,
  resolveFromInstallRoot,
} from "../lib/launch.mjs";

const ROOT = "D:\\software\\QwenWorkCN";
const VER = "0.1.8-26081406";
const WORK_EXE = path.join(ROOT, VER, "QwenWorkCN.exe");

describe("parseUpdaterCfg", () => {
  it("reads currentVersion and executable name", () => {
    const cfg = parseUpdaterCfg({
      currentVersion: VER,
      appExecutableName: "QwenWorkCN.exe",
      installPath: ROOT,
    });
    assert.equal(cfg.currentVersion, VER);
    assert.equal(cfg.appExecutableName, "QwenWorkCN.exe");
  });

  it("rejects path traversal in currentVersion", () => {
    assert.throws(
      () => parseUpdaterCfg({ currentVersion: "..\\evil", appExecutableName: "QwenWorkCN.exe" }),
      /currentVersion/,
    );
  });

  it("rejects a non-QwenWorkCN executable name", () => {
    assert.throws(
      () => parseUpdaterCfg({ currentVersion: VER, appExecutableName: "notepad.exe" }),
      /appExecutableName/,
    );
  });
});

describe("resolveFromInstallRoot", () => {
  it("joins install root + currentVersion + exe when the file exists", () => {
    const files = new Set([
      path.join(ROOT, "updater.cfg"),
      WORK_EXE,
    ]);
    const resolved = resolveFromInstallRoot(ROOT, {
      exists: (p) => files.has(p),
      readFile: () => JSON.stringify({
        currentVersion: VER,
        appExecutableName: "QwenWorkCN.exe",
      }),
    });
    assert.equal(resolved, WORK_EXE);
  });

  it("scans version directories when updater.cfg is missing", () => {
    const oldExe = path.join(ROOT, "0.1.7-26081117", "QwenWorkCN.exe");
    const resolved = resolveFromInstallRoot(ROOT, {
      exists: (p) => p === oldExe || p === WORK_EXE || p === ROOT,
      readFile: () => { throw new Error("no cfg"); },
      listDirs: () => ["0.1.7-26081117", "0.1.8-26081406"],
    });
    assert.equal(resolved, WORK_EXE);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test test/launch.test.mjs`

Expected: FAIL，`parseUpdaterCfg` is not a function。

- [ ] **Step 3: Write minimal implementation**

在 `lib/launch.mjs` 增加：

```js
const EXE_NAME = "qwenworkcn.exe";

export function parseUpdaterCfg(raw) {
  const data = typeof raw === "string" ? JSON.parse(raw) : raw;
  const currentVersion = String(data?.currentVersion || "").trim();
  const appExecutableName = String(data?.appExecutableName || "QwenWorkCN.exe").trim();
  if (!/^[A-Za-z0-9._-]+$/.test(currentVersion)) {
    throw new Error(`Invalid currentVersion: ${currentVersion}`);
  }
  if (path.basename(appExecutableName).toLowerCase() !== EXE_NAME) {
    throw new Error(`Unexpected appExecutableName: ${appExecutableName}`);
  }
  return {
    currentVersion,
    appExecutableName: path.basename(appExecutableName),
    installPath: String(data?.installPath || "").trim(),
  };
}

export function resolveFromInstallRoot(installRoot, io) {
  const root = path.resolve(installRoot);
  const cfgPath = path.join(root, "updater.cfg");
  if (io.exists(cfgPath)) {
    try {
      const cfg = parseUpdaterCfg(io.readFile(cfgPath, "utf8"));
      const exe = path.join(root, cfg.currentVersion, cfg.appExecutableName);
      if (io.exists(exe)) return exe;
    } catch {
      // fall through to directory scan
    }
  }
  const listDirs = io.listDirs || (() => []);
  const versions = listDirs(root)
    .filter((name) => /^[A-Za-z0-9._-]+$/.test(name))
    .sort();
  for (let i = versions.length - 1; i >= 0; i -= 1) {
    const exe = path.join(root, versions[i], "QwenWorkCN.exe");
    if (io.exists(exe)) return exe;
  }
  throw new Error(`QwenWorkCN.exe was not found under ${root}`);
}
```

`listDirs` 的真实实现稍后再接到 `fs.readdirSync`；测试里注入即可。

- [ ] **Step 4: Run tests**

Run: `node --test test/launch.test.mjs`

Expected: 新 describe 全绿。旧的 qianwen 测试此时仍应通过。

- [ ] **Step 5: Commit**

```bash
git add lib/launch.mjs test/launch.test.mjs
git commit -m "feat: resolve QwenWorkCN.exe from updater.cfg"
```

---

### Task 2: 主进程过滤改成 QwenWorkCN.exe

**Files:**
- Modify: `lib/launch.mjs`
- Modify: `test/launch.test.mjs`

- [ ] **Step 1: Replace qianwen process tests**

把 `EXE` 改成 Task 1 的 `WORK_EXE`。`isMainQianwenProcess` 重命名为 `isMainQwenWorkProcess`：文件名必须是 `QwenWorkCN.exe`，路径匹配，命令行不含 `\s--type=`。`parseProcessList` 改用新函数。`planLaunch` 的 `--no-restart` 报错文案改成 `QwenWork`。

- [ ] **Step 2: Run tests, expect FAIL on missing export**

Run: `node --test test/launch.test.mjs`

- [ ] **Step 3: Implement rename + filter**

```js
export function isMainQwenWorkProcess(proc, resolvedExe) {
  const executablePath = proc.executablePath || "";
  const name = path.basename(executablePath || proc.name || "");
  if (name.toLowerCase() !== EXE_NAME) return false;
  if (!executablePath || !samePath(executablePath, resolvedExe)) return false;
  if (/\s--type=/.test(proc.commandLine || "")) return false;
  return true;
}
```

删除 `isMainQianwenProcess`（或临时 re-export 以免漏改，测试过完删掉）。

- [ ] **Step 4: Tests pass**

- [ ] **Step 5: Commit**

```bash
git commit -m "feat: match QwenWorkCN.exe main process only"
```

---

### Task 3: 默认安装路径与 resolveExecutable

**Files:**
- Modify: `lib/launch.mjs`
- Modify: `lib/win.mjs`（`exists` 已有；解析时需要真实 `readFile`/`listDirs`）
- Modify: `test/launch.test.mjs`

- [ ] **Step 1: Failing tests for candidates**

```js
describe("defaultExeCandidates", () => {
  it("lists QwenWorkCN install roots and QWENWORK_EXE", () => {
    const list = defaultExeCandidates({
      QWENWORK_EXE: "E:\\custom\\QwenWorkCN.exe",
      LOCALAPPDATA: "C:\\Users\\x\\AppData\\Local",
      ProgramFiles: "C:\\Program Files",
    });
    assert.equal(list[0], "E:\\custom\\QwenWorkCN.exe");
    assert.ok(list.some((p) => /QwenWorkCN$/i.test(p) || /QwenWorkCN\\.exe$/i.test(p)));
  });
});

describe("resolveExecutable", () => {
  it("resolves an install root via updater.cfg", () => {
    const resolved = resolveExecutable(ROOT, {
      exists: (p) => p === path.join(ROOT, "updater.cfg") || p === ROOT || p === WORK_EXE,
      readFile: () => JSON.stringify({
        currentVersion: VER,
        appExecutableName: "QwenWorkCN.exe",
      }),
      listDirs: () => [VER],
      env: {},
    });
    assert.equal(resolved, WORK_EXE);
  });

  it("resolves Launcher.exe to the versioned exe", () => {
    const launcher = path.join(ROOT, "Launcher.exe");
    const resolved = resolveExecutable(launcher, {
      exists: (p) => [launcher, ROOT, path.join(ROOT, "updater.cfg"), WORK_EXE].includes(p),
      readFile: () => JSON.stringify({
        currentVersion: VER,
        appExecutableName: "QwenWorkCN.exe",
      }),
      listDirs: () => [VER],
      env: {},
    });
    assert.equal(resolved, WORK_EXE);
  });
});
```

`defaultExeCandidates` 返回：`QWENWORK_EXE`（若有）、`D:\software\QwenWorkCN`、`%LOCALAPPDATA%\Programs\QwenWorkCN`、`%ProgramFiles%\QwenWorkCN`。

`resolveExecutable` 逻辑：

- 候选是已存在的 `QwenWorkCN.exe` → 用它
- 候选是 `Launcher.exe` 或存在的目录 → `resolveFromInstallRoot(dir)`
- 否则看下一个候选
- 全都没有 → `QwenWorkCN.exe was not found. Pass --exe with its absolute path.`

- [ ] **Step 2–4:** 实现、跑 `node --test test/launch.test.mjs`、全绿

- [ ] **Step 5: Commit** `feat: discover QwenWorkCN install root and Launcher.exe`

---

### Task 4: win.mjs 列出 QwenWorkCN 进程并改启动名

**Files:**
- Modify: `lib/win.mjs`
- Modify: `scripts/start.mjs`（`startQianwen` → `startQwenWork`）
- Modify: `test/launch.test.mjs` 若有引用旧名

- [ ] **Step 1:** 把 `Get-CimInstance` 过滤改成 `Name='QwenWorkCN.exe'`。`startQianwen` 重命名 `startQwenWork`。`waitForCdp` 错误改成 `QwenWork did not expose CDP...`

- [ ] **Step 2:** `parseLaunchArgs` 的 `QIANWEN_EXE` 改读 `QWENWORK_EXE`。`planLaunch` 的 no-restart 文案含 `QwenWork`。

- [ ] **Step 3:** `npm test` 全绿。

- [ ] **Step 4: Commit** `feat: launch and list QwenWorkCN instead of qianwen`

---

### Task 5: 实机 CDP 冒烟（会关掉当前千问办公）

**Files:**
- Modify: `inject-spike.mjs`（皮肤 id 可暂留 spike，去掉千问专用 CSS 选择器，改成 `html, body` + `[role=textbox]`）
- Run: `node scripts/start.mjs --dry-run` 然后 `node scripts/start.mjs --once --no-tray` 或先只启动进程再 `node scripts/capture-dom.mjs`

- [ ] **Step 1:** `--dry-run` 应打印解析出的 `...\0.1.8-26081406\QwenWorkCN.exe` 和 `restart`/`start`（若官方会话无调试口）。

- [ ] **Step 2:** 带调试口启动。确认 `http://127.0.0.1:9335/json/list` 有返回。若 HTTP 通但 WS 失败，在 `buildDebugArgs` 追加 `--remote-allow-origins=http://127.0.0.1:${port}`，加测试：默认仍是两条参数；`buildDebugArgs(9335, LOOPBACK, { allowOrigins: true })` 为三条。禁止 `*`。

- [ ] **Step 3:** 把 `/json/list` 和 `capture-dom.mjs` 输出写入 `artifacts/qwenwork-targets.json`、`artifacts/qwenwork-dom-capture.json`（已 gitignore）。从中挑稳定标记。

- [ ] **Step 4:** 跑 spike：皮肤 `pointer-events: none`，`elementFromPoint` 在输入框内。记录到 `docs/PROGRESS.md`。

- [ ] **Step 5:** 若 `--remote-debugging-port` 被丢掉：停止，不要改 `app.asar`。把失败写进 PROGRESS 并停在本任务。

- [ ] **Step 6: Commit** 只提交代码和 PROGRESS，不提交 artifacts 大文件。`docs: record QwenWork CDP spike`

---

### Task 6: 锁定 target 允许列表和 selectors.json

**Files:**
- Modify: `lib/targets.mjs`
- Modify: `assets/selectors.json`
- Modify: `lib/probe.mjs`
- Modify: `test/targets.test.mjs`
- Modify: `test/probe.test.mjs`

冒烟前不要猜 `qianwen.com`。实现数据驱动允许规则，例如：

```js
export function hrefAllowed(href, rules) {
  const url = new URL(href);
  return rules.some((rule) => {
    if (rule.protocol && url.protocol !== rule.protocol) return false;
    if (rule.host && url.hostname.toLowerCase() !== rule.host) return false;
    if (rule.hostEndsWith && !url.hostname.toLowerCase().endsWith(rule.hostEndsWith)) return false;
    if (rule.pathIncludes && !url.pathname.includes(rule.pathIncludes)) return false;
    return true;
  });
}
```

`ALLOWED_HREF_RULES` 用 Task 5 实际看到的 scheme/host 填。删掉 Quark `chrome://newtab/` 特例，除非列表里主窗真是这个。

`selectors.json` 的 `chat` markers 用抓到的稳定 id/role（至少 2 个）。`interpretProbe` 不再调用 `isQianwenHref`，改为 `hrefAllowed`。

`npm test` 用伪造的实机 URL 和标记。

Commit: `feat: filter QwenWork CDP targets and probe chat surface`

---

### Task 7: 皮肤 CSS 与注入 id

**Files:**
- Modify: `lib/skin.mjs`
- Modify: `test/injector.test.mjs` / `test/theme.test.mjs`（若断言旧 id）

- [ ] 装饰层 id 改为 `qwenwork-dream-skin`。
- [ ] 去掉 `#qianwen-main-area` 等千问选择器。
- [ ] Chrome CSS 只绑 `selectors.json` 里的标记 + `html, body` + `[role=textbox]`。
- [ ] 保持 `pointer-events: none` 在皮肤层，输入区 `auto`。
- [ ] `npm test`；实机 `--once` 再确认点击。
- [ ] Commit: `feat: inject QwenWork chat skin layer`

---

### Task 8: 托盘、还原、文档改名

**Files:**
- Modify: `lib/restore.mjs`（`QwenWorkDreamSkin`、`qwenworkPid`、文案）
- Modify: `scripts/tray.ps1`、`scripts/tray-info.mjs`、`scripts/start.mjs`、`scripts/restore.mjs`
- Create: `scripts/start-qwenwork-skin.ps1`
- Delete: `scripts/start-qianwen-skin.ps1`
- Modify: `package.json` name → `qwenwork-dream-skin`
- Modify: `README.md`、`docs/PROGRESS.md`、`docs/REFERENCES.md`
- Modify: `test/tray.test.mjs`

托盘互斥名 `Local\QwenWorkDreamSkinTray`。还原确认文案含「千问办公」。`parseState` 读 `qwenworkPid`，若旧文件还有 `qianwenPid` 直接当无效 state（本分支不双产品迁移）。

`npm test` 全绿。Commit: `feat: retarget tray and restore to QwenWork`

---

### Task 9: 当前用户 Inno Setup 安装包

**Files:**
- Create: `installer/qwenwork-dream-skin.iss`
- Create: `scripts/build-installer.ps1`
- Create: `docs/install-windows.md`
- Modify: `.gitignore`（`installer/dist/`、`installer/runtime/`）
- Modify: `package.json` 增加 `"build:installer": "powershell -NoProfile -File scripts/build-installer.ps1"`

安装器要求：

- `PrivilegesRequired=lowest`
- `DefaultDirName={localappdata}\Programs\QwenWorkDreamSkin`
- 打包：`lib\`、`scripts\`、`assets\`、`package.json`、`runtime\node\node.exe` + LICENSE
- 快捷方式启动 `scripts\start-qwenwork-skin.ps1`（用安装目录里的 node）
- 卸载先跑 restore；失败则 Abort
- 初始化检查：用同一套 `resolveExecutable` 逻辑找不到 exe 则 `MsgBox`「请先安装官方千问办公」并失败

`build-installer.ps1`：

1. 下载固定 Node win-x64 zip（版本钉在脚本常量，校验 SHA-256）
2. 解压 `node.exe` 到 `installer/runtime/node/`
3. 调用 `iscc.exe` 编译
4. 输出 `installer/dist/QwenWorkDreamSkin-Setup-v<version>.exe`

本机若无 Inno Setup，文档写明安装 Inno Setup 6 并把 `ISCC` 加入 PATH。不要把 Node zip 或 Setup.exe 提交进 git。

Commit: `feat: add per-user Inno Setup installer for QwenWork Dream Skin`

---

## Self-review

- Spec 覆盖：启动解析、CDP、target、皮肤、托盘、安装包、安全、不做项 → Task 1–9。
- 无 TBD：允许列表和选择器在 Task 5 实机结果上锁定，不在更早任务里编造。
- 命名：全程 `QwenWorkCN.exe` / `QwenWorkDreamSkin` / `qwenworkPid` / `startQwenWork`。
- Electron `remote-allow-origins` 仅在 Task 5 证明需要时加入，且不是 `*`。
