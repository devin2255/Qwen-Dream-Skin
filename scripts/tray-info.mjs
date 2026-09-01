import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { formatTrayStatus, readStateFile, TRAY_LABELS, TRAY_MENU } from "../lib/restore.mjs";
import { DEFAULT_THEMES_ROOT } from "../lib/theme.mjs";
import { libraryPaths, listLibraryThemes } from "../lib/library.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function parseInfoArgs(argv) {
  const options = { out: "" };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--out") options.out = argv[++i];
    else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  return options;
}

const options = parseInfoArgs(process.argv.slice(2));
const state = readStateFile();
const themes = await listLibraryThemes({ shippedRoot: DEFAULT_THEMES_ROOT });
const current = themes.find((item) => item.id === state?.themeId || item.dir === state?.themeDir);
const payload = {
  menu: TRAY_MENU,
  labels: TRAY_LABELS,
  status: formatTrayStatus(state, current?.name),
  themeId: state?.themeId || "",
  paused: Boolean(state?.paused),
  appearance: state?.appearance || "auto",
  themeDir: state?.themeDir || current?.dir || "",
  port: state?.port || 9335,
  startJs: path.join(ROOT, "scripts", "start.mjs"),
  restoreJs: path.join(ROOT, "scripts", "restore.mjs"),
  actionJs: path.join(ROOT, "scripts", "theme-action.mjs"),
  themesDir: libraryPaths().saved,
  galleryUrl: "https://dreamskin.cc/gallery",
  themes: themes.map((item) => ({
    id: item.id,
    name: item.name,
    dir: item.dir,
    active: Boolean(current && current.id === item.id),
  })),
};

const json = `${JSON.stringify(payload, null, 2)}\n`;
if (options.out) {
  fs.mkdirSync(path.dirname(options.out), { recursive: true });
  fs.writeFileSync(options.out, json, "utf8");
} else {
  process.stdout.write(json);
}
