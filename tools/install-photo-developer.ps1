# Installs Photo Developer for the current Windows user (no administrator rights needed):
#   - copies photo-developer.ps1 to %LOCALAPPDATA%\Longshot Photo Mode\
#   - adds a hidden launcher to the Startup folder, so it runs at every sign-in
#   - adds a "Longshot Photo Mode" shortcut folder in Pictures that opens Photo Mode's photos
#   - starts it now
# Run it again to update; uninstall-photo-developer.ps1 removes all of it.

$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$home_ = Join-Path $env:LOCALAPPDATA "Longshot Photo Mode"
$script = Join-Path $home_ "photo-developer.ps1"
$photos = Join-Path $env:APPDATA "Longshot\screenshots\photomode\longshot"
$startup = [Environment]::GetFolderPath("Startup")
$launcher = Join-Path $startup "Longshot Photo Mode.vbs"
$link = Join-Path ([Environment]::GetFolderPath("MyPictures")) "Longshot Photo Mode"

Write-Host "Installing Photo Developer..."

# stop a running one, so the new script is the one that runs
Get-CimInstance Win32_Process -Filter "Name = 'powershell.exe'" |
    Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like "*\photo-developer.ps1*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

New-Item -ItemType Directory -Force -Path $home_ | Out-Null
New-Item -ItemType Directory -Force -Path $photos | Out-Null
Copy-Item -LiteralPath (Join-Path $here "photo-developer.ps1") -Destination $script -Force
Unblock-File -LiteralPath $script -ErrorAction SilentlyContinue

$command = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """"$script"""""
Set-Content -LiteralPath $launcher -Encoding ASCII -Value "CreateObject(""WScript.Shell"").Run ""$command"", 0, False"

# the shortcut folder: made, or pointed again at the photos (an older version's pointed elsewhere)
$item = Get-Item -LiteralPath $link -Force -ErrorAction SilentlyContinue
if ($item -and $item.LinkType -eq "Junction" -and @($item.Target)[0] -ne $photos) {
    $item.Delete()
    $item = $null
}
if (-not $item) {
    New-Item -ItemType Junction -Path $link -Target $photos | Out-Null
}

Start-Process -FilePath "wscript.exe" -ArgumentList "`"$launcher`""

Write-Host ""
Write-Host "Done. Photo Developer is running and will start with Windows."
Write-Host "Your photos: $link"
