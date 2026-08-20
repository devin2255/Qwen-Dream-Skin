import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveArt } from "./art.mjs";

export const MAX_THEME_IMAGE_BYTES = 10 * 1024 * 1024;
const MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
};

function safeAssetName(value) {
  if (typeof value !== "string" || !value) {
    throw new Error("Theme background is required");
  }
  if (path.basename(value) !== value) {
    throw new Error("Theme images must stay inside the theme directory");
  }
  return value;
}

function safeText(value, fallback, max = 80) {
  if (typeof value !== "string" || !value.trim()) return fallback;
  return value.trim().slice(0, max);
}

function safeNumber(value, fallback, min = 0, max = 1) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function safeCssPosition(value, fallback) {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim().replace(/\s+/g, " ");
  const token = "(?:left|center|right|top|bottom|\\d+(?:\\.\\d+)?(?:%|px))";
  return new RegExp(`^${token}(?: ${token})?$`, "i").test(normalized) ? normalized : fallback;
}

function safeCssSize(value, fallback) {
  if (typeof value !== "string") return fallback;
  const normalized = value.trim().replace(/\s+/g, " ");
  const token = "(?:cover|contain|auto|\\d+(?:\\.\\d+)?(?:%|px|vw|vh))";
  return new RegExp(`^${token}(?: ${token})?$`, "i").test(normalized) ? normalized : fallback;
}

export { MIME };
export const IMAGE_EXTENSIONS = Object.keys(MIME);

export function sanitizeThemeCss(css) {
  const text = String(css || "");
  if (!text.trim()) return "";
  if (/@import|javascript:|expression\s*\(|url\s*\(\s*https?:|<script/i.test(text)) {
    throw new Error("theme.css contains disallowed rules");
  }
  return text;
}

export const DEFAULT_THEMES_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../assets/themes",
);

function isInside(root, target) {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  return Boolean(relative) && !relative.startsWith("..") && !path.isAbsolute(relative);
}

export function resolveThemeDir(themesRoot, id) {
  if (typeof id !== "string" || !id || path.basename(id) !== id || id === "." || id === "..") {
    throw new Error("Theme id must be a single directory name");
  }
  const root = path.resolve(themesRoot);
  const dir = path.resolve(root, id);
  if (!isInside(root, dir)) {
    throw new Error("Theme path escaped the themes directory");
  }
  return dir;
}

export async function listThemes(themesRoot, io = fs) {
  const root = path.resolve(themesRoot);
  let entries;
  try {
    entries = await io.readdir(root, { withFileTypes: true });
  } catch {
    return [];
  }
  const themes = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(root, entry.name);
    try {
      const raw = JSON.parse(await io.readFile(path.join(dir, "theme.json"), "utf8"));
      if (raw.schemaVersion !== 1) continue;
      themes.push({
        id: safeText(raw.id, entry.name),
        name: safeText(raw.name, entry.name),
        dir,
      });
    } catch {
      continue;
    }
  }
  return themes.sort((a, b) => a.id.localeCompare(b.id));
}

export async function loadTheme(themeDir, options = {}) {
  const maxBytes = options.maxBytes ?? MAX_THEME_IMAGE_BYTES;
  const configPath = path.join(themeDir, "theme.json");
  const raw = JSON.parse(await fs.readFile(configPath, "utf8"));
  if (raw.schemaVersion !== 1) {
    throw new Error(`${configPath} has an unsupported schema version`);
  }
  const fileName = safeAssetName(raw.images?.background || raw.image);
  const imagePath = path.join(themeDir, fileName);
  let stat;
  try {
    stat = await fs.stat(imagePath);
  } catch {
    throw new Error(`Theme background file is missing: ${fileName}`);
  }
  if (!stat.isFile() || stat.size < 1 || stat.size > maxBytes) {
    throw new Error(`Theme image must be a non-empty file no larger than ${maxBytes} bytes`);
  }
  const ext = path.extname(imagePath).toLowerCase();
  const mime = MIME[ext];
  if (!mime) throw new Error(`Unsupported theme image format: ${ext || "missing"}`);
  const bytes = await fs.readFile(imagePath);
  let extraCss = "";
  try {
    extraCss = sanitizeThemeCss(await fs.readFile(path.join(themeDir, "theme.css"), "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const name = safeText(raw.name, "QwenWork Dream Skin");
  const art = resolveArt(raw);
  return {
    id: safeText(raw.id, "custom"),
    name,
    label: name,
    backgroundDataUrl: `data:${mime};base64,${bytes.toString("base64")}`,
    backgroundPosition: safeCssPosition(raw.layout?.backgroundPosition, art.backgroundPosition),
    backgroundSize: safeCssSize(raw.layout?.backgroundSize, "cover"),
    overlay: safeNumber(raw.effects?.backgroundOverlay, art.overlay),
    tone: raw.effects?.tone === "light" || art.tone === "light" ? "light" : "dark",
    taskMode: art.taskMode,
    extraCss,
  };
}
