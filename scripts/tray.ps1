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
Add-Type -AssemblyName Microsoft.VisualBasic

$infoJs = Join-Path $PSScriptRoot "tray-info.mjs"
$infoPath = Join-Path $env:LOCALAPPDATA "QwenWorkDreamSkin\tray-info.json"
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $infoPath) | Out-Null

$created = $false
$mutex = [Threading.Mutex]::new($false, "Local\QwenWorkDreamSkinTray")
$acquired = $false
try {
  $acquired = $mutex.WaitOne(0)
} catch [Threading.AbandonedMutexException] {
  $acquired = $true
}
if (-not $acquired) {
  $mutex.Dispose()
  exit 0
}

function Get-SkinNode {
  if ($env:QWENWORK_NODE -and (Test-Path -LiteralPath $env:QWENWORK_NODE)) {
    return $env:QWENWORK_NODE
  }
  $bundled = Join-Path $PSScriptRoot "..\runtime\node\node.exe"
  if (Test-Path -LiteralPath $bundled) {
    return (Resolve-Path -LiteralPath $bundled).Path
  }
  return "node"
}

$nodeExe = Get-SkinNode

function Get-TrayInfo {
  & $nodeExe $infoJs --out $infoPath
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

function Show-TrayResult {
  param($Message, $Icon = "Info")
  $script:notifyIcon.ShowBalloonTip(2800, "QwenWork Dream Skin", [string]$Message, $Icon)
}

function Invoke-ThemeAction {
  param([string[]]$Arguments)
  $output = & $nodeExe $script:info.actionJs @Arguments 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) { throw $output }
  return $output
}

$script:info = Get-TrayInfo
$context = New-Object Windows.Forms.ApplicationContext
$menu = New-Object Windows.Forms.ContextMenuStrip
$statusItem = Add-TrayItem $menu.Items $script:info.status $null
$statusItem.Enabled = $false
[void]$menu.Items.Add((New-Object Windows.Forms.ToolStripSeparator))

function Apply-ThemeDir {
  param([string]$Dir)
  & $nodeExe $script:info.startJs --no-tray --theme-dir $Dir
}

[void](Add-TrayItem $menu.Items ([string]$script:info.labels.changeBackground) {
  $dialog = New-Object Windows.Forms.OpenFileDialog
  $dialog.Title = [string]$script:info.labels.changeBackground
  $dialog.Filter = "Images|*.png;*.jpg;*.jpeg;*.webp;*.gif|All|*.*"
  try {
    if ($dialog.ShowDialog() -eq [Windows.Forms.DialogResult]::OK) {
      $json = Invoke-ThemeAction @("--from-image", $dialog.FileName)
      $created = $json | ConvertFrom-Json
      Apply-ThemeDir $created.dir
      Show-TrayResult "已换上 $($created.name)"
    }
  } finally { $dialog.Dispose() }
})

[void](Add-TrayItem $menu.Items ([string]$script:info.labels.importZip) {
  $dialog = New-Object Windows.Forms.OpenFileDialog
  $dialog.Title = [string]$script:info.labels.importZip
  $dialog.Filter = "Dream Skin theme ZIP|*.zip"
  try {
    if ($dialog.ShowDialog() -eq [Windows.Forms.DialogResult]::OK) {
      $json = Invoke-ThemeAction @("--import-zip", $dialog.FileName)
      $imported = $json | ConvertFrom-Json
      Show-TrayResult "已导入 $($imported.name)（未自动应用）"
    }
  } finally { $dialog.Dispose() }
})

[void](Add-TrayItem $menu.Items ([string]$script:info.labels.saveCurrent) {
  $name = [Microsoft.VisualBasic.Interaction]::InputBox(
    [string]$script:info.labels.savePrompt,
    "QwenWork Dream Skin",
    ""
  )
  if ($name.Trim()) {
    $json = Invoke-ThemeAction @("--save-current", "--name", $name.Trim())
    $saved = $json | ConvertFrom-Json
    Show-TrayResult "已保存 $($saved.name)"
  }
})

[void](Add-TrayItem $menu.Items ([string]$script:info.labels.applyLink) {
  $link = [Microsoft.VisualBasic.Interaction]::InputBox(
    [string]$script:info.labels.applyPrompt,
    "QwenWork Dream Skin",
    "dreamskin://apply?version="
  )
  if ($link.Trim()) {
    $json = Invoke-ThemeAction @("--apply-link", $link.Trim())
    $imported = $json | ConvertFrom-Json
    Apply-ThemeDir $imported.dir
    Show-TrayResult "已应用 $($imported.name)"
  }
})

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
      Apply-ThemeDir $dir
      Refresh-ThemeMenu
    })
    [void]$themesItem.DropDownItems.Add($item)
  }
}
$themesItem.DropDown.Add_Opening({ Refresh-ThemeMenu })

