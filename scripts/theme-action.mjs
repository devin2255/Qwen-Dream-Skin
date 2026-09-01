import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createThemeFromImage, importZipToLibrary, libraryPaths, saveThemeCopy } from "../lib/library.mjs";
import { fetchCommunityTheme } from "../lib/community.mjs";
import { REMOVE_EXPRESSION } from "../lib/skin.mjs";
import { evaluateOnTargets } from "../lib/injector.mjs";
import { readStateFile, writeStateFile } from "../lib/restore.mjs";
import { pidAlive, stopPids } from "../lib/win.mjs";

function parseArgs(argv) {
  const options = { action: "" };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--import-zip") options.action = "import-zip", options.file = argv[++i];
    else if (arg === "--from-image") options.action = "from-image", options.file = argv[++i];
    else if (arg === "--save-current") options.action = "save-current";
    else if (arg === "--apply-link") options.action = "apply-link", options.link = argv[++i];
    else if (arg === "--appearance") options.action = "appearance", options.appearance = argv[++i];
    else if (arg === "--pause") options.action = "pause";
    else if (arg === "--open-themes") options.action = "open-themes";
    else if (arg === "--name") options.name = argv[++i];
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!options.action) throw new Error("Missing theme action");
  return options;
}

async function pauseSkin() {
  const state = readStateFile();
  if (state?.injectorPid && pidAlive(state.injectorPid)) {
    await stopPids([state.injectorPid]);
  }
  if (state?.port) {
    try {
      await evaluateOnTargets(state.port, REMOVE_EXPRESSION);
    } catch {
      // window may already be gone
    }
  }
  if (state) writeStateFile({ ...state, injectorPid: null, paused: true });
  return { ok: true, paused: true };
}

const options = parseArgs(process.argv.slice(2));
let result;
if (options.action === "import-zip") {
  result = await importZipToLibrary(path.resolve(options.file));
} else if (options.action === "from-image") {
  result = await createThemeFromImage(path.resolve(options.file), options.name);
} else if (options.action === "save-current") {
  const state = readStateFile();
  if (!state?.themeDir) throw new Error("没有当前主题可保存");
  result = await saveThemeCopy(state.themeDir, options.name || "");
} else if (options.action === "apply-link") {
  const pack = await fetchCommunityTheme(options.link);
  const tmp = path.join(os.tmpdir(), `${pack.id}.zip`);
  fs.writeFileSync(tmp, pack.buffer);
  try {
    result = await importZipToLibrary(tmp, {
      expectedBytes: pack.packageBytes,
      expectedSha256: pack.packageSha256,
    });
  } finally {
    fs.rmSync(tmp, { force: true });
  }
} else if (options.action === "appearance") {
  if (!["auto", "light", "dark"].includes(options.appearance)) {
    throw new Error(`Invalid appearance: ${options.appearance}`);
  }
  const state = readStateFile();
  if (!state) throw new Error("皮肤未启用");
  writeStateFile({ ...state, appearance: options.appearance });
  result = { ok: true, appearance: options.appearance };
} else if (options.action === "pause") {
  result = await pauseSkin();
} else if (options.action === "open-themes") {
  result = { dir: libraryPaths().saved };
}
console.log(JSON.stringify(result, null, 2));
