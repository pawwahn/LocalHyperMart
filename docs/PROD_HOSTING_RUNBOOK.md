# Production hosting runbook — KoyaKart

**Start here only after QA sign-off** (`docs/QA_HOSTING_RUNBOOK.md` § F).

**URL target:** `https://www.koyakart.com`  
**Code:** same Git repo as QA; prod should run a **tagged release** (e.g. `prod-v1.0.0`), not always tip of `main` once you ship features only to QA first. See **`docs/BRANCHING_AND_RELEASES.md`**. Only **`.env.prod`** and DNS differ from QA.

---

## Tester / customer URLs (web)

| Role | URL |
|------|-----|
| Buyer | https://www.koyakart.com/ |
| Vendor | https://www.koyakart.com/vendor/ |
| Hub | https://www.koyakart.com/hub/ |
| Super-admin | https://www.koyakart.com/admin/ |

Payment webhooks (live keys):

| Gateway | URL |
|---------|-----|
| Razorpay | `https://www.koyakart.com/api/v1/payments/webhooks/razorpay` |
| Cashfree | `https://www.koyakart.com/api/v1/payments/webhooks/cashfree` |

---

## One-time prod server

1. Hostinger VPS (**KVM 8** or 16 GB recommended) — see `docs/12_HOSTINGER_VPS_HOSTING.md`.
2. DNS **A** record `www` → prod VPS IP; TLS for `www.koyakart.com`.
3. Clone repo to e.g. `/opt/LocalHyperMart`.
4. `cp .env.prod.example .env.prod` → fill **live** secrets (new JWT vs QA); `chmod 600 .env.prod`.
5. `mkdir -p /opt/koyakart/media` (catalog images — same as QA runbook).
6. First deploy: `./scripts/prod-deploy.sh --build`

---

## Ship updates

**Normal release** (after QA tested `main`):

```bash
cd /opt/LocalHyperMart
git fetch --tags
git checkout tags/prod-vX.Y.Z    # tag you created on main (see BRANCHING_AND_RELEASES.md)
bash scripts/prod-deploy.sh --build
```

**Hotfix:** branch from the prod tag on your PC, merge to `main`, tag `prod-vX.Y.(Z+1)`, then checkout that tag on VPS as above.

Optional: track releases on branch `prod_main` instead of tags — same doc.

---

## Mobile apps

Prod phones must use **prod builds**, not QA APKs:

```powershell
# On your Windows dev PC
.\tools\build-android-prod.ps1
```

Then signed **AAB** → Google Play (see `docs/PLAY_STORE_AND_PROD_BEGINNER.md`).

---

## Do not copy from QA to prod

| Never reuse on prod |
|---------------------|
| `.env.qa` file as-is |
| Razorpay/Cashfree **test** keys |
| `DELIVERY_OTP_FIXED_CODE` / `PASSWORD_RESET_OTP_FIXED_CODE` |
| Pilot seed phones (`987650…`) for real customers |