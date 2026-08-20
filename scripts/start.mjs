import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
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
const TRAY = path.join(ROOT, "scripts", "tray.ps1");

async function stopRecordedInjector() {
  const previous = readStateFile();
  if (previous?.injectorPid && pidAlive(previous.injectorPid)) {
    await stopPids([previous.injectorPid]);
  }
}

function injectorArgs(plan, options) {
  return [
    INJECTOR,
    options.mode === "once" ? "--once" : "--watch",
    "--port",
    String(plan.port),
    "--theme-dir",
    options.themeDir,
  ];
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
  const fileArg = TRAY.replace(/'/g, "''");
  const command = [
    "Start-Process",
    "-FilePath",
    "'powershell.exe'",
    "-ArgumentList",
    `@('-STA','-NoProfile','-ExecutionPolicy','Bypass','-File','${fileArg}')`,
    "-WindowStyle",
    "Hidden",
  ].join(" ");
  spawn("powershell.exe", ["-NoProfile", "-Command", command], {
    cwd: ROOT,
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  }).unref();
}

try {
  const options = parseLaunchArgs(process.argv.slice(2));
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
