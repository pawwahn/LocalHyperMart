# Blinkit catalog import

One-time (or repeatable) import from vendor Excel into **master catalog** on **local** or **QA**.

- Reads product name, categories, MRP, barcode (`product_id`), description JSON.
- **Downloads** `images` column URLs (e.g. `cdn.grofers.com`) and **uploads** to your `media-service`.
- **Archives** the same files on your PC under **`D:\LocalHyperMart\BITImages`** (`{l0}/{l1}/{l2}/{product_id}_{name}/1.jpg` …) so you keep copies even if vendor links expire.
- Attaches up to **3** images per master item — buyer app uses **your** `/api/v1/media/...` URLs forever.

## Prerequisites

- API stack running (`api-gateway`, `catalog-service`, `media-service`).
- Super-admin account (`APP_ADMIN_WRITE`).
- On QA: persistent media volume (`/opt/koyakart/media`) already configured.
- Node.js 18+.

## Setup

```bash
cd tools/import-blinkit-catalog
npm install
```

## Excel → local disk only (no API)

Run as soon as you receive the Excel (while vendor links still work):

```powershell
cd D:\LocalHyperMart\LocalHyperMart\tools\import-blinkit-catalog
$env:XLSX_PATH = "D:\path\to\vendor-catalog.xlsx"
npm run download-images
```

Output: `D:\LocalHyperMart\BITImages\<l0>\<l1>\<l2>\<product_id>_<name>\` with `1.jpg`, `2.jpg`, … and `manifest.json` (no vendor URLs stored).

| Variable | Meaning |
|----------|---------|
| `LOCAL_IMAGE_ROOT` | Override default `D:\LocalHyperMart\BITImages` |
| `PREFER_LOCAL_ARCHIVE=1` | Skip re-download; use files already on disk |

## Local

```powershell
$env:API_BASE = "http://localhost:8080"
$env:ADMIN_PHONE = "your-admin-phone"
$env:ADMIN_PASSWORD = "your-password"
$env:XLSX_PATH = "D:\LocalHyperMart\Documents\Blinkit_Platform_Sample_File.xlsx"
npm run import
```

## QA (Hostinger)

```powershell
$env:API_BASE = "https://qa.koyakart.com"
$env:ADMIN_TOKEN = "paste-jwt-from-admin-browser"   # or phone + password
$env:XLSX_PATH = "D:\LocalHyperMart\Documents\Blinkit_Platform_Sample_File.xlsx"
npm run import
```

Or pass a token from DevTools → Application → after admin login (if your shell stores session — otherwise phone/password).

## Options (env)

| Variable | Meaning |
|----------|---------|
| `DRY_RUN=1` | Parse + log, no API writes |
| `LIMIT=5` | First N products only (smoke test) |
| `SKIP_IMAGES=1` | Create/update masters only |
| `SKIP_EXISTING=1` | Skip image step if master already has photos |
| `SKIP_LOCAL_ARCHIVE=1` | Upload to media-service only; do not write BITImages |
| `PREFER_LOCAL_ARCHIVE=1` | Read images from BITImages when present (after links expire) |
| `LOCAL_IMAGE_ROOT` | Default `D:\LocalHyperMart\BITImages` on Windows |
| `ADMIN_OTP` | When login returns `OTP_REQUIRED` |

## Dry run smoke

```powershell
$env:DRY_RUN = "1"
$env:LIMIT = "3"
npm run import
```

## After import

- Masters exist in super-admin **Catalog** with images.
- Vendors still **list** items (price/visibility) via their catalog sheet or portal — import does not create vendor listings.

## Idempotency

- Match existing master by **barcode** (`product_id`) or exact **name**.
- `searchNames` includes `blinkit:{product_id}` for traceability.
- Re-run updates MRP/description and replaces images unless `SKIP_EXISTING=1`.