import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  executeLaunch,
  parseLaunchArgs,
  planLaunch,
  resolveExecutable,
} from "../lib/launch.mjs";
import {
  readStateFile,
  stateRoot,
  writeStateFile,
} from "../lib/restore.mjs";
import { loadTheme } from "../lib/theme.mjs";
import { registerDreamSkinProtocol } from "../lib/protocol.mjs";
import { trayLaunchSpec } from "../lib/tray-launch.mjs";
import {
  exists,
  isCdpOpen,
  listMainProcesses,
  pidAlive,
  startQwenWork,
  stopPids,
  waitForCdp,
} from "../lib/win.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const INJECTOR = path.join(ROOT, "scripts", "injector.mjs");

async function stopRecordedInjector() {
  const previous = readStateFile();
  if (previous?.injectorPid && pidAlive(previous.injectorPid)) {
    await stopPids([previous.injectorPid]);
  }
}

function injectorArgs(plan, options) {
  const args = [
    INJECTOR,
    options.mode === "once" ? "--once" : "--watch",
    "--port",
    String(plan.port),
    "--theme-dir",
    options.themeDir,
  ];
  if (options.appearance === "light" || options.appearance === "dark") {
    args.push("--appearance", options.appearance);
  }
  return args;
}

function startInjectorForeground(plan, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, injectorArgs(plan, options), {
      cwd: ROOT,
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      resolve({ injectorPid: child.pid, exitCode: code ?? 0 });
    });
  });
}

function startInjectorDaemon(plan, options) {
  const dir = stateRoot();
  fs.mkdirSync(dir, { recursive: true });
  const out = fs.openSync(path.join(dir, "injector.log"), "a");
  const err = fs.openSync(path.join(dir, "injector-error.log"), "a");
  const child = spawn(process.execPath, injectorArgs(plan, options), {
    cwd: ROOT,
    detached: true,
    stdio: ["ignore", out, err],
    windowsHide: true,
  });
  child.unref();
  fs.closeSync(out);
  fs.closeSync(err);
  return { injectorPid: child.pid, exitCode: 0 };
}

function startTray() {
  const spec = trayLaunchSpec({ root: ROOT, nodeExe: process.execPath });
  const result = spawnSync(spec.file, spec.args, {
    cwd: ROOT,
    env: spec.env,
    windowsHide: spec.windowsHide,
    timeout: spec.timeout,
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  if (result.status) {
    throw new Error(result.stderr || `Tray Start-Process exited ${result.status}`);
  }
}

try {
  const options = parseLaunchArgs(process.argv.slice(2));
  if (!process.argv.slice(2).includes("--appearance")) {
    const previous = readStateFile();
    if (previous?.appearance === "light" || previous?.appearance === "dark" || previous?.appearance === "auto") {
      options.appearance = previous.appearance;
    }
  }
  const exe = resolveExecutable(options.exe, { exists, env: process.env });
  const processes = await listMainProcesses(exe);
  const portOpen = await isCdpOpen(options.port);
  const plan = planLaunch({
    exe,
    port: options.port,
    processes,
    portOpen,
    restart: options.restart,
  });
  console.error(`[qwenwork-skin] ${plan.action} ${exe} on 127.0.0.1:${plan.port}`);
  if (options.dryRun) {
    console.log(JSON.stringify({
      ...plan,
      themeDir: options.themeDir,
      noTray: options.noTray,
      foreground: options.foreground,
    }, null, 2));
  } else {
    try {
      registerDreamSkinProtocol({
        nodeExe: process.execPath,
        applyScript: path.join(ROOT, "scripts", "apply-link.mjs"),
      });
    } catch (error) {
      console.error(`[qwenwork-skin] protocol registration skipped: ${error.message}`);
    }
    if (!options.foreground) await stopRecordedInjector();
    const theme = await loadTheme(options.themeDir);
    const result = await executeLaunch(plan, {
      stop: stopPids,
      start: async (file, args) => { startQwenWork(file, args); },
      waitForCdp,
      startInjector: (nextPlan) => (
        options.foreground
          ? startInjectorForeground(nextPlan, options)
          : Promise.resolve(startInjectorDaemon(nextPlan, options))
      ),
    });
    if (!options.foreground) {
      const running = await listMainProcesses(exe);
      writeStateFile({
        schemaVersion: 1,
        port: plan.port,
        injectorPid: result.injectorPid,
        qwenworkPid: running[0]?.pid ?? null,
        exe,
        themeDir: options.themeDir,
        themeId: theme.id,
        appearance: options.appearance || "auto",
        paused: false,
        startedAt: new Date().toISOString(),
      });
    }
    if (!options.noTray) {
      startTray();
      console.error(`[qwenwork-skin] tray started · theme ${theme.id} (${theme.name})`);
    }
    process.exitCode = result.exitCode ?? 0;
  }
} catch (error) {
  console.error(`[qwenwork-skin] ${error.stack || error.message}`);
  process.exitCode = 1;
}
