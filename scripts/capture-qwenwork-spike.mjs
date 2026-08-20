import fs from "node:fs/promises";
import path from "node:path";
import { listTargets } from "../lib/injector.mjs";

const CAPTURE_EXPRESSION = `(() => {
  const tailwind = /^(flex|grid|block|inline|hidden|absolute|relative|fixed|sticky|w-|h-|p-|m-|px-|py-|mx-|my-|gap-|text-|bg-|rounded-|border-|shadow-|overflow-|items-|justify-|min-|max-|top-|left-|right-|bottom-|inset-|z-|opacity-|pointer-|select-|cursor-|transition-|duration-|font-|leading-|tracking-|whitespace-|truncate|sr-only)/;
  function classTokens(el) {
    const raw = typeof el.className === "string" ? el.className : (el.className?.baseVal || "");
    return raw.split(/\\s+/).filter(Boolean);
  }
  function stableClasses(el) {
    return classTokens(el).filter((token) => !tailwind.test(token) && !/^[A-Za-z]+-[A-Za-z0-9]{5,}$/.test(token) && !/_[A-Za-z0-9]{4,}$/.test(token));
  }
  const interesting = [...document.querySelectorAll("body, #root, [id], [role], a[href], button, textarea, [contenteditable], input, iframe")].slice(0, 220);
  const nodes = interesting.map((el) => {
    const box = el.getBoundingClientRect();
    return {
      tag: el.tagName.toLowerCase(),
      id: el.id || "",
      role: el.getAttribute("role") || "",
      href: el.getAttribute("href") || "",
      type: el.getAttribute("type") || "",
      aria: el.getAttribute("aria-label") || "",
      title: el.getAttribute("title") || "",
      data: [...el.attributes].filter((a) => a.name.startsWith("data-")).map((a) => [a.name, a.value.slice(0, 80)]),
      stableClass: stableClasses(el).slice(0, 8),
      text: (el.innerText || "").replace(/\\s+/g, " ").trim().slice(0, 60),
      w: Math.round(box.width),
      h: Math.round(box.height),
    };
  }).filter((n) => n.id || n.role || n.href || n.stableClass.length || n.aria || n.tag === "iframe");
  return {
    href: location.href,
    title: document.title,
    readyState: document.readyState,
    viewport: { w: innerWidth, h: innerHeight },
    bodyClass: document.body ? [...document.body.classList] : [],
    htmlClass: [...document.documentElement.classList],
    iframeCount: document.querySelectorAll("iframe").length,
    textboxCount: document.querySelectorAll("[role=textbox], textarea, [contenteditable=true]").length,
    nodes,
  };
})()`;

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let nextId = 0;
  const pending = new Map();
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (!message.id || !pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(JSON.stringify(message.error)));
    else resolve(message.result);
  });
  const ready = new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  return {
    ready,
    send(method, params = {}, timeoutMs = 15000) {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
        setTimeout(() => {
          if (!pending.has(id)) return;
          pending.delete(id);
          reject(new Error(`timeout ${method}`));
        }, timeoutMs);
      });
    },
    close() { ws.close(); },
  };
}

const port = Number(process.env.QWEN_CDP_PORT || 9335);
const list = await listTargets(port);
const captures = [];
for (const target of list) {
  if (!target.webSocketDebuggerUrl) continue;
  const client = connect(target.webSocketDebuggerUrl);
  await client.ready;
  const evaluated = await client.send("Runtime.evaluate", {
    expression: CAPTURE_EXPRESSION,
    returnByValue: true,
    awaitPromise: true,
  });
  client.close();
  captures.push({
    target: { id: target.id, type: target.type, url: target.url, title: target.title },
    error: evaluated.exceptionDetails || null,
    document: evaluated.result?.value || null,
  });
}

const outDir = path.resolve("artifacts");
await fs.mkdir(outDir, { recursive: true });
const listed = list.map((target) => ({
  id: target.id,
  type: target.type,
  title: target.title,
  url: target.url,
}));
await fs.writeFile(path.join(outDir, "qwenwork-targets.json"), JSON.stringify(listed, null, 2));
await fs.writeFile(path.join(outDir, "qwenwork-dom-capture.json"), JSON.stringify({ listed, captures }, null, 2));
console.error(`wrote artifacts candidates=${captures.length} listed=${list.length}`);
for (const capture of captures) {
  const doc = capture.document;
  console.log(JSON.stringify({
    title: capture.target.title,
    url: capture.target.url,
    viewport: doc?.viewport,
    iframeCount: doc?.iframeCount,
    textboxCount: doc?.textboxCount,
    bodyClass: doc?.bodyClass,
    ids: (doc?.nodes || []).filter((n) => n.id).map((n) => n.id).slice(0, 40),
    roles: [...new Set((doc?.nodes || []).map((n) => n.role).filter(Boolean))],
  }, null, 2));
}
