import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listThemes, resolveThemeDir } from "../lib/theme.mjs";
import { parseLaunchArgs } from "../lib/launch.mjs";
import { parseState, planRestore, TRAY_MENU } from "../lib/restore.mjs";

const REPO_THEMES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../assets/themes");

describe("listThemes", () => {
  let root;

  before(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "qwen-themes-"));
    await fs.mkdir(path.join(root, "dusk-bloom"));
    await fs.writeFile(path.join(root, "dusk-bloom", "theme.json"), JSON.stringify({
      schemaVersion: 1,
      id: "dusk-bloom",
      name: "暮色",
    }));
    await fs.mkdir(path.join(root, "ink-night"));
    await fs.writeFile(path.join(root, "ink-night", "theme.json"), JSON.stringify({
      schemaVersion: 1,
      id: "ink-night",
      name: "墨夜",
    }));
    await fs.mkdir(path.join(root, "broken"));
    await fs.writeFile(path.join(root, "broken", "theme.json"), "{not json");
    await fs.writeFile(path.join(root, "readme.txt"), "skip");
  });

  after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("lists valid theme directories and skips junk", async () => {
    const themes = await listThemes(root);
    assert.deepEqual(themes.map((item) => item.id), ["dusk-bloom", "ink-night"]);
    assert.equal(themes[0].name, "暮色");
    assert.equal(themes[1].name, "墨夜");
  });

  it("lists the shipped dusk-bloom theme", async () => {
    const themes = await listThemes(REPO_THEMES);
    assert.ok(themes.some((item) => item.id === "dusk-bloom" && item.name === "暮色"));
  });
});

describe("resolveThemeDir", () => {
  it("resolves a single directory name inside the themes root", () => {
    const dir = resolveThemeDir(REPO_THEMES, "dusk-bloom");
    assert.equal(dir, path.join(REPO_THEMES, "dusk-bloom"));
  });

  it("rejects path traversal", () => {
    assert.throws(() => resolveThemeDir(REPO_THEMES, ".."), /single directory|escaped/i);
    assert.throws(() => resolveThemeDir(REPO_THEMES, "../secrets"), /single directory|escaped/i);
  });
});

describe("parseLaunchArgs tray flags", () => {
  it("defaults to daemon plus tray for watch", () => {
    const options = parseLaunchArgs([]);
    assert.equal(options.noTray, false);
    assert.equal(options.foreground, false);
  });

  it("accepts --no-tray and --foreground", () => {
    const hidden = parseLaunchArgs(["--no-tray"]);
    assert.equal(hidden.noTray, true);
    assert.equal(hidden.foreground, false);
    const fg = parseLaunchArgs(["--foreground"]);
    assert.equal(fg.foreground, true);
    assert.equal(fg.noTray, true);
  });

  it("makes --once foreground without a tray", () => {
    const options = parseLaunchArgs(["--once"]);
    assert.equal(options.mode, "once");
    assert.equal(options.foreground, true);
    assert.equal(options.noTray, true);
  });
});

describe("parseState", () => {
  it("accepts a v1 skin state object", () => {
    const state = parseState({
      schemaVersion: 1,
      port: 9335,
      injectorPid: 11,
      qwenworkPid: 22,
      exe: "D:\\software\\QwenWorkCN\\0.1.8-26081406\\QwenWorkCN.exe",
      themeDir: "D:\\skin\\assets\\themes\\dusk-bloom",
      themeId: "dusk-bloom",
    });
    assert.equal(state.port, 9335);
    assert.equal(state.injectorPid, 11);
    assert.equal(state.themeId, "dusk-bloom");
  });

  it("rejects a foreign schema", () => {
    assert.throws(() => parseState({ schemaVersion: 2, port: 9335 }), /schema/i);
  });
});

describe("planRestore", () => {
  it("is a no-op when nothing of ours is running", () => {
    const plan = planRestore({ state: null, processes: [], portOpen: false });
    assert.equal(plan.action, "noop");
    assert.deepEqual(plan.stopPids, []);
    assert.equal(plan.clearState, false);
  });

  it("stops the recorded injector and QwenWork when the debug port is ours", () => {
    const plan = planRestore({
      state: parseState({
        schemaVersion: 1,
        port: 9335,
        injectorPid: 11,
        qwenworkPid: 22,
        exe: "D:\\software\\QwenWorkCN\\0.1.8-26081406\\QwenWorkCN.exe",
        themeDir: "D:\\t",
        themeId: "dusk-bloom",
      }),
      processes: [{ pid: 22 }, { pid: 23 }],
      portOpen: true,
    });
    assert.equal(plan.action, "restore");
    assert.deepEqual(plan.stopPids, [11, 22, 23]);
    assert.equal(plan.clearState, true);
    assert.equal(plan.startProcess, false);
  });

  it("does not kill an official QwenWork that has no debug port and no state", () => {
    const plan = planRestore({
      state: null,
      processes: [{ pid: 99 }],
      portOpen: false,
    });
    assert.equal(plan.action, "noop");
    assert.deepEqual(plan.stopPids, []);
  });
});

describe("tray menu contract", () => {
  it("covers the Codex-class tray actions", () => {
    assert.deepEqual(TRAY_MENU, [
      "status",
      "changeBackground",
      "importZip",
      "saveCurrent",
      "applyLink",
      "themes",
      "openThemes",
      "gallery",
      "appearance",
      "pause",
      "restore",
      "exit",
    ]);
  });
});

describe("trayLaunchSpec", () => {
  it("breaks the tray away with Start-Process so a closing node.exe cannot kill it", async () => {
    const { trayLaunchSpec } = await import("../lib/tray-launch.mjs");
    const spec = trayLaunchSpec({
      root: "D:\\skin",
      nodeExe: "D:\\skin\\runtime\\node\\node.exe",
    });
    assert.equal(spec.file, "powershell.exe");
    assert.equal(spec.wait, true);
    assert.equal(spec.env.QWENWORK_NODE, "D:\\skin\\runtime\\node\\node.exe");
    assert.equal(spec.args[0], "-NoProfile");
    assert.equal(spec.args[1], "-Command");
    assert.match(spec.args[2], /Start-Process/);
    assert.match(spec.args[2], /-File/);
    assert.match(spec.args[2], /tray\.ps1/);
    assert.match(spec.args[2], /WindowStyle Hidden/);
  });
});

describe("tray.ps1 visibility", () => {
  it("handles an abandoned mutex and shows the change-background menu without hunting the overflow", async () => {
    const src = await fs.readFile(
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../scripts/tray.ps1"),
      "utf8",
    );
    assert.match(src, /AbandonedMutexException/);
    assert.match(src, /WaitOne\(/);
    assert.match(src, /ShowBalloonTip/);
    assert.match(src, /MouseClick|MouseUp/);
    assert.match(src, /menu\.Show\(/);
    assert.match(src, /更换背景图/);
  });
});

describe("start.mjs tray spawn", () => {
  it("waits for Start-Process instead of unref-and-exit", async () => {
    const src = await fs.readFile(
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../scripts/start.mjs"),
      "utf8",
    );
    const block = src.match(/function startTray\(\) \{[\s\S]*?\n\}/);
    assert.ok(block, "startTray() is missing");
    assert.match(block[0], /spawnSync/);
    assert.doesNotMatch(block[0], /unref/);
  });
});
