import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { listTargets } from "./injector.mjs";
import { parseProcessList } from "./launch.mjs";

export function exists(candidate) {
  try {
    return fs.existsSync(candidate);
  } catch {
    return false;
  }
}

export function execFileAsync(file, args) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { windowsHide: true }, (error, stdout, stderr) => {
      if (error) reject(Object.assign(error, { stdout, stderr }));
      else resolve({ stdout, stderr });
    });
  });
}

export async function listMainProcesses(exe) {
  const command = [
    "Get-CimInstance Win32_Process -Filter \"Name='QwenWorkCN.exe'\" |",
    "Select-Object ProcessId,ExecutablePath,CommandLine |",
    "ConvertTo-Json -Compress",
  ].join(" ");
  try {
    const { stdout } = await execFileAsync("powershell.exe", [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      command,
    ]);
    return parseProcessList(stdout, exe);
  } catch {
    return [];
  }
}

export async function isCdpOpen(port) {
  try {
    await listTargets(port);
    return true;
  } catch {
    return false;
  }
}

export function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export async function stopPids(pids) {
  for (const pid of pids) {
    try {
      await execFileAsync("taskkill.exe", ["/PID", String(pid), "/T"]);
    } catch {
      try { process.kill(pid); } catch { /* already gone */ }
    }
  }
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline && pids.some(pidAlive)) {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!pids.some(pidAlive)) return;
  for (const pid of pids) {
    if (!pidAlive(pid)) continue;
    try {
      await execFileAsync("taskkill.exe", ["/F", "/PID", String(pid), "/T"]);
    } catch { /* last attempt */ }
  }
}

export function startQwenWork(exe, args) {
  const child = spawn(exe, args, {
    cwd: path.dirname(exe),
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  });
  child.unref();
  return child;
}

export async function waitForCdp(port, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      await listTargets(port);
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }
  const detail = lastError?.message ? `: ${lastError.message}` : "";
  throw new Error(`QwenWork did not expose CDP on 127.0.0.1:${port} within ${timeoutMs}ms${detail}`);
}
