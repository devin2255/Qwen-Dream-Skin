import { applyThemeDir, parseArgs, runOnce, runWatch } from "../lib/injector.mjs";

try {
  const options = parseArgs(process.argv.slice(2));
  const theme = await applyThemeDir(options.themeDir, { appearance: options.appearance });
  console.error(`[qwenwork-skin] theme ${theme.id} (${theme.name}) from ${options.themeDir}`);
  if (options.mode === "once") await runOnce(options.port);
  else await runWatch(options);
} catch (error) {
  console.error(`[qwenwork-skin] ${error.stack || error.message}`);
  process.exitCode = 1;
}
