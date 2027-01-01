# QA hosting runbook — KoyaKart

**Status:** QA in progress (no prod until explicit **QA signed off**).  
**URL:** `https://qa.koyakart.com`  
**Server:** Hostinger **KVM 4** (16 GB), **India**, **Ubuntu 22.04/24.04**.

---

## Tester URLs (web only — 8 QA, staggered)

| Role | URL |
|------|-----|
| Buyer | https://qa.koyakart.com/ |
| Vendor | https://qa.koyakart.com/vendor/ |
| Hub | https://qa.koyakart.com/hub/ |
| Super-admin | https://qa.koyakart.com/admin/ |

Mobile apps: build with **`tools/build-android-qa.ps1`** or `npm run android:sync:qa` per portal (`docs/GOOGLE_PLAY_ANDROID.md`). Web testers can keep using URLs below; APKs optional before sign-off.

---

## Phase checklist

### A — Before VPS exists

- [ ] Generate secrets (see `.env.qa.example` header); store master copy in **team password manager**
- [ ] Copy `.env.qa.example` → `.env.qa` locally; fill secrets and QA URLs
- [ ] Cloudflare: add **A** record `qa` → VPS IP (proxied)

### B — VPS day

- [ ] Firewall: **22** (your IP), **80**, **443** only
- [ ] Install Docker; clone repo to e.g. `/opt/LocalHyperMart/LocalHyperMart`
- [ ] Upload `.env.qa` to server; `chmod 600 .env.qa`
- [ ] First deploy: `./scripts/qa-deploy.sh --build` (30–40 min)
- [ ] Host nginx + TLS: `docs/12_HOSTINGER_VPS_HOSTING.md` — cert for **`qa.koyakart.com`**
- [ ] Smoke: browser loads buyer home; API towns list returns JSON

### C — Hand off to 8 testers

- [ ] Share URLs + QA OTP note (`111111` for delivery if `DELIVERY_OTP_FIXED_CODE` set; hire-driver and technician register use real SMS when `SMS_GATEWAY_ENABLED=true` — see `.env.qa.example`)
- [ ] Assign roles (e.g. 3 buyer, 2 vendor, 2 hub, 1 admin)
- [ ] First test: **COD** order end-to-end
- [ ] Enable Razorpay **test** keys + webhook when ready for online pay

**QA data policy — no pilot logins**

Flyway seed migrations (e.g. `9876500001` Ravi/Siva vendors, hub `9876500100`, agent `9876500200`) run on first Postgres init for **every** environment. On QA, **do not** re-activate or test with those phones. Leave seed users **DISABLED** (default after many QA restores) or run the disable SQL below.

| Use on QA | Do **not** use on QA |
|-----------|----------------------|
| Real phones: buyer register, vendor apply → hub approve, hub creates agents, hire-driver KYC register | README pilot table (`9876500001` / `password`, etc.) |
| Super-admin: your chosen ops phone (create/invite via product flows) or one-off bootstrap user | Bulk `UPDATE … SET status='ACTIVE'` on `987650*` seed phones |

Optional — keep seed logins unusable on QA:

```bash
docker compose -f docker-compose.qa.yml --env-file .env.qa exec postgres \
  psql -U "$POSTGRES_USER" -d hyperlocalmart_user -c \
  "UPDATE users SET status='DISABLED'
   WHERE phone ~ '^9876500(001|002|100|200|900)$';"
```

Pilot **town/catalog** rows from migrations may still exist in DB; testers onboard real vendors and towns through the product. Refactoring migrations to skip seeds on QA is a separate change — not required for day-to-day QA.

### D — Product images on disk (catalog / shop photos)

Postgres backups include **image metadata** only. File bytes live under **`/opt/koyakart/media`** on the VPS (bind-mounted into `media-service` as `MEDIA_STORAGE_DIR=/data/media`). Create once on the server:

```bash
mkdir -p /opt/koyakart/media && chmod 755 /opt/koyakart/media
```

After deploy, uploads from super-admin **Catalog** survive `qa-deploy.sh --build`. Back up this folder periodically (e.g. `tar czf koyakart-media-$(date +%F).tar.gz -C /opt/koyakart media`).

### E — Backups (no Hostinger paid backup required)

- [ ] `./scripts/qa-backup.sh` manually once; then cron nightly
- [ ] Copy latest `backups/qa/*.sql.gz` **off VPS**
- [ ] One restore drill before testers depend on data

### F — QA sign-off gate

- [ ] `docs/QA_SECURITY_CHECKLIST.md` (QA sections)
- [ ] Two testers in different cities: COD + sandbox online pay
- [ ] Product owner says **QA signed off** → only then plan prod (`www.koyakart.com`, KVM 8) — **`docs/PROD_HOSTING_RUNBOOK.md`** + **`docs/PLAY_STORE_AND_PROD_BEGINNER.md`**

---

## Secrets — where they live

| Location | Allowed |
|----------|---------|
| `.env.qa` on QA VPS | Yes (`chmod 600`) |
| Password manager vault | Yes (backup copy) |
| Git / Slack / email | **No** |

---

## Deploy updates

```bash
cd /opt/LocalHyperMart/LocalHyperMart   # not the parent /opt/LocalHyperMart
git pull
bash scripts/qa-backup.sh               # or: chmod +x scripts/*.sh && ./scripts/qa-backup.sh
bash scripts/qa-deploy.sh --build
```

After **diagnostics** (or any change touching `libs/common-core`, Flyway **V36+** on order-service, or vendor **V26+**), run `mvn install -pl libs/common-core -DskipTests` (or a full `./scripts/qa-deploy.sh --build`) so shared classes like `GeoDistance` and `IndianMobilePhones` are on every service classpath, then confirm **order-service** and **vendor-service** containers restarted. Stale JVMs cause **Internal server error** on glam/laundry listings or diagnostics **Add staff** (`NoClassDefFoundError` in logs).

---

## Payment webhooks (sandbox)

| Gateway | URL |
|---------|-----|
| Razorpay | `https://qa.koyakart.com/api/v1/payments/webhooks/razorpay` |
| Cashfree | `https://qa.koyakart.com/api/v1/payments/webhooks/cashfree` |

---

## Related docs

- `docs/12_HOSTINGER_VPS_HOSTING.md` — nginx / certbot
- `docs/QA_SECURITY_CHECKLIST.md` — security before widening access
- `docker-compose.qa.yml` + `docker-compose.hostinger.yml`
