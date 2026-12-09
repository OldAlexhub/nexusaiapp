# Installs the newest Nexus watch APK on the Galaxy Watch in two steps:
#   1. Watch: Settings > Developer options > Wireless debugging > Pair new device
#   2. PC:    run this script and type the address and code the watch shows
# Later updates: turn Wireless debugging on and run the script again (no new pairing needed).
param([string]$Apk)
$ErrorActionPreference = 'Stop'
$adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
if (-not (Test-Path -LiteralPath $adb)) { throw "adb was not found at $adb. Install Android SDK Platform-Tools." }
$root = Split-Path -Parent $PSScriptRoot
if (-not $Apk) {
  $Apk = Get-ChildItem (Join-Path $root 'artifacts') -Filter 'Nexus-Life-AI-Watch-*.apk' |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1 -ExpandProperty FullName
}
if (-not $Apk -or -not (Test-Path -LiteralPath $Apk)) { throw 'No watch APK found in artifacts. Build one with scripts\Build-AndroidRelease.ps1.' }
Write-Host "Watch app: $Apk"

function Get-Watch {
  # Connected devices whose build says "watch".
  foreach ($line in (& $adb devices) | Select-Object -Skip 1) {
    if ($line -match '^(\S+)\s+device$') {
      $serial = $Matches[1]
      $kind = (& $adb -s $serial shell getprop ro.build.characteristics 2>$null) -join ''
      if ($kind -match 'watch') { return $serial }
    }
  }
  return $null
}
function Wait-Watch([int]$Seconds) {
  for ($i = 0; $i -lt $Seconds; $i++) { $w = Get-Watch; if ($w) { return $w }; Start-Sleep -Seconds 1 }
  return $null
}

& $adb start-server | Out-Null
$watch = Wait-Watch 3
if (-not $watch) {
  Write-Host ''
  Write-Host 'On the watch: Settings > Developer options > Wireless debugging > Pair new device.'
  $address = (Read-Host 'IP address & port shown under the code (e.g. 192.168.1.50:37123)').Trim()
  $code = (Read-Host 'Wi-Fi pairing code').Trim()
  $result = (& $adb pair $address $code 2>&1) -join ' '
  if ($result -notmatch 'Successfully paired') { throw "Pairing failed: $result. Keep the pairing screen open and try again." }
  Write-Host 'Paired. Looking for the watch...'
  # adb finds paired devices on the network by itself; fall back to its service list, then ask.
  $watch = Wait-Watch 15
  if (-not $watch) {
    $ip = $address.Split(':')[0]
    $service = (& $adb mdns services 2>$null) | Where-Object { $_ -match '_adb-tls-connect' -and $_ -match [regex]::Escape($ip) } | Select-Object -First 1
    $target = if ($service -match '(\d+\.\d+\.\d+\.\d+:\d+)') { $Matches[1] } else { (Read-Host 'IP address & port at the top of the Wireless debugging screen').Trim() }
    & $adb connect $target | Out-Host
    $watch = Wait-Watch 10
  }
  if (-not $watch) { throw 'The watch did not connect. Check that it is on the same Wi-Fi as this PC, then run the script again.' }
}
Write-Host "Installing on $watch ..."
$install = (& $adb -s $watch install -r $Apk 2>&1) -join ' '
if ($install -notmatch 'Success') { throw "Install failed: $install" }
Write-Host 'Installed. Open Nexus on the watch.'
Write-Host 'You can now turn off Wireless debugging and the watch Wi-Fi; Nexus uses Bluetooth to reach your phone.'
