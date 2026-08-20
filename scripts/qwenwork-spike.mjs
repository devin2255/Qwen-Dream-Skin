import fs from "node:fs/promises";
import path from "node:path";
import { listTargets } from "../lib/injector.mjs";

const SKIN_ID = "qwenwork-dream-skin-spike";
const STYLE_ID = `${SKIN_ID}-style`;

const injectExpression = `(() => {
  const SKIN_ID = ${JSON.stringify(SKIN_ID)};
  const STYLE_ID = ${JSON.stringify(STYLE_ID)};
  const css = \`
    html, body, #root {
      background: transparent !important;
    }
    #\${SKIN_ID} {
      position: fixed;
      inset: 0;
      z-index: 0;
      pointer-events: none !important;
      background:
        radial-gradient(120% 80% at 0% 0%, rgba(56, 189, 248, 0.45), transparent 55%),
        linear-gradient(135deg, #0f172a 0%, #1e3a5f 45%, #4c1d95 100%);
    }
    #\${SKIN_ID}[data-label]::after {
      content: attr(data-label);
      position: absolute;
      left: 10px;
      top: 6px;
      font: 600 11px/1 "Segoe UI", "Microsoft YaHei UI", sans-serif;
      color: rgba(255, 255, 255, 0.72);
      pointer-events: none;
    }
    #root {
      position: relative;
      z-index: 1;
    }
    [data-voice-input-target="chat-input"] {
      position: relative;
      z-index: 2;
      pointer-events: auto !important;
    }
  \`;
  let style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement("style");
    style.id = STYLE_ID;
    document.documentElement.appendChild(style);
  }
  style.textContent = css;
  let layer = document.getElementById(SKIN_ID);
  if (!layer) {
    layer = document.createElement("div");
    layer.id = SKIN_ID;
    layer.setAttribute("aria-hidden", "true");
    layer.dataset.label = "QwenWork Dream Skin spike";
    document.body.insertBefore(layer, document.body.firstChild);
  }
  const input = document.querySelector('[data-voice-input-target="chat-input"]');
  return {
    ok: Boolean(layer && style && input),
    href: location.href,
    title: document.title,
    skinPointerEvents: getComputedStyle(layer).pointerEvents,
    inputExists: Boolean(input),
    inputPointerEvents: input ? getComputedStyle(input).pointerEvents : null,
    bodyBg: getComputedStyle(document.body).backgroundColor,
    viewport: { w: innerWidth, h: innerHeight },
  };
})()`;

const verifyExpression = `(() => {
  const layer = document.getElementById(${JSON.stringify(SKIN_ID)});
  const input = document.querySelector('[data-voice-input-target="chat-input"]');
  if (!layer || !input) return { ok: false, reason: "missing-nodes" };
  const layerBox = layer.getBoundingClientRect();
  const inputBox = input.getBoundingClientRect();
  const hit = document.elementFromPoint(
    Math.max(1, Math.floor(inputBox.left + Math.min(24, inputBox.width / 2))),
    Math.max(1, Math.floor(inputBox.top + Math.min(20, inputBox.height / 2))),
  );
  return {
    ok: true,
    skinPointerEvents: getComputedStyle(layer).pointerEvents,
    inputPointerEvents: getComputedStyle(input).pointerEvents,
    bodyBg: getComputedStyle(document.body).backgroundColor,
    layerCoversViewport: layerBox.width >= innerWidth - 1 && layerBox.height >= innerHeight - 1,
    hitTag: hit ? hit.tagName.toLowerCase() : null,
    hitId: hit ? hit.id : "",
    hitIsSkin: Boolean(hit && hit.id === ${JSON.stringify(SKIN_ID)}),
    hitInsideInput: Boolean(hit && input.contains(hit)),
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

async function evaluate(client, expression) {
  const result = await client.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result?.value;
}

const list = await listTargets(9335);
const target = list.find((item) => (item.url || "").includes("index.html#windowId=main"));
if (!target) {
  console.error("No QwenWork main window");
  console.error(JSON.stringify(list.map((t) => ({ type: t.type, url: t.url, title: t.title })), null, 2));
  process.exit(1);
}

const client = connect(target.webSocketDebuggerUrl);
await client.ready;
const injected = await evaluate(client, injectExpression);
const verified = await evaluate(client, verifyExpression);
client.close();

const report = { target: { type: target.type, title: target.title, url: target.url }, injected, verified };
const out = path.resolve("artifacts/qwenwork-spike-report.json");
await fs.mkdir(path.dirname(out), { recursive: true });
await fs.writeFile(out, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));

const pass = Boolean(
  injected?.ok
  && verified?.ok
  && verified.skinPointerEvents === "none"
  && verified.inputPointerEvents === "auto"
  && verified.hitIsSkin === false
  && verified.hitInsideInput === true
  && verified.layerCoversViewport === true
);
console.error(pass ? "SPIKE_PASS" : "SPIKE_FAIL");
process.exit(pass ? 0 : 2);
