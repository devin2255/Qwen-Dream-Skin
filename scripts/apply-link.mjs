import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { applyCommunityTheme, formatCommunityConfirm } from "../lib/community.mjs";
import { importZipToLibrary } from "../lib/library.mjs";
import { registerDreamSkinProtocol } from "../lib/protocol.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const uri = process.argv[2] || "";
const assumeYes = process.argv.includes("--yes");

function confirmWithDialog(metadata) {
  if (assumeYes) return true;
  const payloadPath = path.join(os.tmpdir(), `qwenwork-confirm-${process.pid}.json`);
  fs.writeFileSync(payloadPath, JSON.stringify({
    title: "千问办公 Dream Skin",
    message: formatCommunityConfirm(metadata),
  }), "utf8");
  try {
    const result = spawnSync("powershell.exe", [
      "-NoProfile",
      "-STA",
      "-ExecutionPolicy",
      "RemoteSigned",
      "-File",
      path.join(ROOT, "scripts", "confirm-apply.ps1"),
      payloadPath,
    ], {
      windowsHide: false,
    });
    return result.status === 0;
  } finally {
    fs.rmSync(payloadPath, { force: true });
  }
}

registerDreamSkinProtocol({
  nodeExe: process.execPath,
  applyScript: path.join(ROOT, "scripts", "apply-link.mjs"),
});

const imported = await applyCommunityTheme(uri, {
  confirm: confirmWithDialog,
  importPack: async (pack) => {
    const tmp = path.join(os.tmpdir(), `${pack.id}.zip`);
    fs.writeFileSync(tmp, pack.buffer);
    try {
      return await importZipToLibrary(tmp, {
        expectedBytes: pack.packageBytes,
        expectedSha256: pack.packageSha256,
      });
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  },
});

if (imported?.status === "cancelled") {
  console.log(JSON.stringify(imported, null, 2));
  process.exit(0);
}
if (!imported?.dir) {
  console.error("[qwenwork-skin] community apply did not produce a theme directory");
  process.exit(1);
}
console.log(JSON.stringify(imported, null, 2));
spawnSync(process.execPath, [path.join(ROOT, "scripts", "start.mjs"), "--no-tray", "--theme-dir", imported.dir], {
  cwd: ROOT,
  stdio: "inherit",
});
