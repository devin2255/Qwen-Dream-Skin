import path from "node:path";
import { fileURLToPath } from "node:url";
import { INJECT_EXPRESSION, buildInjectExpression, REMOVE_EXPRESSION } from "./skin.mjs";
import { interpretProbe, PROBE_EXPRESSION } from "./probe.mjs";
import { selectTargets } from "./targets.mjs";
import { loadTheme } from "./theme.mjs";

const LOOPBACK = "127.0.0.1";
const DEFAULT_THEME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../assets/themes/dusk-bloom");

let activeInjectExpression = INJECT_EXPRESSION;

export function setInjectExpression(expression) {
  activeInjectExpression = expression;
}

export async function applyThemeDir(themeDir) {
  const theme = await loadTheme(themeDir);
  setInjectExpression(buildInjectExpression(theme));
  return theme;
}

export function parseArgs(argv) {
  const options = {
    port: Number(process.env.QWEN_CDP_PORT || 9335),
    mode: "watch",
    intervalMs: 900,
    themeDir: process.env.QWEN_THEME_DIR || DEFAULT_THEME_DIR,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--watch") options.mode = "watch";
    else if (arg === "--once") options.mode = "once";
    else if (arg === "--port") options.port = Number(argv[++i]);
    else if (arg === "--interval-ms") options.intervalMs = Number(argv[++i]);
    else if (arg === "--theme-dir") options.themeDir = path.resolve(argv[++i]);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!Number.isInteger(options.port) || options.port < 1024 || options.port > 65535) {
    throw new Error(`Invalid port: ${options.port}`);
  }
  if (!Number.isFinite(options.intervalMs) || options.intervalMs < 250 || options.intervalMs > 30000) {
    throw new Error(`Invalid interval: ${options.intervalMs}`);
  }
  return options;
}

export function cdpHttpBase(port) {
  return `http://${LOOPBACK}:${port}`;
}

