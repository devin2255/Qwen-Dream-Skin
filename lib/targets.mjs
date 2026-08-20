const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const ALLOWED_TYPES = new Set(["page", "other"]);
const EXCLUDED_SCHEMES = new Set(["chrome:", "chrome-extension:", "about:", "blob:", "data:"]);

export function isQwenWorkHref(href) {
  try {
    const url = new URL(href);
    if (url.protocol !== "file:") return false;
    const pathname = decodeURIComponent(url.pathname).replace(/\\/g, "/").toLowerCase();
    if (!pathname.includes("/out/renderer/index.html")) return false;
    return url.hash.includes("windowId=main");
  } catch {
    return false;
  }
}

function debuggerHost(debuggerUrl) {
  const url = new URL(debuggerUrl);
  if (url.protocol !== "ws:" && url.protocol !== "wss:") {
    throw new Error("not-ws");
  }
  return url.hostname;
}

export function classifyTarget(target) {
  if (!target?.webSocketDebuggerUrl) {
    return { ok: false, reason: "missing-debugger" };
  }
  try {
    const host = debuggerHost(target.webSocketDebuggerUrl);
    if (!LOOPBACK_HOSTS.has(host)) {
      return { ok: false, reason: "debugger-not-loopback" };
    }
  } catch {
    return { ok: false, reason: "debugger-not-loopback" };
  }

  const type = target.type || "";
  if (!ALLOWED_TYPES.has(type)) {
    return { ok: false, reason: "excluded-type" };
  }

  let url;
  try {
    url = new URL(target.url || "");
  } catch {
    return { ok: false, reason: "invalid-url" };
  }

  if (EXCLUDED_SCHEMES.has(url.protocol)) {
    return { ok: false, reason: "excluded-scheme" };
  }

  if (!isQwenWorkHref(url.href)) {
    return { ok: false, reason: "wrong-host" };
  }

  return { ok: true, reason: "candidate" };
}

export function selectTargets(list) {
  return (Array.isArray(list) ? list : []).filter((target) => classifyTarget(target).ok);
}
