import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const uri = process.argv[2] || "";
const action = path.join(ROOT, "scripts", "theme-action.mjs");
const result = spawnSync(process.execPath, [action, "--apply-link", uri], {
  cwd: ROOT,
  encoding: "utf8",
});
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
if (result.status) process.exit(result.status);
const imported = JSON.parse(result.stdout || "{}");
if (imported.dir) {
  spawnSync(process.execPath, [path.join(ROOT, "scripts", "start.mjs"), "--no-tray", "--theme-dir", imported.dir], {
    cwd: ROOT,
    stdio: "inherit",
  });
}
