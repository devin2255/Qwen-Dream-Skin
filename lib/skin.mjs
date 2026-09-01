const SKIN_ID = "qwenwork-dream-skin";
const STYLE_ID = `${SKIN_ID}-style`;

export { SKIN_ID, STYLE_ID };

function readScrim(safeArea, rgb) {
  if (safeArea === "right") {
    return `linear-gradient(270deg, rgb(${rgb} / .90) 0%, rgb(${rgb} / .62) 36%, rgb(${rgb} / .22) 68%, rgb(${rgb} / .06) 88%, transparent 100%)`;
  }
  if (safeArea === "center") {
    return `radial-gradient(ellipse at center, rgb(${rgb} / .28) 0%, rgb(${rgb} / .52) 42%, rgb(${rgb} / .12) 100%)`;
  }
  if (safeArea === "none") {
    return `linear-gradient(rgb(${rgb} / .34), rgb(${rgb} / .16))`;
  }
  return `linear-gradient(90deg, rgb(${rgb} / .90) 0%, rgb(${rgb} / .62) 28%, rgb(${rgb} / .36) 52%, rgb(${rgb} / .14) 76%, rgb(${rgb} / .04) 90%, transparent 100%)`;
}

function chromeCss(theme = {}) {
  const overlay = Number.isFinite(Number(theme.overlay)) ? Number(theme.overlay) : 0;
  const safeArea = ["left", "right", "center", "none"].includes(theme.safeArea) ? theme.safeArea : "left";
  return `
    html[data-dream-shell="light"] {
      --qw-text: rgba(34, 39, 42, 0.92);
      --qw-muted: rgba(34, 39, 42, 0.72);
      --qw-sidebar: rgb(250 251 251 / 0.82);
      --qw-task-sidebar: rgb(250 251 251 / 0.90);
      --qw-card: rgb(250 251 251 / 0.88);
      --qw-task-veil: rgba(250, 251, 251, 0.10);
      --qw-home-veil: rgba(255, 255, 255, ${overlay});
      --qw-read-scrim: ${readScrim(safeArea, "250 251 251")};
      --qw-composer: rgba(255, 255, 255, 0.78);
    }
    html[data-dream-shell="dark"] {
      --qw-text: rgba(255, 255, 255, 0.94);
      --qw-muted: rgba(255, 255, 255, 0.78);
      --qw-sidebar: rgb(25 28 34 / 0.82);
      --qw-task-sidebar: rgb(25 28 34 / 0.90);
      --qw-card: rgb(25 28 34 / 0.86);
      --qw-task-veil: rgba(17, 19, 24, 0.10);
      --qw-home-veil: rgba(17, 19, 24, ${overlay});
      --qw-read-scrim: ${readScrim(safeArea, "17 19 24")};
      --qw-composer: rgba(18, 14, 12, 0.78);
    }
    html {
      --color-bg-sidebar-normal: transparent !important;
      --color-bg-sidebar-material: var(--qw-sidebar) !important;
      --agents-sidebar-material-bg: var(--qw-sidebar) !important;
      --agents-layout-bg: transparent !important;
      --color-bg-base: transparent !important;
      --color-bg-layout: transparent !important;
      --agents-content-area-bg: transparent !important;
    }
    html, body, #root {
      background-color: transparent !important;
    }
    html[data-os="win32"] .agents-layout-body,
    html[data-os="win32"] [data-agents-page] [data-resizable-sidebar].agents-sidebar,
    html[data-os="win32"] [data-agents-page] [data-resizable-sidebar].agents-sidebar > [data-sidebar-content],
    #root,
    .agents-layout-root,
    .agents-layout-body,
    .agents-content-area,
    .agents-chat-view-root,
    .agents-parchment-paper-surface,
    .agents-sidebar {
      background-color: transparent !important;
      background-image: none !important;
      box-shadow: none !important;
      contain: none !important;
      position: relative;
      z-index: 1;
    }
    #${SKIN_ID} {
      position: fixed;
      inset: 0;
      z-index: 0;
      pointer-events: none !important;
      background-repeat: no-repeat;
    }
    #${SKIN_ID}::before {
      content: "";
      position: absolute;
      inset: 0;
      background: var(--qw-read-scrim);
      pointer-events: none;
    }
    [class*="color-bg-sidebar-normal"] {
      background-color: transparent !important;
      background-image: none !important;
      border-color: transparent !important;
      box-shadow: none !important;
      backdrop-filter: none !important;
    }
    html[data-os="win32"] [data-agents-page] [class*="group/sidebar"],
    [class*="group/sidebar"] {
      background-color: var(--qw-sidebar) !important;
      background-image: none !important;
      border-color: transparent !important;
      box-shadow: none !important;
      backdrop-filter: none !important;
      contain: none !important;
      color: var(--qw-text) !important;
    }
    [class*="group/sidebar"]::before,
    [class*="group/sidebar"]::after,
    .agents-sidebar::before,
    .agents-sidebar::after {
      background: transparent !important;
      box-shadow: none !important;
    }
    [data-voice-input-target="chat-input"],
    .chat-input-editor-text {
      position: relative;
      z-index: 2;
      pointer-events: auto !important;
      color: var(--qw-text) !important;
    }
    html[data-qw-route="task"] [class*="group/sidebar"] {
      background-color: var(--qw-task-sidebar) !important;
    }
`;
}

