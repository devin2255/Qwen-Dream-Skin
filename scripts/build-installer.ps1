$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$InstallerDir = Join-Path $Root "installer"
$Version = (Get-Content -LiteralPath (Join-Path $Root "VERSION") -Raw).Trim()
$NodeVersion = "22.18.0"
$NodeZipName = "node-v$NodeVersion-win-x64.zip"
$NodeUrl = "https://nodejs.org/dist/v$NodeVersion/$NodeZipName"
$ShasumsUrl = "https://nodejs.org/dist/v$NodeVersion/SHASUMS256.txt"
$RuntimeDir = Join-Path $InstallerDir "runtime\node"
$Stage = Join-Path $InstallerDir "runtime\.node-stage"
$Dist = Join-Path $InstallerDir "dist"

New-Item -ItemType Directory -Force -Path $RuntimeDir, $Stage, $Dist | Out-Null
$zipPath = Join-Path $Stage $NodeZipName
$shasumsPath = Join-Path $Stage "SHASUMS256.txt"

$needDownload = $true
if ((Test-Path -LiteralPath $zipPath) -and (Test-Path -LiteralPath $shasumsPath)) {
  $expected = (Get-Content -LiteralPath $shasumsPath | Where-Object { $_ -match [regex]::Escape($NodeZipName) } | Select-Object -First 1)
  if ($expected) {
    $expectedHash = ($expected -split "\s+")[0].ToLowerInvariant()
    $actualHash = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualHash -eq $expectedHash) { $needDownload = $false }
  }
}
if ($needDownload) {
  Write-Host "Downloading Node $NodeVersion ..."
  Invoke-WebRequest -Uri $ShasumsUrl -OutFile $shasumsPath
  Invoke-WebRequest -Uri $NodeUrl -OutFile $zipPath
} else {
  Write-Host "Reusing cached Node $NodeVersion ..."
}
$expected = (Get-Content -LiteralPath $shasumsPath | Where-Object { $_ -match [regex]::Escape($NodeZipName) } | Select-Object -First 1)
if (-not $expected) { throw "SHASUMS256.txt does not list $NodeZipName" }
$expectedHash = ($expected -split "\s+")[0].ToLowerInvariant()
$actualHash = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash.ToLowerInvariant()
if ($actualHash -ne $expectedHash) {
  throw "Node zip SHA-256 mismatch: $actualHash != $expectedHash"
}

Write-Host "Extracting node.exe ..."
Expand-Archive -LiteralPath $zipPath -DestinationPath $Stage -Force
$extracted = Get-ChildItem -LiteralPath $Stage -Filter node.exe -Recurse | Select-Object -First 1
if (-not $extracted) { throw "node.exe missing from the Node zip" }
Copy-Item -LiteralPath $extracted.FullName -Destination (Join-Path $RuntimeDir "node.exe") -Force

$iscc = Get-Command iscc.exe -ErrorAction SilentlyContinue
if (-not $iscc) {
  $guesses = @(
    "C:\Program Files (x86)\Inno Setup 6\ISCC.exe",
    (Join-Path $env:LOCALAPPDATA "Programs\Inno Setup 6\ISCC.exe")
  )
  foreach ($guess in $guesses) {
    if (Test-Path -LiteralPath $guess) {
      $iscc = Get-Item -LiteralPath $guess
      break
    }
  }
}
$compiler = $null
if ($iscc -and $iscc.Source) { $compiler = $iscc.Source }
elseif ($iscc -and $iscc.FullName) { $compiler = $iscc.FullName }
$iss = Join-Path $InstallerDir "qwenwork-dream-skin.iss"
if (-not $compiler) { throw "ISCC.exe not found. Install Inno Setup 6 and add it to PATH." }
Write-Host "Compiling $iss ..."
& $compiler $iss
if ($LASTEXITCODE -ne 0) { throw "ISCC failed" }
Write-Host "Built installer/dist/QwenWorkDreamSkin-Setup-v$Version.exe"
