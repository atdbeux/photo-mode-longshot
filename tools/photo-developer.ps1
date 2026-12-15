# Photo Mode's developer: crops each Photo Mode photo to the aspect ratio it was taken with, as soon as it is saved.
#
# Photo Mode saves pm-<time>-<W>x<H>.png in Longshot's screenshots folder (W x H the aspect ratio, 0x0 the screen's).
# This crops it to exactly W:H (centred, where the bars on screen show), saves it beside it as Longshot_<time>.png and
# deletes the original. It starts hidden at sign-in (a launcher in the Startup folder) and watches the folder.
# Longshot's launcher saves them in each game build's own user folder
# (%LOCALAPPDATA%\Longshot\data\versions\<version>\builds\<build>\user\screenshots\photomode\longshot): those are
# watched too, and what is developed there is put in the folder above, where every photo is kept.
#
#   photo-developer.ps1          watch the folder
#   photo-developer.ps1 -Once    develop what is there now and stop

param(
    [switch]$Once,
    [string]$Folder = (Join-Path $env:APPDATA "Longshot\screenshots\photomode\longshot")
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

# one developer at a time
$mutex = New-Object System.Threading.Mutex($false, "Local\LongshotPhotoModeDeveloper")
if (-not $mutex.WaitOne(0)) { exit 0 }

$pattern = '^pm-(?<stamp>\d{8}-\d{6})-(?<w>\d+)x(?<h>\d+)\.png$'
$logDir = Join-Path $env:LOCALAPPDATA "Longshot Photo Mode"
$log = Join-Path $logDir "developer.log"

function Write-Log([string]$text) {
    try {
        if (-not (Test-Path -LiteralPath $logDir)) { New-Item -ItemType Directory -Path $logDir | Out-Null }
        Add-Content -LiteralPath $log -Value ("{0:yyyy-MM-dd HH:mm:ss}  {1}" -f (Get-Date), $text)
    } catch {}
}

# The largest W:H rectangle that fits, exactly: k*W by k*H with k a whole number, centred.
function Get-Crop([int]$width, [int]$height, [int]$w, [int]$h) {
    if ($w -le 0 -or $h -le 0) { return New-Object System.Drawing.Rectangle(0, 0, $width, $height) }
    $k = [Math]::Min([Math]::Floor($width / $w), [Math]::Floor($height / $h))
    $cw = [int]($k * $w); $ch = [int]($k * $h)
    return New-Object System.Drawing.Rectangle([int][Math]::Floor(($width - $cw) / 2), [int][Math]::Floor(($height - $ch) / 2), $cw, $ch)
}

function Invoke-Develop([System.IO.FileInfo]$file) {
    $m = [regex]::Match($file.Name, $pattern)
    # read it whole into memory (it fails while the game is still writing it: tried again next pass)
    $bytes = [System.IO.File]::ReadAllBytes($file.FullName)
    $stream = New-Object System.IO.MemoryStream(, $bytes)
    $image = [System.Drawing.Image]::FromStream($stream)
    try {
        $rect = Get-Crop $image.Width $image.Height ([int]$m.Groups['w'].Value) ([int]$m.Groups['h'].Value)
        $bitmap = New-Object System.Drawing.Bitmap($image)
        $photo = $bitmap.Clone($rect, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
        $bitmap.Dispose()
        $out = Join-Path $Folder ("Longshot_{0}.png" -f $m.Groups['stamp'].Value)
        $photo.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
        $photo.Dispose()
    } finally {
        $image.Dispose(); $stream.Dispose()
    }
    Remove-Item -LiteralPath $file.FullName -Force
    Write-Log ("{0}  {1}x{2}" -f (Split-Path $out -Leaf), $rect.Width, $rect.Height)
}

# The folders Photo Mode's photos are saved in: the one above and each game build's own.
function Get-Sources {
    $list = @($Folder)
    $versions = Join-Path $env:LOCALAPPDATA "Longshot\data\versions"
    if (Test-Path -LiteralPath $versions) {
        foreach ($v in Get-ChildItem -LiteralPath $versions -Directory -ErrorAction SilentlyContinue) {
            $builds = Join-Path $v.FullName "builds"
            if (-not (Test-Path -LiteralPath $builds)) { continue }
            foreach ($b in Get-ChildItem -LiteralPath $builds -Directory -ErrorAction SilentlyContinue) {
                $d = Join-Path $b.FullName "user\screenshots\photomode\longshot"
                if (Test-Path -LiteralPath $d) { $list += $d }
            }
        }
    }
    return $list
}

function Invoke-Pass {
    if (-not (Test-Path -LiteralPath $Folder)) { New-Item -ItemType Directory -Path $Folder -Force | Out-Null }
    foreach ($src in Get-Sources) {
    foreach ($f in Get-ChildItem -LiteralPath $src -Filter "pm-*.png" -File) {
        if (-not [regex]::IsMatch($f.Name, $pattern)) { continue }
        try { Invoke-Develop $f }
        catch {
            # still being written: next pass; a file that never reads is left as it is after a minute
            if ($f.LastWriteTime -lt (Get-Date).AddMinutes(-1)) { Write-Log ("could not develop {0}: {1}" -f $f.Name, $_.Exception.Message) }
        }
    }
    }
}

try {
    if ($Once) { Invoke-Pass; exit 0 }
    while ($true) {
        try { Invoke-Pass } catch { Write-Log $_.Exception.Message }
        Start-Sleep -Milliseconds 700
    }
} finally {
    $mutex.ReleaseMutex()
}
