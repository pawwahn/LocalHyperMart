/**
 * Import Blinkit platform sample / vendor Excel into KoyaKart master catalog.
 * Downloads vendor CDN images into media-service (permanent local URLs).
 *
 * Env:
 *   API_BASE          http://localhost:8080 | https://qa.koyakart.com
 *   ADMIN_TOKEN       optional — skip login if set
 *   ADMIN_PHONE       with ADMIN_PASSWORD when ADMIN_TOKEN unset
 *   ADMIN_PASSWORD
 *   ADMIN_OTP         if login returns OTP_REQUIRED
 *   XLSX_PATH         path to .xlsx (default: ../../../Documents/Blinkit_Platform_Sample_File.xlsx)
 *   DRY_RUN=1         log only
 *   LIMIT=n           first n rows
 *   SKIP_IMAGES=1     masters only, no download/upload
 *   SKIP_EXISTING=1   skip rows when master already has images
 *   LOCAL_IMAGE_ROOT  default D:\LocalHyperMart\BITImages — category/product folders
 *   SKIP_LOCAL_ARCHIVE=1   do not write BITImages (still uploads to media-service)
 *   PREFER_LOCAL_ARCHIVE=1 read images from BITImages when present (links expired)
 *
 * Import scope (incremental — safe to re-run with a new vendor Excel):
 *   - Rows in the sheet: create or update master items; replace images when URLs are present.
 *   - Rows NOT in the sheet: never deleted; images and records are left unchanged.
 *   - Categories named in l0/l1/l2 columns: created in catalog when missing.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_LOCAL_IMAGE_ROOT,
  DEFAULT_XLSX_PATH,
  archiveProductImages,
  loadRows,
  parseImageUrls,
} from './excel-catalog-common.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const API_BASE = (process.env.API_BASE || 'http://localhost:8080').replace(/\/$/, '');
const DRY_RUN = process.env.DRY_RUN === '1' || process.env.DRY_RUN === 'true';
const SKIP_IMAGES = process.env.SKIP_IMAGES === '1' || process.env.SKIP_IMAGES === 'true';
const SKIP_EXISTING = process.env.SKIP_EXISTING === '1' || process.env.SKIP_EXISTING === 'true';
const LIMIT = process.env.LIMIT ? Number.parseInt(process.env.LIMIT, 10) : Infinity;
const XLSX_PATH = process.env.XLSX_PATH || DEFAULT_XLSX_PATH;
const LOCAL_IMAGE_ROOT = process.env.LOCAL_IMAGE_ROOT || DEFAULT_LOCAL_IMAGE_ROOT;
const SKIP_LOCAL_ARCHIVE =
  process.env.SKIP_LOCAL_ARCHIVE === '1' || process.env.SKIP_LOCAL_ARCHIVE === 'true';
const PREFER_LOCAL_ARCHIVE =
  process.env.PREFER_LOCAL_ARCHIVE === '1' || process.env.PREFER_LOCAL_ARCHIVE === 'true';

const EXTERNAL_REF_PREFIX = 'ext:';

/** API uses masterItemId; some clients use id. */
function masterId(row) {
  if (!row) return null;
  return row.masterItemId || row.id || row.master_item_id || null;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function api(method, apiPath, { token, body, formData } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (formData) {
    payload = formData;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${API_BASE}${apiPath}`, { method, headers, body: payload });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    const msg = json.message || json.error || res.statusText || `HTTP ${res.status}`;
    throw new Error(`${method} ${apiPath}: ${msg}`);
  }
  return json.data;
}

async function login() {
  if (process.env.ADMIN_TOKEN?.trim()) {
    return process.env.ADMIN_TOKEN.trim();
  }
  const phone = process.env.ADMIN_PHONE?.trim();
  const password = process.env.ADMIN_PASSWORD;
  if (!phone || !password) {
    throw new Error('Set ADMIN_TOKEN or ADMIN_PHONE + ADMIN_PASSWORD');
  }
  const flow = await api('POST', '/api/v1/auth/login', { body: { phone, password } });
  if (flow.step === 'COMPLETE' && flow.auth?.accessToken) {
    return flow.auth.accessToken;
  }
  if (flow.step === 'OTP_REQUIRED') {
    const otp = process.env.ADMIN_OTP?.trim();
    const challenge = flow.loginChallengeId;
    if (!otp || !challenge) {
      throw new Error('OTP required — set ADMIN_OTP and retry (loginChallengeId in prior response)');
    }
    const auth = await api('POST', '/api/v1/auth/login/verify-otp', {
      body: { loginChallengeId: challenge, otp },
    });
    return auth.accessToken;
  }
  throw new Error(`Login blocked: step=${flow.step} ${flow.message || ''}`);
}

function parseProductDetails(cell) {
  if (cell == null) return {};
  const raw = String(cell).trim();
  if (!raw.startsWith('{')) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function pickUnitCode(grammage, unitsByCode) {
  const g = String(grammage || '').toLowerCase();
  if (/\b(ml|l\b|litre|liter)\b/.test(g)) {
    return unitsByCode.get('LITRE') ? 'LITRE' : 'PACK';
  }
  if (/\bkg\b/.test(g)) return unitsByCode.get('KG') ? 'KG' : 'PACK';
  if (/\b(g|gm|gram)\b/.test(g)) return unitsByCode.get('PIECE') ? 'PIECE' : 'PACK';
  if (/\b(pc|piece|pack)\b/.test(g)) return unitsByCode.get('PACK') ? 'PACK' : 'PIECE';
  return unitsByCode.has('PACK') ? 'PACK' : [...unitsByCode.keys()][0];
}

function defaultHsn(l0) {
  const cat = String(l0 || '').toLowerCase();
  if (cat.includes('personal') || cat.includes('beauty') || cat.includes('care')) return '33049990';
  if (cat.includes('snack') || cat.includes('beverage') || cat.includes('drink')) return '21069099';
  return '34011190';
}

function safeBarcode(productId) {
  const id = String(productId || '').replace(/\D/g, '');
  if (id.length >= 4 && id.length <= 14) return id;
  return undefined;
}

function buildDescription(details, brand, grammage) {
  const parts = [];
  if (details.Description) parts.push(String(details.Description).trim());
  if (brand) parts.push(`Brand: ${brand}`);
  if (grammage) parts.push(`Pack: ${grammage}`);
  const text = parts.join('\n\n');
  return text.length > 1000 ? `${text.slice(0, 997)}...` : text;
}

function normName(s) {
  return String(s || '')
    .trim()
    .toLowerCase();
}

function externalRefTag(productId) {
  const id = String(productId ?? '').trim();
  return id ? `${EXTERNAL_REF_PREFIX}${id}` : '';
}

/** Keep manual aliases; ensure ext:{productId} (and brand) without dropping other names. */
function mergeSearchNames(existing, productId, brand) {
  const ext = externalRefTag(productId);
  const seen = new Map();
  const add = (raw) => {
    let t = String(raw ?? '').trim().replace(/blinkit\s*:/gi, 'ext:');
    if (!t) return;
    const key = t.toLowerCase();
    if (seen.has(key)) return;
    seen.set(key, t);
  };
  if (ext) add(ext);
  if (brand) add(brand);
  for (const part of String(existing ?? '').split(',')) {
    const t = part.trim().replace(/blinkit\s*:/gi, 'ext:');
    if (!t) continue;
    if (ext && t.toLowerCase() === ext.toLowerCase()) continue;
    add(t);
  }
  return [...seen.values()].join(', ');
}

async function findMasterByBarcode(token, barcode) {
  if (!token || !barcode) return null;
  const data = await api('GET', `/api/v1/catalog/master-items?q=${encodeURIComponent(barcode)}&size=50`, {
    token,
  });
  const items = data.items || [];
  return items.find((i) => i.barcode === barcode) || null;
}

async function findMasterByExternalRef(token, productId) {
  const tag = externalRefTag(productId);
  if (!token || !tag) return null;
  const data = await api('GET', `/api/v1/catalog/master-items?q=${encodeURIComponent(tag)}&size=50`, {
    token,
  });
  const items = data.items || [];
  return (
    items.find((i) => String(i.searchNames ?? '').toLowerCase().includes(tag.toLowerCase())) || null
  );
}

async function findMasterByName(token, name) {
  if (!token) return null;
  const data = await api('GET', `/api/v1/catalog/master-items?q=${encodeURIComponent(name)}&size=20`, {
    token,
  });
  const items = data.items || [];
  return items.find((i) => normName(i.name) === normName(name)) || null;
}

async function ensureCategory(token, categoryCache, displayName, l0) {
  const name = String(displayName || l0 || 'Imported').trim();
  const key = normName(name);
  if (categoryCache.has(key)) return categoryCache.get(key);
  if (!token) {
    console.log(`[dry-run] create category: ${name}`);
    const fake = `dry-cat-${key}`;
    categoryCache.set(key, fake);
    return fake;
  }
  const list = await api('GET', '/api/v1/catalog/categories', { token });
  const items = list.items || [];
  const hit = items.find((c) => normName(c.name) === key);
  if (hit) {
    categoryCache.set(key, hit.id);
    return hit.id;
  }
  if (DRY_RUN) {
    console.log(`[dry-run] create category: ${name}`);
    const fake = `dry-cat-${key}`;
    categoryCache.set(key, fake);
    return fake;
  }
  const created = await api('POST', '/api/v1/catalog/categories', {
    token,
    body: { name, description: l0 ? `External catalog import · ${l0}` : 'External catalog import' },
  });
  categoryCache.set(key, created.id);
  console.log(`  + category "${name}"`);
  return created.id;
}

/** Create every distinct l0/l1/l2 category label from the sheet before row processing. */
async function ensureCategoriesFromRows(token, categoryCache, rows) {
  const byKey = new Map();
  for (const row of rows) {
    const l0 = String(row.l0_category ?? '').trim();
    for (const field of [row.l2_category, row.l1_category, row.l0_category]) {
      const name = String(field ?? '').trim();
      if (!name || name.toUpperCase() === 'N/A') continue;
      const key = normName(name);
      if (!byKey.has(key)) byKey.set(key, { name, l0 });
    }
  }
  if (byKey.size > 0) {
    console.log(`Ensuring ${byKey.size} categor${byKey.size === 1 ? 'y' : 'ies'} from Excel…`);
  }
  for (const { name, l0 } of byKey.values()) {
    await ensureCategory(token, categoryCache, name, l0);
  }
}

async function warmCategoryCache(token, categoryCache) {
  if (!token) return;
  const list = await api('GET', '/api/v1/catalog/categories', { token });
  for (const c of list.items || []) {
    categoryCache.set(normName(c.name), c.id);
  }
}

async function uploadImage(token, buf, contentType, filename) {
  const form = new FormData();
  form.append('file', new Blob([buf], { type: contentType }), filename);
  form.append('context', 'CATALOG_PRODUCT');
  const data = await api('POST', '/api/v1/media/upload', { token, formData: form });
  const mediaId = data.mediaId || data.id;
  const url = data.url || data.publicUrl;
  if (!mediaId || !url) throw new Error('upload response missing mediaId/url');
  return { mediaId, url };
}

async function mirrorImages(token, urls, productId, row, productName) {
  console.log(`    archive ${urls.length} image(s) (local + media-service)`);
  const archived = await archiveProductImages({
    root: LOCAL_IMAGE_ROOT,
    row,
    productId,
    productName,
    urls,
    dryRun: DRY_RUN,
    preferLocal: PREFER_LOCAL_ARCHIVE,
    skipLocalWrite: SKIP_LOCAL_ARCHIVE,
  });

  const refs = [];
  for (const item of archived) {
    const filename = `product-${productId}-${item.index + 1}.${item.ext}`;
    if (DRY_RUN) {
      console.log(`[dry-run] would upload ${filename}`);
      refs.push({ mediaId: `dry-media-${item.index}`, url: `/api/v1/media/dry-${item.index}/content` });
      continue;
    }
    const up = await uploadImage(token, item.buf, item.contentType, filename);
    refs.push(up);
    await sleep(150);
  }
  return refs;
}

async function setMasterImages(token, masterId, refs) {
  if (DRY_RUN || refs.length === 0) return;
  await api('PUT', `/api/v1/catalog/master-items/${masterId}/images`, {
    token,
    body: { images: refs.map((r) => ({ mediaId: r.mediaId, url: r.url })) },
  });
}

async function main() {
  console.log(`API: ${API_BASE}`);
  console.log(`XLSX: ${XLSX_PATH}`);
  if (!SKIP_LOCAL_ARCHIVE) console.log(`Local archive: ${LOCAL_IMAGE_ROOT}`);
  if (PREFER_LOCAL_ARCHIVE) console.log('PREFER_LOCAL_ARCHIVE — use BITImages when files exist');
  if (DRY_RUN) console.log('DRY RUN — no writes');

  const token =
    DRY_RUN && !process.env.ADMIN_TOKEN?.trim() ? '' : await login();
  const rows = await loadRows(XLSX_PATH);
  const slice = rows.slice(0, Number.isFinite(LIMIT) ? LIMIT : rows.length);
  console.log(`Rows to process: ${slice.length} / ${rows.length}`);

  let unitsList;
  if (DRY_RUN && !process.env.ADMIN_TOKEN?.trim()) {
    unitsList = [
      { id: 'e1111111-1111-4111-8111-111111111111', code: 'KG' },
      { id: 'e4444444-4444-4444-8444-444444444444', code: 'PACK' },
      { id: 'e3333333-3333-4333-8333-333333333333', code: 'LITRE' },
      { id: 'e2222222-2222-4222-8222-222222222222', code: 'PIECE' },
    ];
  } else {
    const u = await api('GET', '/api/v1/catalog/units', { token });
    unitsList = u.items || [];
  }
  const unitsByCode = new Map(unitsList.map((u) => [String(u.code).toUpperCase(), u.id]));
  const categoryCache = new Map();
  await warmCategoryCache(token, categoryCache);
  await ensureCategoriesFromRows(token, categoryCache, slice);

  let ok = 0;
  let fail = 0;

  console.log('Incremental import — only rows in this Excel are updated; nothing else is deleted.');

  for (const row of slice) {
    const productId = String(row.product_id ?? '').trim();
    const name = String(row.product_name).trim();
    const brand = String(row.brand ?? '').trim();
    const barcode = safeBarcode(productId);
    const imageUrls = parseImageUrls(row.images);
    const details = parseProductDetails(row.Product_details);
    const categoryName = row.l2_category || row.l1_category || row.l0_category;
    const mrp = Number.parseFloat(String(row.mrp ?? row.price ?? '0')) || undefined;

    console.log(`\n→ ${name} (${productId})`);

    try {
      let master =
        (barcode && (await findMasterByBarcode(token, barcode))) ||
        (await findMasterByExternalRef(token, productId)) ||
        (await findMasterByName(token, name));

      const categoryId = await ensureCategory(token, categoryCache, categoryName, row.l0_category);
      const unitCode = pickUnitCode(row.grammage, unitsByCode);
      const unitId = unitsByCode.get(unitCode);
      if (!unitId) throw new Error(`No unit id for code ${unitCode}`);

      const body = {
        categoryId,
        unitId,
        name,
        searchNames: mergeSearchNames(master?.searchNames, productId, brand),
        description: buildDescription(details, brand, row.grammage),
        mrp,
        barcode,
        hsnCode: defaultHsn(row.l0_category),
        gstPercent: 18,
        cessPercent: 0,
        priceIncludesTax: true,
        countryOfOrigin: details['Country of Origin'] === 'India' ? 'IN' : undefined,
      };

      let id = masterId(master);
      if (id) {
        console.log(`  master exists ${id}`);
        if (!DRY_RUN && !String(id).startsWith('dry-')) {
          master = await api('PATCH', `/api/v1/catalog/master-items/${id}`, { token, body });
          id = masterId(master);
        }
      } else if (DRY_RUN) {
        console.log('[dry-run] create master', name);
        master = { masterItemId: `dry-${productId}`, imageUrls: [] };
        id = masterId(master);
      } else {
        master = await api('POST', '/api/v1/catalog/master-items', { token, body });
        id = masterId(master);
        if (!id) throw new Error('create master response missing masterItemId');
        console.log(`  + master ${id}`);
      }

      const existingImages = master.imageUrls?.length ?? 0;
      if (SKIP_EXISTING && existingImages > 0) {
        console.log(`  skip images (${existingImages} already)`);
        ok++;
        continue;
      }

      if (SKIP_IMAGES) {
        ok++;
        continue;
      }
      if (imageUrls.length === 0) {
        console.log('  no image URLs in row — keeping existing catalog images');
        ok++;
        continue;
      }

      const refs = await mirrorImages(token, imageUrls, productId, row, name);
      if (!id) throw new Error('no masterItemId before set images');
      await setMasterImages(token, id, refs);
      console.log(`  ✓ ${refs.length} image(s) updated on master`);
      ok++;
    } catch (e) {
      console.error(`  ✗ ${e.message}`);
      fail++;
    }
  }

  console.log(`\nDone. ok=${ok} fail=${fail}`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});