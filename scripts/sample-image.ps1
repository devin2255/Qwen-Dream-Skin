param([Parameter(Mandatory = $true)][string]$Path)
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
$src = [Drawing.Image]::FromFile($Path)
try {
  $ratio = $src.Width / $src.Height
  $max = 96
  $width = [Math]::Max(16, [int][Math]::Round($(if ($ratio -ge 1) { $max } else { $max * $ratio })))
  $height = [Math]::Max(16, [int][Math]::Round($(if ($ratio -ge 1) { $max / $ratio } else { $max })))
  $bmp = New-Object Drawing.Bitmap $width, $height
  $g = [Drawing.Graphics]::FromImage($bmp)
  try {
    $g.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.DrawImage($src, 0, 0, $width, $height)
    $rect = New-Object Drawing.Rectangle 0, 0, $width, $height
    $data = $bmp.LockBits($rect, [Drawing.Imaging.ImageLockMode]::ReadOnly, [Drawing.Imaging.PixelFormat]::Format32bppArgb)
    try {
      $bytes = New-Object byte[] ($data.Stride * $height)
      [Runtime.InteropServices.Marshal]::Copy($data.Scan0, $bytes, 0, $bytes.Length)
      $rgba = New-Object byte[] ($width * $height * 4)
      for ($y = 0; $y -lt $height; $y++) {
        for ($x = 0; $x -lt $width; $x++) {
          $srcIndex = ($y * $data.Stride) + ($x * 4)
          $dst = (($y * $width) + $x) * 4
          $rgba[$dst] = $bytes[$srcIndex + 2]
          $rgba[$dst + 1] = $bytes[$srcIndex + 1]
          $rgba[$dst + 2] = $bytes[$srcIndex]
          $rgba[$dst + 3] = $bytes[$srcIndex + 3]
        }
      }
      [pscustomobject]@{
        width = $width
        height = $height
        data = [Convert]::ToBase64String($rgba)
      } | ConvertTo-Json -Compress
    } finally {
      $bmp.UnlockBits($data)
    }
  } finally {
    $g.Dispose()
    $bmp.Dispose()
  }
} finally {
  $src.Dispose()
}
