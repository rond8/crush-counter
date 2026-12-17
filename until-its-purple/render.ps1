# ============================================================
#  UNTIL IT'S PURPLE - render the launch kit
#  Usage:  powershell -ExecutionPolicy Bypass -File .\render.ps1
# ============================================================

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$src  = Join-Path $root 'src'
$out  = Join-Path $root 'assets'
$null = New-Item -ItemType Directory -Force -Path $out

# --- locate Chrome -----------------------------------------------------------
$chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe"
if (-not (Test-Path $chrome)) {
  $cmd = Get-Command chrome.exe -ErrorAction SilentlyContinue
  if ($cmd) { $chrome = $cmd.Source }
}
if (-not (Test-Path $chrome)) {
  throw "Chrome not found. Install Chrome or edit the chrome path at the top of render.ps1."
}

$profile = Join-Path $env:TEMP 'until-its-purple-chrome'

$jobs = @(
  @{ file = 'cover.html';         out = 'cover-until-its-purple.png'; w = 1080; h = 1920; label = 'Cover (vertical 9:16)' },
  @{ file = 'cover-square.html';  out = 'cover-square.png';           w = 1080; h = 1080; label = 'Cover (square thumbnail)' },
  @{ file = 'card.html?c=hook';   out = 'card-hook.png';              w = 1080; h = 1350; label = 'Card 01 - hook' },
  @{ file = 'card.html?c=lore';   out = 'card-lore.png';              w = 1080; h = 1350; label = 'Card 02 - heart colors' },
  @{ file = 'card.html?c=quote';  out = 'card-quote.png';             w = 1080; h = 1350; label = 'Card 03 - quote' },
  @{ file = 'card.html?c=launch'; out = 'card-launch.png';            w = 1080; h = 1350; label = 'Card 04 - launch' }
)

Write-Host ""
Write-Host "  UNTIL IT'S PURPLE - rendering $($jobs.Count) assets" -ForegroundColor Magenta
Write-Host ""

foreach ($job in $jobs) {
  $source = Join-Path $src $job.file
  $target = Join-Path $out $job.out
  if (Test-Path $target) { Remove-Item $target -Force }

  $url = "file:///" + ($source -replace '\\', '/')
  $chromeArgs = @(
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--log-level=3',
    "--user-data-dir=$profile",
    '--force-device-scale-factor=1',
    "--window-size=$($job.w),$($job.h)",
    '--virtual-time-budget=2500',
    "--screenshot=$target",
    $url
  )

  Start-Process -FilePath $chrome -ArgumentList $chromeArgs -Wait -NoNewWindow 2>$null

  if (-not (Test-Path $target)) { throw "Render failed: $($job.out)" }

  Add-Type -AssemblyName System.Drawing
  $img = [System.Drawing.Image]::FromFile($target)
  $size = "$($img.Width)x$($img.Height)"
  $img.Dispose()

  $kb = [math]::Round((Get-Item $target).Length / 1KB)
  Write-Host ("  {0,-32} {1,-12} {2,6} KB" -f $job.out, $size, $kb) -ForegroundColor DarkGray
}

Write-Host ""
Write-Host "  Done. Files are in: $out" -ForegroundColor Green
Write-Host ""
