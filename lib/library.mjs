import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { extractThemeZip } from "./zip.mjs";
import { loadTheme, sanitizeThemeCss } from "./theme.mjs";
import { analyzeRgba, layoutFromArt } from "./art.mjs";

export function libraryPaths(env = process.env) {
  const base = env.LOCALAPPDATA || env.HOME || process.cwd();
  const root = path.join(base, "QwenWorkDreamSkin");
  return {
    root,
    saved: path.join(root, "themes"),
    images: path.join(root, "images"),
  };
}

function slugify(name) {
  const slug = String(name || "theme")
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || `theme-${Date.now().toString(36)}`;
}

async function uniqueDir(root, id) {
  let candidate = id;
  let n = 2;
  while (true) {
    const dir = path.join(root, candidate);
    try {
      await fs.access(dir);
      candidate = `${id}-${n}`;
      n += 1;
    } catch {
      return { id: candidate, dir };
    }
  }
}

async function writeThemeJson(dir, json) {
  await fs.writeFile(path.join(dir, "theme.json"), `${JSON.stringify(json, null, 2)}\n`, "utf8");
}

export async function listLibraryThemes({ env = process.env, shippedRoot } = {}) {
  const { saved } = libraryPaths(env);
  const { listThemes } = await import("./theme.mjs");
  const shipped = shippedRoot ? await listThemes(shippedRoot) : [];
  const local = await listThemes(saved);
  const seen = new Set();
  const themes = [];
  for (const item of [...local, ...shipped]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    themes.push({ ...item, source: local.some((row) => row.dir === item.dir) ? "library" : "shipped" });
  }
  return themes.sort((a, b) => a.name.localeCompare(b.name, "zh"));
}

export async function importZipToLibrary(archivePath, options = {}) {
  const { saved } = libraryPaths(options.env);
  await fs.mkdir(saved, { recursive: true });
  const work = await fs.mkdtemp(path.join(os.tmpdir(), "qw-theme-"));
  try {
    const extracted = await extractThemeZip(archivePath, work, {
      expectedBytes: options.expectedBytes,
      expectedSha256: options.expectedSha256,
    });
    const theme = await loadTheme(extracted.dir);
    if (!String(theme.extraCss || "").trim()) {
      throw new Error("Theme ZIP must include a local theme.css");
    }
    sanitizeThemeCss(theme.extraCss);
    const existing = path.join(saved, theme.id);
    try {
      await fs.access(path.join(existing, "theme.json"));
      return { status: "duplicate", id: theme.id, name: theme.name, dir: existing };
    } catch {
      // new
    }
    const { id, dir } = await uniqueDir(saved, theme.id);
    await fs.cp(extracted.dir, dir, { recursive: true });
    return { status: "imported", id, name: theme.name, dir, format: extracted.format };
  } finally {
    await fs.rm(work, { recursive: true, force: true });
  }
}

export async function saveThemeCopy(sourceDir, name, options = {}) {
  const theme = await loadTheme(sourceDir);
  const { saved } = libraryPaths(options.env);
  await fs.mkdir(saved, { recursive: true });
  const { id, dir } = await uniqueDir(saved, slugify(name || theme.name));
  await fs.cp(sourceDir, dir, { recursive: true });
  const raw = JSON.parse(await fs.readFile(path.join(dir, "theme.json"), "utf8"));
  raw.id = id;
  raw.name = String(name || theme.name).trim().slice(0, 80);
  await writeThemeJson(dir, raw);
  return { status: "saved", id, name: raw.name, dir };
}

export async function createThemeFromImage(imagePath, name, options = {}) {
  const ext = path.extname(imagePath).toLowerCase();
  if (![".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(ext)) {
    throw new Error("Unsupported theme image format");
  }
  const { saved, images } = libraryPaths(options.env);
  await fs.mkdir(saved, { recursive: true });
  await fs.mkdir(images, { recursive: true });
  const displayName = String(name || path.basename(imagePath, ext)).trim().slice(0, 80) || "未命名主题";
  const { id, dir } = await uniqueDir(saved, slugify(displayName));
  await fs.mkdir(dir, { recursive: true });
  const fileName = `background${ext}`;
  await fs.copyFile(imagePath, path.join(dir, fileName));
  await fs.copyFile(imagePath, path.join(images, `${id}${ext}`));
  let art = layoutFromArt({ safeArea: "left", focusX: 0.72, focusY: 0.45, shell: "light" });
  const sampler = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../scripts/sample-image.ps1");
  const sampled = spawnSync("powershell.exe", ["-NoProfile", "-File", sampler, "-Path", imagePath], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (sampled.status === 0 && sampled.stdout.trim()) {
    try {
      const raw = JSON.parse(sampled.stdout.trim());
      const profile = analyzeRgba({
        width: raw.width,
        height: raw.height,
        data: Buffer.from(raw.data, "base64"),
      });
      art = layoutFromArt(profile);
      await writeThemeJson(dir, {
        schemaVersion: 1,
        id,
        name: displayName,
        images: { background: fileName },
        appearance: "auto",
        art: {
          focusX: Number(profile.focusX.toFixed(4)),
          focusY: Number(profile.focusY.toFixed(4)),
          safeArea: profile.safeArea,
          taskMode: profile.taskMode,
        },
        effects: {
          backgroundOverlay: art.overlay,
          tone: art.tone,
        },
      });
      await fs.writeFile(path.join(dir, "theme.css"), "/* generated local theme */\n", "utf8");
      return { status: "created", id, name: displayName, dir };
    } catch {
      // fall through to defaults
    }
  }
  await writeThemeJson(dir, {
    schemaVersion: 1,
    id,
    name: displayName,
    images: { background: fileName },
    appearance: "auto",
    art: {
      focusX: 0.72,
      focusY: 0.45,
      safeArea: "left",
      taskMode: "ambient",
    },
    effects: {
      backgroundOverlay: art.overlay,
      tone: art.tone,
    },
  });
  await fs.writeFile(path.join(dir, "theme.css"), "/* generated local theme */\n", "utf8");
  return { status: "created", id, name: displayName, dir };
}
