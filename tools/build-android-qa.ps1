# Sync all four Capacitor apps with QA API (https://qa.koyakart.com) baked into dist/.
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $Root

function Sync-Portal {
    param([string]$Dir, [string]$Script)
    Write-Host "==> $Dir :: $Script"
    Push-Location (Join-Path $Root $Dir)
    if (-not (Test-Path node_modules)) { npm ci }
    npm run $Script
    Pop-Location
}

Sync-Portal 'web/buyer-web' 'android:sync:qa'
Sync-Portal 'web/vendor-portal' 'android:sync:qa'
Sync-Portal 'web/delivery-portal' 'android:sync:hub:qa'
Sync-Portal 'web/delivery-portal' 'android:sync:agent:qa'

Write-Host 'Done. Open Android Studio: buyer-web/android, vendor-portal/android, delivery-portal/android-hub, delivery-portal/android-agent — then signed release AAB.'