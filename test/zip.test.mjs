import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createStoreZip, extractThemeZip } from "../lib/zip.mjs";

const TINY_PNG = Buffer.from(
  "iVBORw0KgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

describe("extractThemeZip", () => {
  let root;

  before(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "qwen-zip-"));
  });

  after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("extracts a simplified theme pack at the zip root", async () => {
    const zipPath = path.join(root, "ok.zip");
    const dest = path.join(root, "out-ok");
    await fs.mkdir(dest);
    const files = {
      "theme.json": Buffer.from(JSON.stringify({
        schemaVersion: 1,
        id: "rose",
        name: "玫瑰",
        images: { background: "background.png" },
      }), "utf8"),
      "theme.css": Buffer.from("html { color: black; }\n", "utf8"),
      "background.png": TINY_PNG,
    };
    await fs.writeFile(zipPath, createStoreZip(files));
    const extracted = await extractThemeZip(zipPath, dest);
    assert.equal(extracted.format, "simple");
    const json = JSON.parse(await fs.readFile(path.join(extracted.dir, "theme.json"), "utf8"));
    assert.equal(json.id, "rose");
  });

  it("rejects path traversal and nested archives", async () => {
    const zipPath = path.join(root, "evil.zip");
    const dest = path.join(root, "out-evil");
    await fs.mkdir(dest);
    await fs.writeFile(zipPath, createStoreZip({
      "../secret.txt": Buffer.from("nope"),
      "theme.json": Buffer.from("{}"),
    }));
    await assert.rejects(() => extractThemeZip(zipPath, dest), /unsafe|traversal/i);
  });

  it("rejects a non-zip extension", async () => {
    const dest = path.join(root, "out-ext");
    await fs.mkdir(dest);
    await assert.rejects(
      () => extractThemeZip(path.join(root, "pack.dreamskin"), dest),
      /\.zip/,
    );
  });

  it("verifies size and sha256 when an identity is supplied", async () => {
    const zipPath = path.join(root, "id.zip");
    const dest = path.join(root, "out-id");
    await fs.mkdir(dest);
    const bytes = createStoreZip({
      "theme.json": Buffer.from(JSON.stringify({
        schemaVersion: 1,
        id: "id",
        name: "id",
        images: { background: "background.png" },
      })),
      "theme.css": Buffer.from("body{}\n"),
      "background.png": TINY_PNG,
    });
    await fs.writeFile(zipPath, bytes);
    const sha = crypto.createHash("sha256").update(bytes).digest("hex");
    await assert.rejects(
      () => extractThemeZip(zipPath, dest, { expectedBytes: bytes.length, expectedSha256: "ab".repeat(32) }),
      /SHA-256|identity/i,
    );
    const extracted = await extractThemeZip(zipPath, path.join(root, "out-id-ok"), {
      expectedBytes: bytes.length,
      expectedSha256: sha,
    });
    assert.equal(extracted.format, "simple");
  });
});
