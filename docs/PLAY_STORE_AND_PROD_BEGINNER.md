# KoyaKart apps — beginner guide (Play Store + prod)

You have **one codebase**. **QA** and **prod** are the same software with different **URLs**, **secrets**, and **Android build flags**. You create **four Google Play apps once**, not again for prod.

---

## The four apps (create once in Google Play)

| Play listing name | Package name (must match exactly) | Who installs it |
|-------------------|-----------------------------------|-----------------|
| KoyaKart | `com.koyakart.buyer` | Customers |
| KoyaKart Vendor | `com.koyakart.vendor` | Shop owners |
| KoyaKart Hub | `com.koyakart.hub` | Town hub admin |
| KoyaKart Agent & Driver | `com.koyakart.agent` | Delivery agents, technicians, hire drivers |

Super-admin is **website only** (`/admin/`) — no Play listing.

---

## What you need on your PC (one-time)

1. **Google Play Console** — [play.google.com/console](https://play.google.com/console) — **$25** one-time developer registration (company or personal).
2. **Android Studio** — [developer.android.com/studio](https://developer.android.com/studio) — to build signed **AAB** files.
3. **Node.js 20+** — you already use this for web; needed for `npm run android:sync:*`.
4. **Upload keystore** — a password-protected file you create **once** when building the first signed bundle. **Back it up** (USB + password manager). If you lose it, you cannot update the apps on Play.

---

## Big picture (order of work)

```text
1. Test on QA web (qa.koyakart.com) until sign-off
2. (Optional) Upload QA Android builds to Play "Internal testing" for your team
3. Stand up prod server (www.koyakart.com) — docs/PROD_HOSTING_RUNBOOK.md
4. Build PROD Android bundles on your PC — tools/build-android-prod.ps1
5. Create 4 apps in Play Console (if not done) + upload prod AABs
6. Roll out: Internal → Closed → Production
```

**Prod server does not “create” apps.** Play Console + your PC build do.

---

## Step A — Create each app in Play Console (one-time, ×4)

Repeat for **Buyer**, **Vendor**, **Hub**, **Agent & Driver**:

1. Play Console → **Create app**.
2. App name: use table above.
3. Default language: English (India) or English.
4. App or game: **App**. Free.
5. Declarations (ads, target audience, etc.) — answer honestly (no ads; not child-only).

After creation, open **App content** and complete:

| Section | What to put |
|---------|-------------|
| **Privacy policy** | `https://www.koyakart.com/legal/privacy` (prod live) or QA URL only during early internal test |
| **App access** | Test phone + password instructions for reviewers |
| **Ads** | No |
| **Content rating** | Start questionnaire (shopping / payments; no violence) |
| **Target audience** | 18+ / general audience (not “primarily children”) |
| **Data safety** | Phone, name, address, orders, location (buyer, on-demand), photos (workers), payments via Razorpay etc.; **account deletion in app**; **no** Advertising ID |
| **News apps** | No |

Technical details (permissions, target SDK): see `docs/GOOGLE_PLAY_ANDROID.md`.

---

## Step B — Build web assets into Android (your PC)

### QA team APK/AAB (talks to qa.koyakart.com)

```powershell
cd D:\LocalHyperMart\LocalHyperMart
.\tools\build-android-qa.ps1
```

### Store / production APK/AAB (talks to www.koyakart.com)

**Only after prod website/API is live.**

```powershell
cd D:\LocalHyperMart\LocalHyperMart
.\tools\build-android-prod.ps1
```

This runs `npm run android:sync:qa` or `:prod` in all four portals and copies `dist/` into the Android projects.

---

## Step C — Signed App Bundle (AAB) in Android Studio

Do this **four times** (buyer, vendor, hub, agent).

1. Open the project folder in Android Studio:

   | App | Open folder |
   |-----|-------------|
   | Buyer | `web/buyer-web/android` |
   | Vendor | `web/vendor-portal/android` |
   | Hub | `web/delivery-portal/android-hub` |
   | Agent | `web/delivery-portal/android-agent` |

2. **Build → Generate Signed App Bundle or APK…**
3. Choose **Android App Bundle**.
4. **First time:** **Create new…** keystore → save `.jks` safely → remember passwords.
5. **Next times:** Choose **existing** same keystore (recommended: one keystore for all four KoyaKart apps).
6. Build variant: **release**.
7. Output: `app-release.aab` — upload this to Play.

You do **not** upload debug APKs to Play.

---

## Step D — Upload to Play Console

For each of the four apps:

1. **Testing → Internal testing** (or Closed testing) → **Create new release**.
2. Upload the matching **AAB**.
3. Add release notes → **Review release** → **Start rollout**.

When ready for everyone: promote the same release to **Production** (or create a production release with a newer versionCode).

**versionCode** must increase every upload (repo currently uses `2` in `android/app/build.gradle` — bump before next upload).

---

## Step E — Prod backend (when QA is done)

Same git commit as QA:

```bash
# On prod VPS
cp .env.prod.example .env.prod   # fill LIVE keys
chmod 600 .env.prod
./scripts/prod-deploy.sh --build
```

Full checklist: `docs/PROD_HOSTING_RUNBOOK.md`, `docs/12_HOSTINGER_VPS_HOSTING.md`.

---

## Step F — Push notifications (optional but recommended)

1. Firebase project with four Android apps (one per package name).
2. Add **release** signing certificate **SHA-256** from Play (or from your keystore) to each Firebase app.
3. Enable FCM on notification-service (`docs/PUSH_NOTIFICATIONS.md`).

---

## Cheat sheet

| Question | Answer |
|----------|--------|
| Same code for QA and prod? | **Same repo** — QA uses `main`; prod uses a **release tag** (or `prod_main`) when main has unreleased work — **`docs/BRANCHING_AND_RELEASES.md`** |
| New Play apps for prod? | **No** — same four listings |
| QA APK on prod API? | **No** — rebuild with `build-android-prod.ps1` |
| Where is API URL set? | At build time: `.env.native-qa` / `.env.native-prod` (and hub/agent variants) |
| Who creates the app? | **You** in Play Console + signed AAB from Android Studio |
| Lost keystore? | Contact Google Play support; prevention = backup |

---

## If you get stuck

- Play rejections / permissions: `docs/GOOGLE_PLAY_ANDROID.md`
- QA deploy: `docs/QA_HOSTING_RUNBOOK.md`
- Legal / privacy in product: super-admin → Settings → legal text published before prod