# Removes Photo Developer: stops it, removes its Startup launcher, its folder in %LOCALAPPDATA% and the shortcut folder
# in Pictures. Your photos are kept (they live in %APPDATA%\Longshot\screenshots\photomode\longshot).

$ErrorActionPreference = "Continue"
$home_ = Join-Path $env:LOCALAPPDATA "Longshot Photo Mode"
$launcher = Join-Path ([Environment]::GetFolderPath("Startup")) "Longshot Photo Mode.vbs"
$link = Join-Path ([Environment]::GetFolderPath("MyPictures")) "Longshot Photo Mode"

Write-Host "Removing Photo Developer..."
Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" |
    Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like "*\photo-developer.ps1*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Remove-Item -LiteralPath $launcher -Force -ErrorAction SilentlyContinue
# the shortcut folder only (a junction): never what it points to
$item = Get-Item -LiteralPath $link -Force -ErrorAction SilentlyContinue
if ($item -and $item.LinkType -eq "Junction") { $item.Delete() }
Remove-Item -LiteralPath $home_ -Recurse -Force -ErrorAction SilentlyContinue
Write-Host "Done. Your photos were kept."