const FALLBACK_LAYER_BG = `
        radial-gradient(120% 80% at 0% 0%, rgba(56, 189, 248, 0.55), transparent 55%),
        radial-gradient(90% 120% at 100% 100%, rgba(167, 139, 250, 0.55), transparent 50%),
        linear-gradient(135deg, #0f172a 0%, #1e3a5f 45%, #4c1d95 100%)
`;

function artBackground(theme) {
  if (!theme?.backgroundDataUrl) {
    return {
      image: FALLBACK_LAYER_BG.trim(),
      position: "center",
      size: "cover",
    };
  }
  const position = theme.backgroundPosition || "50% 50%";
  const size = theme.backgroundSize || "cover";
  const url = JSON.stringify(theme.backgroundDataUrl);
  return {
    image: `linear-gradient(var(--qw-home-veil), var(--qw-home-veil)), url(${url})`,
    position: `0 0, ${position}`,
    size: `100% 100%, ${size}`,
  };
}

export function buildInjectExpression(theme = {}) {
  const extraCss = theme.extraCss || "";
  const appearance = theme.appearance === "light" || theme.appearance === "dark"
    ? theme.appearance
    : "auto";
  const art = artBackground(theme);
  const css = `${chromeCss(theme)}
    html, body, #${SKIN_ID} {
      background-image: ${art.image} !important;
      background-position: ${art.position} !important;
      background-size: ${art.size} !important;
      background-repeat: no-repeat !important;
      background-attachment: fixed !important;
    }
    ${extraCss}
  `;
  return `(() => {
  const SKIN_ID = ${JSON.stringify(SKIN_ID)};
  const STYLE_ID = ${JSON.stringify(STYLE_ID)};
  const css = ${JSON.stringify(css)};
  const appearance = ${JSON.stringify(appearance)};
  const artImage = ${JSON.stringify(art.image)};
  const artPosition = ${JSON.stringify(art.position)};
  const artSize = ${JSON.stringify(art.size)};

  const detectHostAppearance = () => {
    const root = document.documentElement;
    const attr = root.getAttribute("data-theme");
    if (attr === "dark" || attr === "light") return attr;
    if (root.classList.contains("dark")) return "dark";
    if (root.classList.contains("light")) return "light";
    try { return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; } catch {}
    return "dark";
  };
  const pinAppearance = (wanted) => {
    if (wanted !== "light" && wanted !== "dark") return;
    const root = document.documentElement;
    root.setAttribute("data-theme", wanted);
    root.style.colorScheme = wanted;
    root.classList.toggle("dark", wanted === "dark");
    root.classList.toggle("light", wanted === "light");
  };
  if (appearance === "light" || appearance === "dark") pinAppearance(appearance);
  const shell = appearance === "light" || appearance === "dark" ? appearance : detectHostAppearance();
  document.documentElement.setAttribute("data-dream-shell", shell);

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
  for (const el of [document.documentElement, document.body, layer]) {
    el.style.setProperty("background-image", artImage, "important");
    el.style.setProperty("background-position", artPosition, "important");
    el.style.setProperty("background-size", artSize, "important");
    el.style.setProperty("background-repeat", "no-repeat", "important");
    el.style.setProperty("background-attachment", "fixed", "important");
  }
  const sidebarFill = getComputedStyle(document.documentElement).getPropertyValue("--qw-sidebar").trim();
  const composerBg = getComputedStyle(document.documentElement).getPropertyValue("--qw-composer").trim();

  const roots = [document.getElementById("root"), document.body].filter(Boolean);
  const seen = new Set();
  for (const root of roots) {
    for (const el of [root, ...root.querySelectorAll("*")]) {
      if (seen.has(el) || el.id === SKIN_ID) continue;
      if (el === document.documentElement || el === document.body) continue;
      if (el.namespaceURI === "http://www.w3.org/2000/svg" || el.closest("svg")) continue;
      seen.add(el);
      const box = el.getBoundingClientRect();
      const covering = box.width >= innerWidth * 0.5 && box.height >= innerHeight * 0.4;
      const leftRail = box.left <= 12 && box.width >= 160 && box.width <= innerWidth * 0.45 && box.height >= innerHeight * 0.45;
      const topBar = box.top <= 4 && box.height >= 28 && box.height <= 56 && box.width >= innerWidth * 0.7;
      let lightFill = false;
      if (!covering && !leftRail && !topBar) {
        if (box.width < 160 || box.height < 28) continue;
        const bg = getComputedStyle(el).backgroundColor;
        const m = bg.match(/rgba?\\(\\s*(\\d+)[,\\s]+(\\d+)[,\\s]+(\\d+)/);
        lightFill = Boolean(m && +m[1] > 220 && +m[2] > 220 && +m[3] > 220);
        if (!lightFill) continue;
      }
      el.style.setProperty("border-color", "transparent", "important");
      el.style.setProperty("box-shadow", "none", "important");
      if (leftRail) {
        const isInnerRail = String(el.className).includes("group/sidebar");
        el.style.setProperty("background-color", isInnerRail ? sidebarFill : "transparent", "important");
        el.style.setProperty("background-image", "none", "important");
        el.style.setProperty("contain", "none", "important");
        el.setAttribute("data-qw-punched", "1");
        continue;
      }
      if (lightFill) {
        el.style.setProperty("background-color", "var(--qw-card)", "important");
        el.style.setProperty("background-image", "none", "important");
        el.style.setProperty("backdrop-filter", "blur(14px) saturate(120%)", "important");
        el.setAttribute("data-qw-punched", "1");
        continue;
      }
      el.style.setProperty("background-color", "transparent", "important");
      el.style.setProperty("background-image", "none", "important");
      el.setAttribute("data-qw-punched", "1");
    }
  }

  const inputWrap = document.querySelector('[data-voice-input-target="chat-input"]');
  const textbox = document.querySelector('.chat-input-editor-text, [data-voice-input-target="chat-input"]');
  let composer = inputWrap || textbox;
  for (let i = 0; i < 8 && composer; i++) {
    const box = composer.getBoundingClientRect();
    if (box.width >= innerWidth * 0.28 && box.height >= 44 && box.height <= 240) {
      composer.style.setProperty("background-color", composerBg, "important");
      composer.style.setProperty("backdrop-filter", "blur(16px) saturate(108%)", "important");
      composer.style.setProperty("border", "1px solid rgba(255,255,255,0.12)", "important");
      break;
    }
    composer = composer.parentElement;
  }
  const hasThread = Boolean(document.querySelector('[class*="assistant-message"], [class*="user-message"], [data-message-author], article'));
  document.documentElement.dataset.qwRoute = hasThread ? "task" : "home";
  document.documentElement.dataset.qwenworkDreamSkin = "active";
  return {
    ok: Boolean(layer && style),
    skinId: layer.id,
    skinPointerEvents: getComputedStyle(layer).pointerEvents,
    bodyBg: getComputedStyle(document.body).backgroundColor,
    textboxExists: Boolean(textbox),
    inputWrapExists: Boolean(inputWrap),
    route: document.documentElement.dataset.qwRoute,
    appearance: shell,
    backgroundImage: getComputedStyle(layer).backgroundImage.slice(0, 80),
  };
})()`;
}

export const INJECT_EXPRESSION = buildInjectExpression();

export const REMOVE_EXPRESSION = `(() => {
  const SKIN_ID = ${JSON.stringify(SKIN_ID)};
  const STYLE_ID = ${JSON.stringify(STYLE_ID)};
  document.getElementById(STYLE_ID)?.remove();
  document.getElementById(SKIN_ID)?.remove();
  for (const el of document.querySelectorAll("[data-qw-punched]")) {
    el.style.removeProperty("background-color");
    el.style.removeProperty("background-image");
    el.style.removeProperty("border-color");
    el.style.removeProperty("box-shadow");
    el.style.removeProperty("contain");
    el.style.removeProperty("backdrop-filter");
    el.removeAttribute("data-qw-punched");
  }
  for (const el of [document.documentElement, document.body]) {
    el.style.removeProperty("background-image");
    el.style.removeProperty("background-position");
    el.style.removeProperty("background-size");
    el.style.removeProperty("background-repeat");
    el.style.removeProperty("background-attachment");
  }
  delete document.documentElement.dataset.qwRoute;
  delete document.documentElement.dataset.qwenworkDreamSkin;
  document.documentElement.removeAttribute("data-dream-shell");
  return { ok: true, removed: true };
})()`;

