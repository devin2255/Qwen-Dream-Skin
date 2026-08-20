import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createStoreZip } from "../lib/zip.mjs";
import {
  createThemeFromImage,
  importZipToLibrary,
  libraryPaths,
  listLibraryThemes,
  saveThemeCopy,
} from "../lib/library.mjs";

const TINY_PNG = Buffer.from(
  "iVBORw0KgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

describe("theme library", () => {
  let root;
  let env;

  before(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "qwen-lib-"));
    env = { LOCALAPPDATA: root };
  });

  after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("puts saved themes under %LOCALAPPDATA%/QwenWorkDreamSkin/themes", () => {
    const paths = libraryPaths(env);
    assert.equal(paths.saved, path.join(root, "QwenWorkDreamSkin", "themes"));
    assert.equal(paths.images, path.join(root, "QwenWorkDreamSkin", "images"));
  });

  it("imports a zip into the library without applying it", async () => {
    const zipPath = path.join(root, "pack.zip");
    await fs.writeFile(zipPath, createStoreZip({
      "theme.json": Buffer.from(JSON.stringify({
        schemaVersion: 1,
        id: "imported-rose",
        name: "导入玫瑰",
        image: "background.png",
      })),
      "theme.css": Buffer.from("html { color: #111; }\n"),
      "background.png": TINY_PNG,
    }));
    const imported = await importZipToLibrary(zipPath, { env });
    assert.equal(imported.status, "imported");
    assert.equal(imported.id, "imported-rose");
    const listed = await listLibraryThemes({ env, shippedRoot: path.join(root, "none") });
    assert.equal(listed.some((item) => item.id === "imported-rose"), true);
  });

  it("saves a copy of the current theme into the library", async () => {
    const source = path.join(root, "current");
    await fs.mkdir(source);
    await fs.writeFile(path.join(source, "theme.json"), JSON.stringify({
      schemaVersion: 1,
      id: "dusk-bloom",
      name: "暮色",
      images: { background: "background.png" },
    }));
    await fs.writeFile(path.join(source, "background.png"), TINY_PNG);
    const saved = await saveThemeCopy(source, "我的暮色", { env });
    assert.equal(saved.name, "我的暮色");
    const json = JSON.parse(await fs.readFile(path.join(saved.dir, "theme.json"), "utf8"));
    assert.equal(json.name, "我的暮色");
  });

  it("turns a local image into a saved theme", async () => {
    const image = path.join(root, "wall.png");
    await fs.writeFile(image, TINY_PNG);
    const theme = await createThemeFromImage(image, "墙纸", { env });
    assert.equal(theme.name, "墙纸");
    const json = JSON.parse(await fs.readFile(path.join(theme.dir, "theme.json"), "utf8"));
    assert.equal(json.schemaVersion, 1);
    assert.ok(json.art);
  });
});
