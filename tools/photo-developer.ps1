# Photo Mode's developer: crops each Photo Mode photo to the aspect ratio it was taken with, as soon as it is saved.
#
# Photo Mode saves pm-<time>-<W>x<H>.png in Longshot's screenshots folder (W x H the aspect ratio, 0x0 the screen's).
# This crops it to exactly W:H (centred, where the bars on screen show), saves it beside it as Longshot_<time>.png and
# deletes the original. A high-resolution photo comes as tiles, pm-<time>-<W>x<H>-g<G>r<R>c<C>.png (G x G of them,
# row R and column C): once all are there they are joined into one picture, cropped the same way.
# It starts hidden at sign-in (a launcher in the Startup folder) and watches the folder.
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
$tilePattern = '^pm-(?<stamp>\d{8}-\d{6})-(?<w>\d+)x(?<h>\d+)-g(?<g>\d+)r(?<r>\d+)c(?<c>\d+)\.png$'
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

# A high-resolution photo's tiles joined, cropped to its aspect ratio as it is drawn (the whole picture is never held:
# only the crop). $tiles: the files, all G x G of them.
function Invoke-Join([System.IO.FileInfo[]]$tiles) {
    $m = [regex]::Match($tiles[0].Name, $tilePattern)
    $g = [int]$m.Groups['g'].Value
    $images = @{}
    try {
        foreach ($t in $tiles) {
            $tm = [regex]::Match($t.Name, $tilePattern)
            $bytes = [System.IO.File]::ReadAllBytes($t.FullName)
            $images["$($tm.Groups['r'].Value),$($tm.Groups['c'].Value)"] = [System.Drawing.Image]::FromStream((New-Object System.IO.MemoryStream(, $bytes)))
        }
        $first = $images["0,0"]
        $tw = $first.Width; $th = $first.Height
        $rect = Get-Crop ($tw * $g) ($th * $g) ([int]$m.Groups['w'].Value) ([int]$m.Groups['h'].Value)
        $photo = New-Object System.Drawing.Bitmap($rect.Width, $rect.Height, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
        $gfx = [System.Drawing.Graphics]::FromImage($photo)
        $gfx.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
        $gfx.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
        $gfx.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
        for ($r = 0; $r -lt $g; $r++) {
            for ($c = 0; $c -lt $g; $c++) {
                $dest = New-Object System.Drawing.Rectangle(($c * $tw - $rect.X), ($r * $th - $rect.Y), $tw, $th)
                $gfx.DrawImage($images["$r,$c"], $dest, 0, 0, $tw, $th, [System.Drawing.GraphicsUnit]::Pixel)
            }
        }
        $gfx.Dispose()
        $out = Join-Path $Folder ("Longshot_{0}.png" -f $m.Groups['stamp'].Value)
        $photo.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
        $photo.Dispose()
    } finally {
        foreach ($i in $images.Values) { $i.Dispose() }
    }
    foreach ($t in $tiles) { Remove-Item -LiteralPath $t.FullName -Force }
    Write-Log ("{0}  {1}x{2} ({3}x{3} tiles)" -f (Split-Path $out -Leaf), $rect.Width, $rect.Height, $g)
}

function Invoke-Pass {
    if (-not (Test-Path -LiteralPath $Folder)) { New-Item -ItemType Directory -Path $Folder -Force | Out-Null }
    foreach ($src in Get-Sources) {
    # high-resolution photos: joined once every tile is there
    $groups = Get-ChildItem -LiteralPath $src -Filter "pm-*.png" -File | Where-Object { $_.Name -match $tilePattern } |
        Group-Object { $_.Name -replace '-g\d+r\d+c\d+\.png$', '' }
    foreach ($grp in $groups) {
        $g = [int]([regex]::Match($grp.Group[0].Name, $tilePattern).Groups['g'].Value)
        if ($grp.Count -lt $g * $g) {
            # a photo left unfinished (the game closed while it was taken) is left as it is
            continue
        }
        try { Invoke-Join $grp.Group }
        catch {
            # the last tile still being written: next pass
            $newest = ($grp.Group | Sort-Object LastWriteTime | Select-Object -Last 1).LastWriteTime
            if ($newest -lt (Get-Date).AddMinutes(-1)) { Write-Log ("could not join {0}: {1}" -f $grp.Name, $_.Exception.Message) }
        }
    }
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
