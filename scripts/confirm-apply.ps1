param(
  [Parameter(Mandatory = $true)]
  [string]$PayloadPath
)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms
$payload = Get-Content -LiteralPath $PayloadPath -Encoding UTF8 -Raw | ConvertFrom-Json
$choice = [Windows.Forms.MessageBox]::Show(
  [string]$payload.message,
  [string]$payload.title,
  "YesNo",
  "Question",
  "Button2"
)
if ($choice -eq "Yes") { exit 0 }
exit 1
