param([string]$Architectures = 'arm64-v8a,x86_64')
$ErrorActionPreference = 'Stop'
$appRoot = Split-Path -Parent $PSScriptRoot
$signingDirectory = Join-Path $appRoot '.local\signing'
$credentialsPath = Join-Path $signingDirectory 'release-credentials.json'
$keyPath = Join-Path $signingDirectory 'nexus-life-release.p12'
if (-not $env:JAVA_HOME) { $env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr' }
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
New-Item -ItemType Directory -Force -Path $signingDirectory | Out-Null
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
& icacls $signingDirectory /inheritance:r /grant:r "$($identity):(OI)(CI)F" 'SYSTEM:(OI)(CI)F' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not protect the private signing directory.' }
if (-not (Test-Path -LiteralPath $credentialsPath)) {
  if (Test-Path -LiteralPath $keyPath) { throw 'Existing signing key has no credential file. Restore its credentials; it will not be replaced.' }
  $random = [Security.Cryptography.RandomNumberGenerator]::Create()
  $bytes = New-Object byte[] 48
  $random.GetBytes($bytes)
  $random.Dispose()
  $credentials = @{ password = [Convert]::ToBase64String($bytes); alias = 'nexus-life'; store = $keyPath }
  [IO.File]::WriteAllText($credentialsPath, ($credentials | ConvertTo-Json))
}
$credentials = Get-Content -LiteralPath $credentialsPath -Raw | ConvertFrom-Json
$env:NEXUS_SIGNING_STORE = $credentials.store
$env:NEXUS_SIGNING_PASSWORD = $credentials.password
$env:NEXUS_SIGNING_ALIAS = $credentials.alias
try {
  if (-not (Test-Path -LiteralPath $keyPath)) {
    & (Join-Path $env:JAVA_HOME 'bin\keytool.exe') -genkeypair -keystore $keyPath -storetype PKCS12 -storepass:env NEXUS_SIGNING_PASSWORD -keypass:env NEXUS_SIGNING_PASSWORD -alias $credentials.alias -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Nexus Life AI' -noprompt
    if ($LASTEXITCODE -ne 0) { throw 'Signing key generation failed.' }
  }
  Push-Location (Join-Path $appRoot 'android')
  try {
    # Windows PowerShell treats compiler warnings on stderr as ErrorRecords when redirected.
    # Judge the native build by its exit code, while retaining all diagnostic output.
    $buildPreference = $ErrorActionPreference
    try {
      $ErrorActionPreference = 'Continue'
      # Phone app and Galaxy Watch app, signed with the same key (the Wear OS Data Layer requires it).
      & .\gradlew.bat :app:assembleRelease :wear:assembleRelease "-PreactNativeArchitectures=$Architectures" --console=plain -q
      $buildExitCode = $LASTEXITCODE
    } finally { $ErrorActionPreference = $buildPreference }
    if ($buildExitCode -ne 0) { throw "Release build failed ($buildExitCode)." }
  } finally { Pop-Location }
  $versionName = ([regex]::Match((Get-Content -LiteralPath (Join-Path $appRoot 'android\app\build.gradle') -Raw), 'versionName\s+"([^"]+)"')).Groups[1].Value -replace '\.0$', ''
  $output = Join-Path $appRoot "artifacts\Nexus-Life-AI-$versionName.apk"
  $watchVersion = ([regex]::Match((Get-Content -LiteralPath (Join-Path $appRoot 'android\wear\build.gradle') -Raw), 'versionName\s+"([^"]+)"')).Groups[1].Value -replace '\.0$', ''
  $watchOutput = Join-Path $appRoot "artifacts\Nexus-Life-AI-Watch-$watchVersion.apk"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $output) | Out-Null
  Copy-Item -LiteralPath (Join-Path $appRoot 'android\app\build\outputs\apk\release\app-release.apk') -Destination $output
  Copy-Item -LiteralPath (Join-Path $appRoot 'android\wear\build\outputs\apk\release\wear-release.apk') -Destination $watchOutput
  Write-Output "Signed personal release (phone): $output"
  Write-Output "Signed personal release (Galaxy Watch): $watchOutput"
  Write-Output 'Back up .local/signing privately. The same key is required for future updates.'
} finally {
  Remove-Item Env:NEXUS_SIGNING_STORE,Env:NEXUS_SIGNING_PASSWORD,Env:NEXUS_SIGNING_ALIAS -ErrorAction SilentlyContinue
}
