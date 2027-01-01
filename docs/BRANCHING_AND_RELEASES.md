# Git branches, QA, prod, and hotfixes

**Short answer:** Keep developing on **`main`**. QA always deploys **`main`**. Prod deploys a **specific commit** you trust (use a **git tag**). Android builds use the **same commit** plus **`.env` mode** (`native-qa` vs `native-prod`) — not a special branch name.

You **do not need** `prod_main` to build apps. Optional `prod_main` only helps when **prod must stay behind `main`** for a long time.

---

## Three things people mix up

| Thing | What it is |
|-------|------------|
| **Git branch** | Which code version (commits) |
| **Server env** | `.env.qa` vs `.env.prod` (URLs, live vs test keys) |
| **Android build mode** | `build-android-qa.ps1` vs `build-android-prod.ps1` (API host baked into APK) |

Same branch + different env/build script = QA vs prod behavior.

---

## Recommended model (simple, works for KoyaKart)

```text
main ─────●────●────●────●────●────►  (features + fixes; always deploy to QA)
           \         \
            tag       tag
         prod-v1.0.0  prod-v1.0.1 ◄── prod VPS deploys THIS commit (not “latest main” if main moved on)
```

### Day to day

| Environment | Git | Deploy |
|-------------|-----|--------|
| **QA** | `main` (latest) | `git pull` → `scripts/qa-deploy.sh --build` |
| **Prod** | **Tagged release** (see below) | `git fetch` → `git checkout tags/prod-vX.Y.Z` → `scripts/prod-deploy.sh --build` |
| **Play AAB** | **Same commit as prod tag** | `git checkout tags/prod-vX.Y.Z` → `.\tools\build-android-prod.ps1` |

### Releasing a new prod version (no hotfix)

1. Test on QA (`main`).
2. Tag the exact commit:  
   `git tag -a prod-v1.0.0 -m "First prod cut"`  
   `git push origin prod-v1.0.0`
3. On **prod VPS**: `git fetch --tags && git checkout prod-v1.0.0 && ./scripts/prod-deploy.sh --build`
4. On **your PC** (same commit): `.\tools\build-android-prod.ps1` → upload AABs if needed.

Bump `versionCode` in Android when Play needs a new upload.

---

## Hotfix while `main` has unreleased features

Scenario: **prod** is on `prod-v1.0.0`, **main** already has big Feature X not ready for prod. Production bug must ship **now**.

```text
main:     ●──●──● Feature X ──●──►
                \
prod-v1.0.0:    ●── hotfix ──► prod-v1.0.1 (tag)
```

1. Branch from **what prod runs**, not from tip of `main`:

   ```bash
   git fetch --tags
   git checkout -b hotfix/payment-webhook prod-v1.0.0
   ```

2. Fix, commit, merge to **`main`** (PR or merge) so the fix is not lost.

3. Tag prod again from the hotfix commit:

   ```bash
   git tag -a prod-v1.0.1 -m "Hotfix payment webhook"
   git push origin main prod-v1.0.1
   ```

4. Deploy **prod** at `prod-v1.0.1`. Deploy **QA** from `main` (includes hotfix + Feature X).

5. If Feature X must **not** hit prod yet: prod only ever checks out **tags**; never `git pull main` on prod until you tag a new release that includes Feature X.

---

## Optional: `prod_main` branch

Use only if you prefer a **branch name** instead of remembering tags.

| Branch | Meaning |
|--------|---------|
| `main` | Latest integrated work → **QA** |
| `prod_main` | Exactly what is (or should be) on **prod** |

**Create once at first prod go-live** (not required today):

```bash
git checkout main
git pull
git checkout -b prod_main
git push -u origin prod_main
```

| Action | Command |
|--------|---------|
| **Release** (main tested on QA) | `git checkout prod_main && git merge main && git push` → deploy prod from `prod_main` |
| **Hotfix** | Branch from `prod_main` → fix → merge to `prod_main` **and** `main` → deploy prod |

**Downside:** `prod_main` and `main` drift; you must always merge hotfixes back to `main`.

**Tags vs `prod_main`:** Tags are immutable pointers (“prod was this commit on 1 Apr”). Many teams use **tags only** and skip `prod_main`.

---

## What we suggest for you

| Phase | Workflow |
|-------|----------|
| **Now (QA only)** | Single branch **`main`**; no `prod_main` yet |
| **First prod launch** | Tag `prod-v1.0.0` from `main`; prod VPS checks out that tag |
| **After launch** | Features on `main` → QA; when ready, new tag `prod-v1.0.2` → prod |
| **Emergency** | `hotfix/*` from current prod **tag** → merge `main` → tag `prod-v1.0.3` |

**Do not** create `prod_main` today unless you want a long-lived “prod line” before prod exists — it adds noise with no benefit until prod is live.

---

## Android builds and branches

```powershell
git checkout prod-v1.0.1   # or prod_main — same commit prod runs
.\tools\build-android-prod.ps1
```

QA internal testing:

```powershell
git checkout main
.\tools\build-android-qa.ps1
```

---

## Record keeping (one line in team notes)

Keep a small table:

| Prod tag | Date | Notes |
|----------|------|--------|
| prod-v1.0.0 | | Narsaraopet soft launch |
| prod-v1.0.1 | | Hotfix: … |

Prod VPS: note in server README: `Currently: prod-v1.0.1`.