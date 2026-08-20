const SKIN_ID = "qwen-dream-skin";
const STYLE_ID = `${SKIN_ID}-style`;

export { SKIN_ID, STYLE_ID };

const CHROME_CSS = `
    html, body, body.root-launcher-normal {
      background: transparent !important;
    }
    #${SKIN_ID} {
      position: fixed;
      inset: 0;
      z-index: 0;
      pointer-events: none !important;
      background-repeat: no-repeat;
    }
    #${SKIN_ID}[data-label]::after {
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
    .chat-container-wrapper,
    #ice-container,
    #ice-container > div,
    #ice-container main,
    #ice-container .bg-primary,
    #ice-container .size-full,
    #qianwen-layout-left-panel,
    #qianwen-left-panel,
    #qianwen-layout-right-panel,
    #new-nav-tab-wrapper,
    .bg-pc-sidebar {
      background: transparent !important;
      position: relative;
      z-index: 1;
    }
    #ice-container main > div {
      background: transparent !important;
    }
    #qianwen-main-area,
    #qw-chat-content,
    #message-list-scroller,
    #ice-container main {
      background: transparent !important;
      color: rgba(255, 255, 255, 0.94) !important;
      text-shadow:
        0 1px 2px rgba(0, 0, 0, 0.65),
        0 0 12px rgba(0, 0, 0, 0.35);
    }
    #qianwen-main-area :is(p, li, h1, h2, h3, h4, h5, span, div, a, label, strong, em, button),
    #qw-chat-content :is(p, li, h1, h2, h3, h4, h5, span, div, a, label, strong, em, button),
    #message-list-scroller :is(p, li, h1, h2, h3, h4, h5, span, div, a, label, strong, em, button),
    #ice-container main :is(p, li, h1, h2, h3, h4, h5, span, div, a, label, strong, em, button) {
      color: rgba(255, 255, 255, 0.92) !important;
    }
    #qianwen-main-area :is(pre, code),
    #qw-chat-content :is(pre, code) {
      background: rgba(8, 8, 10, 0.42) !important;
      color: rgba(255, 255, 255, 0.92) !important;
      text-shadow: none;
    }
    #chat-input-wrapper,
    #qianwen-main-area [role="textbox"] {
      position: relative;
      z-index: 2;
      pointer-events: auto !important;
      background: rgba(18, 14, 12, 0.52) !important;
      backdrop-filter: blur(16px) saturate(108%) !important;
      color: rgba(255, 255, 255, 0.94) !important;
      border: 1px solid rgba(255, 255, 255, 0.12) !important;
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.18) !important;
    }
    #chat-input-wrapper [role="textbox"] {
      pointer-events: auto !important;
      background: transparent !important;
      color: rgba(255, 255, 255, 0.94) !important;
    }
`;

const FALLBACK_LAYER_BG = `
        radial-gradient(120% 80% at 0% 0%, rgba(56, 189, 248, 0.55), transparent 55%),
        radial-gradient(90% 120% at 100% 100%, rgba(167, 139, 250, 0.55), transparent 50%),
        linear-gradient(135deg, #0f172a 0%, #1e3a5f 45%, #4c1d95 100%)
`;

function layerBackground(theme) {
  if (!theme?.backgroundDataUrl) return FALLBACK_LAYER_BG.trim();
  const overlay = Number.isFinite(theme.overlay) ? theme.overlay : 0.35;
  const position = theme.backgroundPosition || "50% 50%";
  const size = theme.backgroundSize || "cover";
  const url = JSON.stringify(theme.backgroundDataUrl);
  return `linear-gradient(rgba(7, 19, 24, ${overlay}), rgba(7, 19, 24, ${overlay})), url(${url});
      background-position: ${position};
      background-size: ${size}`;
}

export function buildInjectExpression(theme = {}) {
  const extraCss = theme.extraCss || "";
  const label = theme.label || theme.name || "Qianwen Dream Skin";
  const css = `${CHROME_CSS}
    #${SKIN_ID} {
      background-image: ${layerBackground(theme)};
    }
    ${extraCss}
  `;
  return `(() => {
  const SKIN_ID = ${JSON.stringify(SKIN_ID)};
  const STYLE_ID = ${JSON.stringify(STYLE_ID)};
  const css = ${JSON.stringify(css)};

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
    document.body.insertBefore(layer, document.body.firstChild);
  }
  layer.dataset.label = ${JSON.stringify(label)};

  const roots = [document.getElementById("ice-container"), document.getElementById("qianwen-main-area"), document.body].filter(Boolean);
  const seen = new Set();
  for (const root of roots) {
    for (const el of [root, ...root.querySelectorAll("*")]) {
      if (seen.has(el) || el.id === SKIN_ID) continue;
      if (el.namespaceURI === "http://www.w3.org/2000/svg" || el.closest("svg")) continue;
      seen.add(el);
      const box = el.getBoundingClientRect();
      const covering = box.width >= innerWidth * 0.5 && box.height >= innerHeight * 0.4;
      let light = false;
      if (!covering) {
        if (box.width < innerWidth * 0.28 || box.height < 40) continue;
        const bg = getComputedStyle(el).backgroundColor;
        const m = bg.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
        light = Boolean(m && +m[1] > 220 && +m[2] > 220 && +m[3] > 220);
        if (!light) continue;
      }
      el.style.setProperty("background-color", "transparent", "important");
      el.style.setProperty("background-image", "none", "important");
    }
  }

  const textbox = document.querySelector("#chat-input-wrapper [role='textbox'], [role='textbox']");
  const inputWrap = document.getElementById("chat-input-wrapper");
  let composer = inputWrap || textbox;
  for (let i = 0; i < 8 && composer; i++) {
    const box = composer.getBoundingClientRect();
    if (box.width >= innerWidth * 0.28 && box.height >= 44 && box.height <= 240) {
      composer.style.setProperty("background-color", "rgba(18, 14, 12, 0.52)", "important");
      composer.style.setProperty("backdrop-filter", "blur(16px) saturate(108%)", "important");
      composer.style.setProperty("border", "1px solid rgba(255,255,255,0.12)", "important");
      break;
    }
    composer = composer.parentElement;
  }
  return {
    ok: Boolean(layer && style),
    skinId: layer.id,
    skinPointerEvents: getComputedStyle(layer).pointerEvents,
    bodyBg: getComputedStyle(document.body).backgroundColor,
    textboxExists: Boolean(textbox),
    inputWrapExists: Boolean(inputWrap),
    backgroundImage: getComputedStyle(layer).backgroundImage.slice(0, 80),
  };
})()`;
}

export const INJECT_EXPRESSION = buildInjectExpression();
