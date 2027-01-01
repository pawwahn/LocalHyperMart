# QA buyer debug APK (qa.koyakart.com). Requires JDK 21 — not JDK 26.
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$Jdk21 = @(
  'C:\Program Files\Eclipse Adoptium\jdk-21.0.12.101-hotspot',
  'C:\Program Files\Android\Android Studio\jbr'
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($Jdk21) {
  $env:JAVA_HOME = $Jdk21
  $env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
}

Push-Location (Join-Path $Root 'web/buyer-web')
npm run android:sync:qa
Pop-Location

Push-Location (Join-Path $Root 'web/buyer-web/android')
.\gradlew.bat assembleDebug
$apk = Join-Path $PWD 'app\build\outputs\apk\debug\app-debug.apk'
Pop-Location

if (-not (Test-Path $apk)) { throw "APK not found: $apk" }
Write-Host "`nAPK ready: $apk"
explorer.exe /select,(Resolve-Path $apk).Path