export async function listTargets(port) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    const response = await fetch(`${cdpHttpBase(port)}/json/list`, { signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

class CdpSession {
  constructor(target) {
    this.target = target;
    this.ws = new WebSocket(target.webSocketDebuggerUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;
  }

  async open() {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("CDP WebSocket open timed out")), 5000);
      this.ws.addEventListener("open", () => {
        clearTimeout(timeout);
        resolve();
      }, { once: true });
      this.ws.addEventListener("error", () => {
        clearTimeout(timeout);
        reject(new Error("CDP WebSocket open failed"));
      }, { once: true });
    });
    this.ws.addEventListener("message", (event) => this.onMessage(event));
    this.ws.addEventListener("close", () => {
      this.closed = true;
      for (const pending of this.pending.values()) {
        clearTimeout(pending.timeout);
        pending.reject(new Error("CDP socket closed"));
      }
      this.pending.clear();
    });
    await this.send("Runtime.enable");
    await this.send("Page.enable");
    return this;
  }

  onMessage(event) {
    const message = JSON.parse(String(event.data));
    if (message.id) {
      const pending = this.pending.get(message.id);
      if (!pending) return;
      clearTimeout(pending.timeout);
      this.pending.delete(message.id);
      if (message.error) pending.reject(new Error(`${message.error.message} (${message.error.code})`));
      else pending.resolve(message.result);
      return;
    }
    for (const listener of this.listeners.get(message.method) ?? []) listener(message.params ?? {});
  }

  on(method, listener) {
    const listeners = this.listeners.get(method) ?? [];
    listeners.push(listener);
    this.listeners.set(method, listeners);
  }

  send(method, params = {}, timeoutMs = 10000) {
    if (this.closed) return Promise.reject(new Error("CDP session is closed"));
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`timeout ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timeout });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const response = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (response.exceptionDetails) {
      const detail = response.exceptionDetails.exception?.description ?? response.exceptionDetails.text;
      throw new Error(`Renderer evaluation failed: ${detail}`);
    }
    return response.result?.value;
  }

  close() {
    if (!this.closed) this.ws.close();
    this.closed = true;
  }
}

export async function probeAndInject(session) {
  const raw = await session.evaluate(PROBE_EXPRESSION);
  const probed = interpretProbe(raw);
  if (!probed.ok) {
    return { ok: false, reason: probed.reason, probe: raw };
  }
  const injected = await session.evaluate(activeInjectExpression);
  return { ok: Boolean(injected?.ok), reason: injected?.ok ? "injected" : "inject-failed", surface: probed.surface, probe: raw, injected };
}

function logSkip(target, reason) {
    console.error(`[qwenwork-skin] skip ${target.id}: ${reason} (${target.url || target.title || "no-url"})`);
}

export async function attachTarget(target, sessions, skipLog) {
  if (sessions.has(target.id)) return;
  let session;
  try {
    session = await new CdpSession(target).open();
    const result = await probeAndInject(session);
    if (!result.ok) {
      session.close();
      const key = `${target.id}:${result.reason}`;
      if (skipLog.get(target.id) !== key) {
        skipLog.set(target.id, key);
        logSkip(target, result.reason);
      }
      return;
    }
    skipLog.delete(target.id);
    session.on("Page.loadEventFired", () => {
      setTimeout(() => {
        probeAndInject(session).then((again) => {
          if (!again.ok) {
            console.error(`[qwenwork-skin] reinject skipped ${target.id}: ${again.reason}`);
            return;
          }
          console.error(`[qwenwork-skin] reinjected ${target.id}`);
        }).catch((error) => {
          console.error(`[qwenwork-skin] reinject failed ${target.id}: ${error.message}`);
        });
      }, 250);
    });
    sessions.set(target.id, session);
    console.error(`[qwenwork-skin] injected ${target.id} ${result.surface || ""} (${target.title || target.url})`);
  } catch (error) {
    session?.close();
    console.error(`[qwenwork-skin] target ${target.id} rejected: ${error.message}`);
  }
}

export async function tick(port, sessions, skipLog) {
  const list = await listTargets(port);
  const targets = selectTargets(list);
  const activeIds = new Set(targets.map((target) => target.id));
  for (const [id, session] of sessions) {
    if (!activeIds.has(id) || session.closed) {
      session.close();
      sessions.delete(id);
    }
  }
  for (const [id] of skipLog) {
    if (!activeIds.has(id) && !sessions.has(id)) skipLog.delete(id);
  }
  for (const target of targets) {
    await attachTarget(target, sessions, skipLog);
  }
  return { listed: list.length, candidates: targets.length, attached: sessions.size };
}

export async function evaluateOnTargets(port, expression) {
  const list = await listTargets(port);
  const targets = selectTargets(list);
  const results = [];
  for (const target of targets) {
    const session = await new CdpSession(target).open();
    try {
      results.push(await session.evaluate(expression));
    } finally {
      session.close();
    }
  }
  return results;
}

export async function runOnce(port) {
  const list = await listTargets(port);
  const targets = selectTargets(list);
  if (targets.length === 0) {
    console.error("[qwenwork-skin] no QwenWork candidate in /json/list");
    console.error(JSON.stringify(list.map((t) => ({ type: t.type, url: t.url, title: t.title })), null, 2));
    process.exitCode = 1;
    return;
  }
  const sessions = new Map();
  const skipLog = new Map();
  for (const target of targets) {
    await attachTarget(target, sessions, skipLog);
  }
  const attached = [...sessions.values()];
  if (attached.length === 0) {
    process.exitCode = 2;
  }
  for (const session of attached) session.close();
}

export async function runWatch(options) {
  const sessions = new Map();
  const skipLog = new Map();
  let stopping = false;
  const stop = () => { stopping = true; };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  console.error(`[qwenwork-skin] watching ${cdpHttpBase(options.port)}/json/list`);
  while (!stopping) {
    try {
      await tick(options.port, sessions, skipLog);
    } catch (error) {
      console.error(`[qwenwork-skin] ${error.message}`);
    }
    await new Promise((resolve) => setTimeout(resolve, options.intervalMs));
  }
  for (const session of sessions.values()) session.close();
}

