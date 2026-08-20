import fs from "node:fs/promises";
import path from "node:path";
import { listTargets } from "../lib/injector.mjs";
import { classifyTarget } from "../lib/targets.mjs";

const CAPTURE_EXPRESSION = `(() => {
  const unstable = /(^|[\\s_\\-])([a-z0-9]{4,8}$|[a-z]+-[a-z0-9]{5,}$)/i;
  const tailwind = /^(flex|grid|block|inline|hidden|absolute|relative|fixed|sticky|w-|h-|p-|m-|px-|py-|mx-|my-|gap-|text-|bg-|rounded-|border-|shadow-|overflow-|items-|justify-|min-|max-|top-|left-|right-|bottom-|inset-|z-|opacity-|pointer-|select-|cursor-|transition-|duration-|font-|leading-|tracking-|whitespace-|truncate|sr-only)/;
  function classTokens(el) {
    const raw = typeof el.className === "string" ? el.className : (el.className?.baseVal || "");
    return raw.split(/\\s+/).filter(Boolean);
  }
  function stableClasses(el) {
    return classTokens(el).filter((token) => !tailwind.test(token) && !/^[A-Za-z]+-[A-Za-z0-9]{5,}$/.test(token) && !/_[A-Za-z0-9]{4,}$/.test(token));
  }
  const interesting = [...document.querySelectorAll("body, #root, [id], [role], a[href], button, textarea, [contenteditable], input")].slice(0, 180);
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
  }).filter((n) => n.id || n.role || n.href || n.stableClass.length || n.aria);
  return {
    href: location.href,
    title: document.title,
    readyState: document.readyState,
    viewport: { w: innerWidth, h: innerHeight },
    bodyClass: document.body ? [...document.body.classList] : [],
    htmlClass: [...document.documentElement.classList],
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
    send(method, params = {}, timeoutMs = 10000) {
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
const qianwen = list.filter((target) => classifyTarget(target).ok);
const others = list.map((target) => ({
  id: target.id,
  type: target.type,
  title: target.title,
  url: target.url,
  candidate: classifyTarget(target).ok,
  reason: classifyTarget(target).reason,
}));

const captures = [];
for (const target of qianwen) {
  const client = connect(target.webSocketDebuggerUrl);
  await client.ready;
  const evaluated = await client.send("Runtime.evaluate", {
    expression: CAPTURE_EXPRESSION,
    returnByValue: true,
    awaitPromise: true,
  });
  client.close();
  if (evaluated.exceptionDetails) {
    captures.push({ target: { id: target.id, type: target.type, url: target.url, title: target.title }, error: evaluated.exceptionDetails });
    continue;
  }
  captures.push({
    target: { id: target.id, type: target.type, url: target.url, title: target.title },
    document: evaluated.result?.value,
  });
}

const out = path.resolve("artifacts/dom-capture.json");
await fs.mkdir(path.dirname(out), { recursive: true });
await fs.writeFile(out, JSON.stringify({ listed: others, captures }, null, 2));
console.error(`wrote ${out} candidates=${qianwen.length} listed=${list.length}`);
