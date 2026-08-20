# QwenWork Dream Skin tray. Spawn with powershell -STA.
$ErrorActionPreference = "Stop"
$logDir = Join-Path $env:LOCALAPPDATA "QwenWorkDreamSkin"
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$trayErrorLog = Join-Path $logDir "tray-error.log"

function Write-TrayError {
  param($ErrorRecord)
  $text = "$(Get-Date -Format o) $($ErrorRecord | Out-String)`n"
  [IO.File]::AppendAllText($trayErrorLog, $text, [Text.Encoding]::UTF8)
}

try {
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$infoJs = Join-Path $PSScriptRoot "tray-info.mjs"
$infoPath = Join-Path $env:LOCALAPPDATA "QwenWorkDreamSkin\tray-info.json"
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $infoPath) | Out-Null

$created = $false
$mutex = New-Object Threading.Mutex($true, "Local\QwenWorkDreamSkinTray", [ref]$created)
if (-not $created) {
  $mutex.Dispose()
  exit 0
}

function Get-TrayInfo {
  & node $infoJs --out $infoPath
  if ($LASTEXITCODE -ne 0) { throw "tray-info.mjs failed" }
  return (Get-Content -LiteralPath $infoPath -Encoding UTF8 -Raw | ConvertFrom-Json)
}

function Add-TrayItem {
  param($Items, [string]$Text, $OnClick)
  $item = New-Object Windows.Forms.ToolStripMenuItem
  $item.Text = $Text
  if ($OnClick) { $item.Add_Click($OnClick) }
  [void]$Items.Add($item)
  return $item
}

$script:info = Get-TrayInfo
$context = New-Object Windows.Forms.ApplicationContext
$menu = New-Object Windows.Forms.ContextMenuStrip
$statusItem = Add-TrayItem $menu.Items $script:info.status $null
$statusItem.Enabled = $false

$themesItem = Add-TrayItem $menu.Items ([string]$script:info.labels.themes) $null
function Refresh-ThemeMenu {
  $script:info = Get-TrayInfo
  $statusItem.Text = $script:info.status
  $themesItem.DropDownItems.Clear()
  $themes = @($script:info.themes)
  if ($themes.Count -eq 0) {
    $empty = New-Object Windows.Forms.ToolStripMenuItem
    $empty.Text = [string]$script:info.labels.emptyThemes
    $empty.Enabled = $false
    [void]$themesItem.DropDownItems.Add($empty)
    return
  }
  foreach ($theme in $themes) {
    $item = New-Object Windows.Forms.ToolStripMenuItem
    $item.Text = [string]$theme.name
    $item.Tag = [string]$theme.dir
    $item.Checked = [bool]$theme.active
    $item.Add_Click({
      param($sender)
      $dir = [string]$sender.Tag
      & node $script:info.startJs --no-tray --theme-dir $dir
      Refresh-ThemeMenu
    })
    [void]$themesItem.DropDownItems.Add($item)
  }
}
$themesItem.DropDown.Add_Opening({ Refresh-ThemeMenu })

[void]$menu.Items.Add((New-Object Windows.Forms.ToolStripSeparator))
[void](Add-TrayItem $menu.Items ([string]$script:info.labels.restore) {
  $answer = [Windows.Forms.MessageBox]::Show(
    [string]$script:info.labels.restoreConfirm,
    "QwenWork Dream Skin",
    "OKCancel",
    "Warning"
  )
  if ($answer -eq [Windows.Forms.DialogResult]::OK) {
    & node $script:info.restoreJs
    $context.ExitThread()
  }
})
[void](Add-TrayItem $menu.Items ([string]$script:info.labels.exit) { $context.ExitThread() })

$notifyIcon = New-Object Windows.Forms.NotifyIcon
$exe = $null
try {
  $statePath = Join-Path $env:LOCALAPPDATA "QwenWorkDreamSkin\state.json"
  if (Test-Path -LiteralPath $statePath) {
    $state = Get-Content -LiteralPath $statePath -Encoding UTF8 -Raw | ConvertFrom-Json
    if ($state.exe -and (Test-Path -LiteralPath $state.exe)) { $exe = [string]$state.exe }
  }
} catch {}
if ($exe) {
  $notifyIcon.Icon = [Drawing.Icon]::ExtractAssociatedIcon($exe)
} else {
  $notifyIcon.Icon = [Drawing.SystemIcons]::Application
}
$notifyIcon.Text = "QwenWork Dream Skin"
$notifyIcon.ContextMenuStrip = $menu
$notifyIcon.Visible = $true

$timer = New-Object Windows.Forms.Timer
$timer.Interval = 4000
$timer.Add_Tick({
  try {
    $script:info = Get-TrayInfo
    $statusItem.Text = $script:info.status
  } catch {}
})
$timer.Start()

try {
  [Windows.Forms.Application]::Run($context)
} finally {
  $timer.Stop()
  $timer.Dispose()
  $notifyIcon.Visible = $false
  $notifyIcon.Dispose()
  $menu.Dispose()
  $mutex.ReleaseMutex()
  $mutex.Dispose()
}
} catch {
  Write-TrayError $_
  throw
}
