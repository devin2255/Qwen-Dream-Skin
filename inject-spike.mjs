import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";

const CDP_BASE = process.env.QWEN_CDP || "http://127.0.0.1:9335";
const SKIN_ID = "qwen-dream-skin-spike";
const STYLE_ID = `${SKIN_ID}-style`;

function getJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        try {
          resolve(JSON.parse(data));
        } catch (error) {
          reject(error);
        }
      });
    }).on("error", reject);
  });
}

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
    close() {
      ws.close();
    },
  };
}

const injectExpression = `(() => {
  const SKIN_ID = ${JSON.stringify(SKIN_ID)};
  const STYLE_ID = ${JSON.stringify(STYLE_ID)};
  const css = \`
    html, body.root-launcher-normal {
      background: transparent !important;
    }
    #\${SKIN_ID} {
      position: fixed;
      inset: 0;
      z-index: 0;
      pointer-events: none !important;
      background:
        radial-gradient(120% 80% at 0% 0%, rgba(56, 189, 248, 0.55), transparent 55%),
        radial-gradient(90% 120% at 100% 100%, rgba(167, 139, 250, 0.55), transparent 50%),
        linear-gradient(135deg, #0f172a 0%, #1e3a5f 45%, #4c1d95 100%);
    }
    #\${SKIN_ID}[data-label]::after {
      content: attr(data-label);
      position: absolute;
      left: 10px;
      top: 6px;
      font: 600 11px/1 "Segoe UI", "Microsoft YaHei UI", sans-serif;
      color: rgba(255, 255, 255, 0.72);
      letter-spacing: 0.04em;
      pointer-events: none;
    }
    #root,
    .qianwen-quark-page-wrapper,
    .chat-page-launcher,
    .chat-room,
    .chat-container-wrapper {
      background: transparent !important;
      position: relative;
      z-index: 1;
    }
    #chat-input-wrapper {
      position: relative;
      z-index: 2;
      pointer-events: auto !important;
    }
    #chat-input-wrapper [role="textbox"] {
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
    layer.dataset.label = "Qianwen Dream Skin spike";
    document.body.insertBefore(layer, document.body.firstChild);
  }

  const textbox = document.querySelector("#chat-input-wrapper [role='textbox'], [role='textbox']");
  const inputWrap = document.getElementById("chat-input-wrapper");
  const layerStyle = getComputedStyle(layer);
  const boxStyle = textbox ? getComputedStyle(textbox) : null;
  const wrapStyle = inputWrap ? getComputedStyle(inputWrap) : null;
  const bodyStyle = getComputedStyle(document.body);

  return {
    ok: Boolean(layer && style && textbox && inputWrap),
    skinId: layer.id,
    skinPointerEvents: layerStyle.pointerEvents,
    skinZ: layerStyle.zIndex,
    bodyBg: bodyStyle.backgroundColor,
    textboxExists: Boolean(textbox),
    textboxPointerEvents: boxStyle ? boxStyle.pointerEvents : null,
    inputWrapPointerEvents: wrapStyle ? wrapStyle.pointerEvents : null,
    viewport: { w: innerWidth, h: innerHeight },
    title: document.title,
  };
})()`;

const verifyExpression = `(() => {
  const layer = document.getElementById(${JSON.stringify(SKIN_ID)});
  const textbox = document.querySelector("#chat-input-wrapper [role='textbox'], [role='textbox']");
  const inputWrap = document.getElementById("chat-input-wrapper");
  if (!layer || !textbox || !inputWrap) {
    return { ok: false, reason: "missing-nodes" };
  }
  const layerBox = layer.getBoundingClientRect();
  const inputBox = inputWrap.getBoundingClientRect();
  const hit = document.elementFromPoint(
    Math.max(1, Math.floor(inputBox.left + 24)),
    Math.max(1, Math.floor(inputBox.top + Math.min(20, inputBox.height / 2)))
  );
  return {
    ok: true,
    skinPointerEvents: getComputedStyle(layer).pointerEvents,
    textboxPointerEvents: getComputedStyle(textbox).pointerEvents,
    inputWrapPointerEvents: getComputedStyle(inputWrap).pointerEvents,
    bodyBg: getComputedStyle(document.body).backgroundColor,
    layerCoversViewport: layerBox.width >= innerWidth - 1 && layerBox.height >= innerHeight - 1,
    hitTag: hit ? hit.tagName.toLowerCase() : null,
    hitId: hit ? hit.id : "",
    hitIsSkin: Boolean(hit && hit.id === ${JSON.stringify(SKIN_ID)}),
    hitInsideInput: Boolean(hit && inputWrap.contains(hit)),
  };
})()`;

async function evaluate(client, expression) {
  const result = await client.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    throw new Error(JSON.stringify(result.exceptionDetails, null, 2));
  }
  return result.result?.value;
}

function pickLauncher(targets) {
  return targets.find((target) => {
    const url = target.url || "";
    return url.includes("www.qianwen.com/desktop-pages/launcher")
      || url.includes("qianwen.com/desktop-pages/");
  });
}

const outDir = path.resolve("D:\\Vibe_Coding\\qianwen-dream-skin\\artifacts");
await fs.mkdir(outDir, { recursive: true });

const list = await getJson(`${CDP_BASE}/json/list`);
const target = pickLauncher(list);
if (!target) {
  console.error("No Qianwen launcher target. Start the app with --remote-debugging-port=9335");
  console.error(JSON.stringify(list.map((t) => ({ type: t.type, url: t.url, title: t.title })), null, 2));
  process.exit(1);
}

const client = connect(target.webSocketDebuggerUrl);
await client.ready;
const injected = await evaluate(client, injectExpression);
const verified = await evaluate(client, verifyExpression);
let screenshot = null;
let screenshotError = null;
try {
  await client.send("Page.enable");
  const shot = await client.send("Page.captureScreenshot", { format: "png", fromSurface: true }, 20000);
  const shotPath = path.join(outDir, "spike-background.png");
  await fs.writeFile(shotPath, Buffer.from(shot.data, "base64"));
  screenshot = shotPath;
} catch (error) {
  screenshotError = String(error);
}
client.close();

const report = {
  target: { type: target.type, title: target.title, url: target.url },
  injected,
  verified,
  screenshot,
  screenshotError,
};
await fs.writeFile(path.join(outDir, "spike-report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));

const pass = Boolean(
  injected?.ok
  && verified?.ok
  && verified.skinPointerEvents === "none"
  && verified.textboxPointerEvents === "auto"
  && verified.inputWrapPointerEvents === "auto"
  && verified.hitIsSkin === false
  && verified.hitInsideInput === true
  && verified.layerCoversViewport === true
);
if (!pass) {
  console.error("SPIKE_FAIL");
  process.exit(2);
}
console.error("SPIKE_PASS");
