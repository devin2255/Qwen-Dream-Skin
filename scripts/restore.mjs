import {
  clearStateFile,
  planRestore,
  readStateFile,
} from "../lib/restore.mjs";
import { resolveExecutable } from "../lib/launch.mjs";
import {
  exists,
  isCdpOpen,
  listMainProcesses,
  stopPids,
} from "../lib/win.mjs";

function parseRestoreArgs(argv) {
  const options = { dryRun: false };
  for (const arg of argv) {
    if (arg === "--dry-run") options.dryRun = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

try {
  const options = parseRestoreArgs(process.argv.slice(2));
  const recorded = readStateFile();
  let exe = recorded?.exe || process.env.QWENWORK_EXE;
  try {
    exe = resolveExecutable(exe, { exists, env: process.env });
  } catch {
    exe = recorded?.exe || "";
  }
  const processes = exe ? await listMainProcesses(exe) : [];
  const port = recorded?.port || Number(process.env.QWEN_CDP_PORT || 9335);
  const portOpen = await isCdpOpen(port);
  const plan = planRestore({ state: recorded, processes, portOpen });
  console.error(`[qwenwork-skin] ${plan.action}${recorded?.themeId ? ` ${recorded.themeId}` : ""}`);
  if (options.dryRun) {
    console.log(JSON.stringify({ ...plan, state: recorded }, null, 2));
  } else if (plan.action === "restore") {
    await stopPids(plan.stopPids);
    if (plan.clearState) clearStateFile();
    console.error("[qwenwork-skin] restored. Reopen QwenWork from the official shortcut.");
  }
} catch (error) {
  console.error(`[qwenwork-skin] ${error.stack || error.message}`);
  process.exitCode = 1;
}
