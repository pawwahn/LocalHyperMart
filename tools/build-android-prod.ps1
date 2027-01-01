# Sync all four Capacitor apps with PROD API (https://www.koyakart.com) baked into dist/.
# Use this before uploading AABs to Play Console production (or closed testing against prod).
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

Sync-Portal 'web/buyer-web' 'android:sync:prod'
Sync-Portal 'web/vendor-portal' 'android:sync:prod'
Sync-Portal 'web/delivery-portal' 'android:sync:hub:prod'
Sync-Portal 'web/delivery-portal' 'android:sync:agent:prod'

Write-Host @'

Done. Next (see docs/PLAY_STORE_AND_PROD_BEGINNER.md):
  1. Android Studio → open each android project below
  2. Build → Generate signed App Bundle (AAB) — use the SAME upload keystore for all four apps
  3. Play Console → upload each AAB to the right listing (com.koyakart.buyer / vendor / hub / agent)

Projects:
  web/buyer-web/android
  web/vendor-portal/android
  web/delivery-portal/android-hub
  web/delivery-portal/android-agent
'@