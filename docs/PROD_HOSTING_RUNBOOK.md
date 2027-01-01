# Production hosting runbook — KoyaKart

**Start here only after QA sign-off** (`docs/QA_HOSTING_RUNBOOK.md` § F).

**URL target:** `https://www.koyakart.com`  
**Code:** same Git repo and `main` branch as QA — only **`.env.prod`** and DNS differ.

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

## Ship updates (same as QA)

```bash
cd /opt/LocalHyperMart
git pull
bash scripts/prod-backup.sh   # if you add backups; optional: copy QA’s qa-backup pattern
bash scripts/prod-deploy.sh --build
```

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