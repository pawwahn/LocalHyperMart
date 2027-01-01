#!/usr/bin/env bash
# Same as build-android-prod.ps1 (Linux/macOS).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

sync() {
  echo "==> $1 :: $2"
  pushd "$ROOT/$1" >/dev/null
  [[ -d node_modules ]] || npm ci
  npm run "$2"
  popd >/dev/null
}

sync web/buyer-web android:sync:prod
sync web/vendor-portal android:sync:prod
sync web/delivery-portal android:sync:hub:prod
sync web/delivery-portal android:sync:agent:prod

echo "Done — generate signed AABs in Android Studio (docs/PLAY_STORE_AND_PROD_BEGINNER.md)."