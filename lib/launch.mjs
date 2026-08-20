import path from "node:path";
import { fileURLToPath } from "node:url";

export const LOOPBACK = "127.0.0.1";
export const DEFAULT_PORT = 9335;
const EXE_NAME = "qwenworkcn.exe";
export const DEFAULT_THEME_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../assets/themes/dusk-bloom",
);

export function buildDebugArgs(port, address = LOOPBACK) {
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`Invalid port: ${port}`);
  }
  if (address !== LOOPBACK && address !== "localhost") {
    throw new Error("Debug address must be loopback (127.0.0.1)");
  }
  return [
    `--remote-debugging-port=${port}`,
    `--remote-debugging-address=${LOOPBACK}`,
  ];
}

export function parseLaunchArgs(argv) {
  const options = {
    port: Number(process.env.QWEN_CDP_PORT || DEFAULT_PORT),
    restart: true,
    dryRun: false,
    mode: "watch",
    noTray: false,
    foreground: false,
    themeDir: process.env.QWEN_THEME_DIR || DEFAULT_THEME_DIR,
    exe: process.env.QIANWEN_EXE || undefined,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--exe") options.exe = argv[++i];
    else if (arg === "--port") options.port = Number(argv[++i]);
    else if (arg === "--theme-dir") options.themeDir = path.resolve(argv[++i]);
    else if (arg === "--dry-run") options.dryRun = true;
    else if (arg === "--no-restart") options.restart = false;
    else if (arg === "--no-tray") options.noTray = true;
    else if (arg === "--foreground") options.foreground = true;
    else if (arg === "--watch") options.mode = "watch";
    else if (arg === "--once") options.mode = "once";
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!Number.isInteger(options.port) || options.port < 1024 || options.port > 65535) {
    throw new Error(`Invalid port: ${options.port}`);
  }
  if (options.mode === "once") options.foreground = true;
  if (options.foreground) options.noTray = true;
  return options;
}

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

export function defaultExeCandidates(env = process.env) {
  const candidates = [];
  if (env.QIANWEN_EXE) candidates.push(env.QIANWEN_EXE);
  candidates.push(path.join("D:", "software", "QianwenApp", "qianwen.exe"));
  if (env.LOCALAPPDATA) {
    candidates.push(path.join(env.LOCALAPPDATA, "Programs", "QianwenApp", "qianwen.exe"));
  }
  if (env.ProgramFiles) {
    candidates.push(path.join(env.ProgramFiles, "QianwenApp", "qianwen.exe"));
  }
  return candidates;
}

function samePath(left, right) {
  return path.resolve(left).toLowerCase() === path.resolve(right).toLowerCase();
}

export function isMainQwenWorkProcess(proc, resolvedExe) {
  const executablePath = proc.executablePath || "";
  const name = path.basename(executablePath || proc.name || "");
  if (name.toLowerCase() !== EXE_NAME) return false;
  if (!executablePath || !samePath(executablePath, resolvedExe)) return false;
  if (/\s--type=/.test(proc.commandLine || "")) return false;
  return true;
}

export function parseProcessList(stdout, resolvedExe) {
  const text = String(stdout || "").trim();
  if (!text) return [];
  const data = JSON.parse(text);
  const rows = Array.isArray(data) ? data : [data];
  return rows
    .map((row) => ({
      pid: Number(row.ProcessId ?? row.pid),
      executablePath: row.ExecutablePath ?? row.executablePath,
      commandLine: row.CommandLine ?? row.commandLine ?? "",
    }))
        .filter((row) => Number.isInteger(row.pid) && isMainQwenWorkProcess(row, resolvedExe));
}

export function resolveExecutable(explicitPath, { exists, env } = {}) {
  if (typeof exists !== "function") {
    throw new Error("resolveExecutable requires an exists() function");
  }
  const candidates = [];
  if (explicitPath) candidates.push(explicitPath);
  candidates.push(...defaultExeCandidates(env || process.env));
  for (const candidate of candidates) {
    if (!candidate) continue;
    if (exists(candidate)) return candidate;
    const resolved = path.resolve(candidate);
    if (exists(resolved)) return resolved;
  }
  throw new Error("qianwen.exe was not found. Pass --exe with its absolute path.");
}

export function planLaunch({ exe, port, processes, portOpen, restart }) {
  const args = buildDebugArgs(port);
  const mains = Array.isArray(processes) ? processes : [];
  if (mains.length === 0 && portOpen) {
    throw new Error(`Debug port ${port} is already in use by another program.`);
  }
  if (mains.length === 0) {
    return {
      action: "start",
      exe,
      port,
      args,
      startProcess: true,
      stopPids: [],
      startInjector: true,
    };
  }
  if (portOpen) {
    return {
      action: "reuse",
      exe,
      port,
      args,
      startProcess: false,
      stopPids: [],
      startInjector: true,
    };
  }
  if (!restart) {
    throw new Error("QwenWork is running without the debug port. Close it or omit --no-restart.");
  }
  return {
    action: "restart",
    exe,
    port,
    args,
    startProcess: true,
    stopPids: mains.map((item) => item.pid),
    startInjector: true,
  };
}

export async function executeLaunch(plan, io) {
  if (plan.stopPids?.length) await io.stop(plan.stopPids);
  if (plan.startProcess) await io.start(plan.exe, plan.args);
  await io.waitForCdp(plan.port);
  return io.startInjector(plan);
}