[void](Add-TrayItem $menu.Items ([string]$script:info.labels.openThemes) {
  New-Item -ItemType Directory -Force -Path ([string]$script:info.themesDir) | Out-Null
  Start-Process explorer.exe ([string]$script:info.themesDir)
})
[void](Add-TrayItem $menu.Items ([string]$script:info.labels.gallery) {
  Start-Process ([string]$script:info.galleryUrl)
})

$appearanceItem = Add-TrayItem $menu.Items ([string]$script:info.labels.appearance) $null
function Refresh-AppearanceMenu {
  $script:info = Get-TrayInfo
  $appearanceItem.DropDownItems.Clear()
  $choices = @(
    @{ Id = "auto"; Text = [string]$script:info.labels.appearanceAuto },
    @{ Id = "light"; Text = [string]$script:info.labels.appearanceLight },
    @{ Id = "dark"; Text = [string]$script:info.labels.appearanceDark }
  )
  foreach ($choice in $choices) {
    $item = New-Object Windows.Forms.ToolStripMenuItem
    $item.Text = $choice.Text
    $item.Tag = $choice.Id
    $item.Checked = ([string]$script:info.appearance) -eq $choice.Id
    $item.Add_Click({
      param($sender)
      $mode = [string]$sender.Tag
      Invoke-ThemeAction @("--appearance", $mode)
      $dir = [string]$script:info.themeDir
      if (-not $dir) {
        $active = @($script:info.themes) | Where-Object { $_.active } | Select-Object -First 1
        if ($active) { $dir = [string]$active.dir }
      }
      if ($dir) { Apply-ThemeDir $dir }
      Refresh-AppearanceMenu
    })
    [void]$appearanceItem.DropDownItems.Add($item)
  }
}
$appearanceItem.DropDown.Add_Opening({ Refresh-AppearanceMenu })
Refresh-AppearanceMenu

[void]$menu.Items.Add((New-Object Windows.Forms.ToolStripSeparator))
$pauseItem = Add-TrayItem $menu.Items ([string]$script:info.labels.pause) {
  $script:info = Get-TrayInfo
  if ($script:info.paused) {
    if ($script:info.themeId) {
      $active = @($script:info.themes) | Where-Object { $_.id -eq $script:info.themeId } | Select-Object -First 1
      if ($active) { Apply-ThemeDir ([string]$active.dir) }
    }
  } else {
    Invoke-ThemeAction @("--pause") | Out-Null
  }
  Refresh-ThemeMenu
}

[void]$menu.Items.Add((New-Object Windows.Forms.ToolStripSeparator))
[void](Add-TrayItem $menu.Items ([string]$script:info.labels.restore) {
  $answer = [Windows.Forms.MessageBox]::Show(
    [string]$script:info.labels.restoreConfirm,
    "QwenWork Dream Skin",
    "OKCancel",
    "Warning"
  )
  if ($answer -eq [Windows.Forms.DialogResult]::OK) {
    & $nodeExe $script:info.restoreJs
    $context.ExitThread()
  }
})
[void](Add-TrayItem $menu.Items ([string]$script:info.labels.exit) { $context.ExitThread() })

$script:notifyIcon = New-Object Windows.Forms.NotifyIcon
$script:notifyIcon.Icon = [Drawing.SystemIcons]::Application
$script:notifyIcon.Text = "千问办公 Dream Skin"
$script:notifyIcon.ContextMenuStrip = $menu
$script:notifyIcon.Visible = $true
$script:notifyIcon.Add_MouseClick({
  param($sender, $event)
  if ($event.Button -eq [Windows.Forms.MouseButtons]::Left) {
    $show = $script:notifyIcon.GetType().GetMethod(
      "ShowContextMenu",
      [Reflection.BindingFlags]::Instance -bor [Reflection.BindingFlags]::NonPublic
    )
    if ($show) { [void]$show.Invoke($script:notifyIcon, $null) }
    else { $menu.Show([Windows.Forms.Cursor]::Position) }
  }
})
$area = [Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$menu.Show($area.Right - 16, $area.Bottom - 16)
$script:notifyIcon.ShowBalloonTip(
  6000,
  "千问办公 Dream Skin",
  "点右下角图标，选「更换背景图…」即可换成自己的图片",
  "Info"
)

$timer = New-Object Windows.Forms.Timer
$timer.Interval = 4000
$timer.Add_Tick({
  try {
    $script:info = Get-TrayInfo
    $statusItem.Text = $script:info.status
    $pauseItem.Text = if ($script:info.paused) { [string]$script:info.labels.resume } else { [string]$script:info.labels.pause }
  } catch {}
})
$timer.Start()

try {
  [Windows.Forms.Application]::Run($context)
} finally {
  $timer.Stop()
  $timer.Dispose()
  $script:notifyIcon.Visible = $false
  $script:notifyIcon.Dispose()
  $menu.Dispose()
  try { $mutex.ReleaseMutex() } catch {}
  $mutex.Dispose()
}
} catch {
  Write-TrayError $_
  throw
}
