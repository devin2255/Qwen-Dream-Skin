import { describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {
  buildDebugArgs,
  parseLaunchArgs,
  parseProcessList,
  isMainQwenWorkProcess,
  parseUpdaterCfg,
  resolveFromInstallRoot,
  defaultExeCandidates,
  resolveExecutable,
  planLaunch,
  executeLaunch,
} from "../lib/launch.mjs";

const EXE = "D:\\software\\QianwenApp\\qianwen.exe";
const ROOT = "D:\\software\\QwenWorkCN";
const VER = "0.1.8-26081406";
const WORK_EXE = path.join(ROOT, VER, "QwenWorkCN.exe");

describe("buildDebugArgs", () => {
  it("binds only loopback and the given port", () => {
    assert.deepEqual(buildDebugArgs(9335), [
      "--remote-debugging-port=9335",
      "--remote-debugging-address=127.0.0.1",
    ]);
  });

  it("rejects a non-loopback address override", () => {
    assert.throws(() => buildDebugArgs(9335, "0.0.0.0"), /loopback/i);
  });
});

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

describe("parseLaunchArgs", () => {
  it("defaults to port 9335, restart without CDP, and watch injector", () => {
    const options = parseLaunchArgs([]);
    assert.equal(options.port, 9335);
    assert.equal(options.restart, true);
    assert.equal(options.dryRun, false);
    assert.equal(options.mode, "watch");
  });

  it("accepts --exe, --port, --theme-dir, --dry-run, and --no-restart", () => {
    const options = parseLaunchArgs([
      "--exe",
      EXE,
      "--port",
      "9444",
      "--theme-dir",
      "D:\\themes\\dusk",
      "--dry-run",
      "--no-restart",
    ]);
    assert.equal(options.exe, EXE);
    assert.equal(options.port, 9444);
    assert.match(options.themeDir, /dusk$/);
    assert.equal(options.dryRun, true);
    assert.equal(options.restart, false);
  });

  it("rejects an invalid port", () => {
    assert.throws(() => parseLaunchArgs(["--port", "80"]), /Invalid port/);
  });
});

describe("isMainQwenWorkProcess", () => {
  it("keeps the main QwenWorkCN.exe and drops Chromium children", () => {
    assert.equal(
      isMainQwenWorkProcess({
        name: "QwenWorkCN.exe",
        executablePath: WORK_EXE,
        commandLine: `"${WORK_EXE}" --remote-debugging-port=9335`,
      }, WORK_EXE),
      true,
    );
    assert.equal(
      isMainQwenWorkProcess({
        name: "QwenWorkCN.exe",
        executablePath: WORK_EXE,
        commandLine: `"${WORK_EXE}" --type=renderer --remote-debugging-port=9335`,
      }, WORK_EXE),
      false,
    );
    assert.equal(
      isMainQwenWorkProcess({
        name: "QwenWorkCN.exe",
        executablePath: WORK_EXE,
        commandLine: `${WORK_EXE} ${path.join("D:", "software", "QwenWorkCN", "0.1.8-26081406", "resources", "app.asar", "out", "main", "browser-extension-relay-worker.js")}`,
      }, WORK_EXE),
      false,
    );
  });
});

describe("parseProcessList", () => {
  it("normalizes CIM JSON and keeps only the main process for the resolved exe", () => {
    const stdout = JSON.stringify([
      {
        ProcessId: 11,
        ExecutablePath: WORK_EXE,
        CommandLine: `"${WORK_EXE}" --remote-debugging-port=9335`,
      },
      {
        ProcessId: 12,
        ExecutablePath: WORK_EXE,
        CommandLine: `"${WORK_EXE}" --type=gpu-process`,
      },
      {
        ProcessId: 13,
        ExecutablePath: "D:\\other\\QwenWorkCN.exe",
        CommandLine: "D:\\other\\QwenWorkCN.exe",
      },
    ]);
    const list = parseProcessList(stdout, WORK_EXE);
    assert.deepEqual(list, [{ pid: 11, executablePath: WORK_EXE, commandLine: `"${WORK_EXE}" --remote-debugging-port=9335` }]);
  });

  it("treats a single CIM object as a one-item list", () => {
    const stdout = JSON.stringify({
      ProcessId: 9,
      ExecutablePath: WORK_EXE,
      CommandLine: WORK_EXE,
    });
    const list = parseProcessList(stdout, WORK_EXE);
    assert.equal(list.length, 1);
    assert.equal(list[0].pid, 9);
  });
});

describe("defaultExeCandidates", () => {
  it("lists QwenWorkCN install roots and QWENWORK_EXE", () => {
    const list = defaultExeCandidates({
      QWENWORK_EXE: "E:\\custom\\QwenWorkCN.exe",
      LOCALAPPDATA: "C:\\Users\\x\\AppData\\Local",
      ProgramFiles: "C:\\Program Files",
    });
    assert.equal(list[0], "E:\\custom\\QwenWorkCN.exe");
    assert.ok(list.some((p) => p.endsWith("QwenWorkCN") || p.toLowerCase().endsWith("qwenworkcn.exe")));
  });
});

describe("resolveExecutable", () => {
  it("prefers --exe when the file exists", () => {
    const resolved = resolveExecutable(WORK_EXE, {
      exists: (candidate) => candidate === WORK_EXE,
      env: {},
    });
    assert.equal(resolved, WORK_EXE);
  });

  it("resolves an install root via updater.cfg", () => {
    const cfg = path.join(ROOT, "updater.cfg");
    const resolved = resolveExecutable(ROOT, {
      exists: (p) => p === cfg || p === ROOT || p === WORK_EXE,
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
    const cfg = path.join(ROOT, "updater.cfg");
    const resolved = resolveExecutable(launcher, {
      exists: (p) => [launcher, ROOT, cfg, WORK_EXE].includes(p),
      readFile: () => JSON.stringify({
        currentVersion: VER,
        appExecutableName: "QwenWorkCN.exe",
      }),
      listDirs: () => [VER],
      env: {},
    });
    assert.equal(resolved, WORK_EXE);
  });

  it("falls back to known install paths", () => {
    const fallbackRoot = path.join("D:", "software", "QwenWorkCN");
    const cfg = path.join(fallbackRoot, "updater.cfg");
    const exe = path.join(fallbackRoot, VER, "QwenWorkCN.exe");
    const resolved = resolveExecutable(undefined, {
      exists: (candidate) => [fallbackRoot, cfg, exe].includes(candidate)
        || candidate.toLowerCase() === fallbackRoot.toLowerCase()
        || candidate.toLowerCase() === cfg.toLowerCase()
        || candidate.toLowerCase() === exe.toLowerCase(),
      readFile: () => JSON.stringify({
        currentVersion: VER,
        appExecutableName: "QwenWorkCN.exe",
      }),
      listDirs: () => [VER],
      env: { LOCALAPPDATA: "C:\\Users\\x\\AppData\\Local", ProgramFiles: "C:\\Program Files" },
    });
    assert.equal(resolved.toLowerCase(), exe.toLowerCase());
  });

  it("throws when no candidate exists", () => {
    assert.throws(
      () => resolveExecutable(undefined, { exists: () => false, env: {} }),
      /QwenWorkCN\.exe/i,
    );
  });
});

describe("planLaunch", () => {
  it("starts qianwen when nothing is running", () => {
    const plan = planLaunch({
      exe: EXE,
      port: 9335,
      processes: [],
      portOpen: false,
      restart: true,
    });
    assert.equal(plan.action, "start");
    assert.equal(plan.startProcess, true);
    assert.deepEqual(plan.stopPids, []);
    assert.deepEqual(plan.args, buildDebugArgs(9335));
  });

  it("reuses a running instance that already exposes CDP", () => {
    const plan = planLaunch({
      exe: EXE,
      port: 9335,
      processes: [{ pid: 42, executablePath: EXE, commandLine: EXE }],
      portOpen: true,
      restart: true,
    });
    assert.equal(plan.action, "reuse");
    assert.equal(plan.startProcess, false);
    assert.deepEqual(plan.stopPids, []);
  });

  it("restarts a running instance that has no debug port", () => {
    const plan = planLaunch({
      exe: EXE,
      port: 9335,
      processes: [{ pid: 42, executablePath: EXE, commandLine: EXE }],
      portOpen: false,
      restart: true,
    });
    assert.equal(plan.action, "restart");
    assert.deepEqual(plan.stopPids, [42]);
    assert.equal(plan.startProcess, true);
  });

  it("refuses to kill when --no-restart and CDP is missing", () => {
    assert.throws(
      () => planLaunch({
        exe: EXE,
        port: 9335,
        processes: [{ pid: 42, executablePath: EXE, commandLine: EXE }],
        portOpen: false,
        restart: false,
      }),
      /QwenWork|no-restart|without the debug port/i,
    );
  });

  it("fails when the debug port is open but qianwen is not ours", () => {
    assert.throws(
      () => planLaunch({
        exe: EXE,
        port: 9335,
        processes: [],
        portOpen: true,
        restart: true,
      }),
      /already in use/i,
    );
  });
});

describe("executeLaunch", () => {
  it("stops, starts, waits for CDP, then starts the injector", async () => {
    const calls = [];
    const io = {
      stop: async (pids) => { calls.push(["stop", pids]); },
      start: async (exe, args) => { calls.push(["start", exe, args]); },
      waitForCdp: async (port) => { calls.push(["wait", port]); },
      startInjector: async (plan) => { calls.push(["injector", plan.port]); return { injectorPid: 7 }; },
    };
    const plan = planLaunch({
      exe: EXE,
      port: 9335,
      processes: [{ pid: 42, executablePath: EXE, commandLine: EXE }],
      portOpen: false,
      restart: true,
    });
    const result = await executeLaunch(plan, io);
    assert.deepEqual(calls, [
      ["stop", [42]],
      ["start", EXE, buildDebugArgs(9335)],
      ["wait", 9335],
      ["injector", 9335],
    ]);
    assert.equal(result.injectorPid, 7);
  });

  it("skips stop/start when reusing an existing debug session", async () => {
    const calls = [];
    const io = {
      stop: async () => { calls.push("stop"); },
      start: async () => { calls.push("start"); },
      waitForCdp: async (port) => { calls.push(["wait", port]); },
      startInjector: async () => { calls.push("injector"); return { injectorPid: 8 }; },
    };
    const plan = planLaunch({
      exe: EXE,
      port: 9335,
      processes: [{ pid: 42, executablePath: EXE, commandLine: EXE }],
      portOpen: true,
      restart: true,
    });
    await executeLaunch(plan, io);
    assert.deepEqual(calls, [["wait", 9335], "injector"]);
  });
});
