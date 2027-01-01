# Google Play — four KoyaKart Android apps

**New to Play / prod?** Start with **`docs/PLAY_STORE_AND_PROD_BEGINNER.md`** (step-by-step). Prod server: **`docs/PROD_HOSTING_RUNBOOK.md`**.

Play listings: **Buyer**, **Vendor**, **Hub**, **Agent & Driver** (`com.koyakart.*`). Super-admin is web-only.

## In-app / policy (already in repo)

| Requirement | Where |
|-------------|--------|
| Bundled UI (not a bookmark to a random site) | Capacitor `webDir: dist`; **no** `server.url` in store configs |
| HTTPS API in release | `usesCleartextTraffic=false`; `VITE_API_BASE_URL` or tier default (`resolveApiBaseUrl`) |
| Privacy, Terms, Refund, OSS licenses | Login **LegalLinks** + `/legal/*`; buyer **More → Privacy & data** |
| Account deletion | Buyer `/privacy`; vendor **Settings**; hub/agent **Account** |
| No ads / no AD ID | `AD_ID` permission stripped in manifests |
| Target API 35 | `variables.gradle` `targetSdkVersion = 35` |
| 16 KB page size | AGP 8.7+; `packaging.jniLibs.useLegacyPackaging = false` |
| Push (optional) | `POST_NOTIFICATIONS`; register after login |

## Build APK/AAB for QA (points at `https://qa.koyakart.com`)

From repo root (needs Node; Android Studio for signing):

```powershell
.\tools\build-android-qa.ps1
```

Or per portal:

```bash
cd web/buyer-web && npm ci && npm run android:sync:qa
cd web/vendor-portal && npm ci && npm run android:sync:qa
cd web/delivery-portal && npm run android:sync:hub:qa
cd web/delivery-portal && npm run android:sync:agent:qa
```

Open each `android` / `android-hub` / `android-agent` project → **Build → Generate signed bundle/APK**.

**Play internal testing:** upload **AAB** signed with your **upload** key (not debug).

Prod store builds (API `https://www.koyakart.com`):

```powershell
.\tools\build-android-prod.ps1
```

Or per portal: `npm run android:sync:prod`, `android:sync:hub:prod`, `android:sync:agent:prod`.

## Play Console checklist (per listing)

1. **App access** — test phone + password / OTP instructions for reviewers.
2. **Privacy policy URL** — e.g. `https://www.koyakart.com/legal/privacy` (or QA while in closed test).
3. **Data safety** — declare: name, phone, address, orders, location (buyer, **approximate / on-demand only**), photos (agents), payments (processors). **No** advertising ID. Account deletion in-app.
4. **Data deletion** — same privacy URL; in-app delete for buyers/vendors/workers.
5. **Content rating** — IARC questionnaire (shopping + UPI; no graphic violence).
6. **Target audience** — not “primarily children”.
7. **Financial features** — marketplace / wallet; link to policies.
8. **Permissions** — justify **Location** (buyer only, town suggestion + driver-hire map anchor), **Notifications** (order updates).

## Common AI-app rejections we avoid

- Debug API (`10.0.2.2`) in release → **fixed** via `native-qa` / `native-prod` env modes.
- Cleartext HTTP in release → disabled in manifest + Capacitor.
- Missing privacy / delete account → in-app flows.
- Broad photo/storage permissions → WebView file picker only (no `READ_MEDIA_*` in manifest).
- Wrong hub/agent shell in APK → separate Vite modes `hub-qa` / `agent-qa`.

## Firebase

Release **SHA-256** per `applicationId` in Firebase console before production FCM (`docs/PUSH_NOTIFICATIONS.md`).