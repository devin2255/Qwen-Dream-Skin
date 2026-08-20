const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);
const ALLOWED_TYPES = new Set(["page", "other"]);
const EXCLUDED_SCHEMES = new Set(["chrome:", "chrome-extension:", "about:", "blob:", "data:"]);

export function isQianwenHost(hostname) {
  const host = String(hostname || "").replace(/^\[|\]$/g, "").toLowerCase();
  return host === "qianwen.com" || host === "www.qianwen.com" || host.endsWith(".qianwen.com");
}

export function isQianwenHref(href) {
  try {
    const url = new URL(href);
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    return isQianwenHost(url.hostname);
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
    // Quark lists the real https://www.qianwen.com/ shell as chrome://newtab/.
    if (type === "page" && url.protocol === "chrome:" && url.hostname === "newtab") {
      return { ok: true, reason: "masked-newtab" };
    }
    return { ok: false, reason: "excluded-scheme" };
  }

  if (!isQianwenHref(url.href)) {
    return { ok: false, reason: "wrong-host" };
  }

  return { ok: true, reason: "candidate" };
}

export function selectTargets(list) {
  return (Array.isArray(list) ? list : []).filter((target) => classifyTarget(target).ok);
}
