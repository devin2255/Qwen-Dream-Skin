import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadTheme } from "../lib/theme.mjs";
import { buildInjectExpression } from "../lib/skin.mjs";

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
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
    extraCss: "#qianwen-main-area { color: white; }",
    label: "测试暮色",
  });
}

describe("buildInjectExpression", () => {
  it("keeps the skin layer from intercepting clicks and uses the image", () => {
    const expr = sampleInject();
    assert.match(expr, /pointer-events: none/);
    assert.match(expr, /data:image\/png;base64,abc/);
    assert.match(expr, /#ice-container > div/);
    assert.match(expr, /setProperty\("background-color"/);
    assert.match(expr, /#qianwen-main-area \{ color: white; \}/);
  });

  it("does not paint a frosted white card over the wallpaper", () => {
    const expr = sampleInject();
    assert.doesNotMatch(expr, /rgba\(255,\s*255,\s*255,\s*0\.5(?:0|5)?\)/);
    assert.match(expr, /#ice-container main > div \{/);
    assert.match(expr, /#ice-container main > div[\s\S]{0,80}background: transparent !important/);
  });

  it("uses light text with a shadow so copy stays readable on dark art", () => {
    const expr = sampleInject();
    assert.match(expr, /#qianwen-main-area[\s\S]{0,400}text-shadow:/);
    assert.match(expr, /rgba\(255,\s*255,\s*255,\s*0\.9/);
  });

  it("gives the composer a dark glass panel instead of a solid white pill", () => {
    const expr = sampleInject();
    assert.match(expr, /#chat-input-wrapper[\s\S]{0,500}backdrop-filter:/);
    assert.match(expr, /backdrop-filter:\s*blur\(/);
  });

  it("punches covering layout shells to transparent, never half-white", () => {
    const expr = sampleInject();
    assert.match(expr, /setProperty\("background-color", "transparent"/);
    assert.doesNotMatch(expr, /setProperty\("background-color", "rgba\(255/);
  });
});
