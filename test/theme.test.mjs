import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadTheme } from "../lib/theme.mjs";
import { buildInjectExpression, REMOVE_EXPRESSION } from "../lib/skin.mjs";

const TINY_PNG = Buffer.from(
  "iVBORw0KgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function writeTheme(dir, json, files = { "background.png": TINY_PNG }) {
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "theme.json"), JSON.stringify(json, null, 2));
  for (const [name, contents] of Object.entries(files)) {
    await fs.writeFile(path.join(dir, name), contents);
  }
}

describe("loadTheme", () => {
  let root;

  before(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "qwen-theme-"));
  });

  after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("loads a local background image as a data URL", async () => {
    const dir = path.join(root, "ok");
    await writeTheme(dir, {
      schemaVersion: 1,
      id: "test-dusk",
      name: "测试暮色",
      images: { background: "background.png" },
    });
    const theme = await loadTheme(dir);
    assert.equal(theme.id, "test-dusk");
    assert.equal(theme.name, "测试暮色");
    assert.match(theme.backgroundDataUrl, /^data:image\/png;base64,/);
    assert.equal(theme.backgroundSize, "cover");
  });

  it("rejects a background path that escapes the theme directory", async () => {
    const dir = path.join(root, "escape");
    await writeTheme(dir, {
      schemaVersion: 1,
      id: "bad",
      name: "bad",
      images: { background: "../secret.png" },
    }, {});
    await assert.rejects(() => loadTheme(dir), /inside the theme directory/);
  });

  it("rejects a missing background file", async () => {
    const dir = path.join(root, "missing");
    await writeTheme(dir, {
      schemaVersion: 1,
      id: "bad",
      name: "bad",
      images: { background: "nope.png" },
    }, {});
    await assert.rejects(() => loadTheme(dir), /background/);
  });

  it("rejects an oversized background", async () => {
    const dir = path.join(root, "huge");
    await writeTheme(dir, {
      schemaVersion: 1,
      id: "huge",
      name: "huge",
      images: { background: "background.png" },
    });
    await assert.rejects(() => loadTheme(dir, { maxBytes: 10 }), /no larger/);
  });

  it("loads the shipped dusk-bloom theme", async () => {
    const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../assets/themes/dusk-bloom");
    const theme = await loadTheme(dir);
    assert.equal(theme.id, "dusk-bloom");
    assert.match(theme.backgroundDataUrl, /^data:image\/svg\+xml;base64,/);
  });

  it("loads the arina-hashimoto comparison theme as light", async () => {
    const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../assets/themes/arina-hashimoto");
    const theme = await loadTheme(dir);
    assert.equal(theme.id, "arina-hashimoto");
    assert.equal(theme.appearance, "light");
    assert.match(theme.backgroundDataUrl, /^data:image\/jpeg;base64,/);
    assert.match(theme.extraCss, /group\/sidebar/);
  });

  it("rejects theme.css that pulls in remote CSS", async () => {
    const dir = path.join(root, "css");
    await writeTheme(dir, {
      schemaVersion: 1,
      id: "css",
      name: "css",
      images: { background: "background.png" },
    }, {
      "background.png": TINY_PNG,
      "theme.css": "@import url(https://evil.example/x.css);\nbody { color: red; }",
    });
    await assert.rejects(() => loadTheme(dir), /theme.css/);
  });
});

function sampleInject() {
  return buildInjectExpression({
    id: "test-dusk",
    name: "测试暮色",
    backgroundDataUrl: "data:image/png;base64,abc",
    backgroundPosition: "50% 50%",
    backgroundSize: "cover",
    overlay: 0.4,
    extraCss: "[data-voice-input-target=\"chat-input\"] { color: white; }",
    label: "测试暮色",
  });
}

describe("buildInjectExpression", () => {
  it("keeps the skin layer from intercepting clicks and uses the image", () => {
    const expr = sampleInject();
    assert.match(expr, /pointer-events: none/);
    assert.match(expr, /data:image\/png;base64,abc/);
    assert.match(expr, /#root/);
    assert.match(expr, /setProperty\("background-color"/);
    assert.match(expr, /data-voice-input-target=\\"chat-input\\"\] \{ color: white; \}/);
  });

  it("does not paint a frosted white card over the wallpaper", () => {
    const expr = sampleInject();
    assert.doesNotMatch(expr, /rgba\(255,\s*255,\s*255,\s*0\.5(?:0|5)?\)/);
  });

  it("keeps the chat composer clickable", () => {
    const expr = sampleInject();
    assert.match(expr, /chat-input/);
    assert.match(expr, /pointer-events: auto/);
    assert.match(expr, /backdrop-filter/);
  });

  it("punches covering layout shells to transparent, never half-white", () => {
    const expr = sampleInject();
    assert.match(expr, /setProperty\("background-color", "transparent"/);
    assert.doesNotMatch(expr, /setProperty\("background-color", "rgba\(255/);
  });

  it("punches the left sidebar rail instead of requiring a half-width shell", () => {
    const expr = sampleInject();
    assert.match(expr, /leftRail/);
    assert.match(expr, /innerWidth \* 0\.45/);
  });

  it("remaps Windows sidebar tokens so the wallpaper shows through chrome", () => {
    const expr = sampleInject();
    assert.match(expr, /--color-bg-sidebar-normal:\s*transparent/);
    assert.match(expr, /--color-bg-sidebar-material:\s*var\(--qw-sidebar\)/);
    assert.match(expr, /--agents-sidebar-material-bg:\s*var\(--qw-sidebar\)/);
    assert.match(expr, /rgb\(25 28 34 \/ 0\.82\)/);
    assert.match(expr, /background-attachment:\s*fixed/);
  });

  it("marks the empty home route and can remove the skin", () => {
    const expr = sampleInject();
    assert.match(expr, /data-qw-route/);
    assert.match(REMOVE_EXPRESSION, /removed: true/);
    assert.match(REMOVE_EXPRESSION, /data-qw-punched/);
  });

  it("does not paint the theme or image name over the top-left chrome", () => {
    const expr = buildInjectExpression({
      id: "from-image",
      name: "background",
      backgroundDataUrl: "data:image/jpeg;base64,abc",
      backgroundPosition: "50% 50%",
      backgroundSize: "cover",
      label: "background",
    });
    assert.doesNotMatch(expr, /content:\s*attr\(data-label\)/);
    assert.doesNotMatch(expr, /dataset\.label/);
    assert.doesNotMatch(expr, /\[data-label\]::after/);
  });

  it("uses a light translucent rail for the arina comparison theme", () => {
    const expr = buildInjectExpression({
      id: "arina-hashimoto",
      name: "桥本有菜",
      backgroundDataUrl: "data:image/jpeg;base64,abc",
      backgroundPosition: "100% 45%",
      backgroundSize: "cover",
      overlay: 0.04,
      appearance: "light",
      extraCss: "",
      label: "桥本有菜",
    });
    assert.match(expr, /rgb\(250 251 251 \/ 0\.82\)/);
    assert.match(expr, /data-dream-shell=\\"light\\"/);
    assert.match(expr, /100% 45%/);
  });
});
