# QwenWork Dream Skin launcher. Forwards to scripts/start.mjs.
# Usage: .\scripts\start-qwenwork-skin.ps1 [--exe PATH] [--port 9335] [--dry-run] [--no-restart]
$ErrorActionPreference = "Stop"
$startJs = Join-Path $PSScriptRoot "start.mjs"
& node $startJs @args
exit $LASTEXITCODE
