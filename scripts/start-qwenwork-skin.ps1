# QwenWork Dream Skin launcher. Forwards to scripts/start.mjs.
# Usage: .\scripts\start-qwenwork-skin.ps1 [--exe PATH] [--port 9335] [--dry-run] [--no-restart]
$ErrorActionPreference = "Stop"
$startJs = Join-Path $PSScriptRoot "start.mjs"
$bundled = Join-Path $PSScriptRoot "..\runtime\node\node.exe"
$node = if (Test-Path -LiteralPath $bundled) { $bundled } else { "node" }
& $node $startJs @args
exit $LASTEXITCODE
