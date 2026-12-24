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
 *   LOCAL_ONLY=1           never download vendor CDN; skip a slot if the file is missing
 *   IMPORT_IMAGE_LIMIT=2   upload at most this many photos (QA disk uses 2)
 *   MATCH_BY_NAME=0        match barcode / ext:id only, so a shared name cannot rewrite another master
 *   RESUME=1               skip a master that already has photos
 *   RESUME_LOG=path        skip product ids that already finished in a previous import log
 *
 * Import scope (incremental — safe to re-run with a new vendor Excel):
 *   - Rows in the sheet: create or update master items; replace images when URLs are present.
 *   - Rows NOT in the sheet: never deleted; images and records are left unchanged.
 *   - Categories named in l0/l1/l2 columns: created in catalog when missing.
 */

import fs from 'node:fs';
import { openAsBlob } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_LOCAL_IMAGE_ROOT,
  DEFAULT_XLSX_PATH,
  archiveProductImages,
  parseImageUrls,
  streamRows,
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
const LOCAL_ONLY = process.env.LOCAL_ONLY === '1' || process.env.LOCAL_ONLY === 'true';
const MATCH_BY_NAME = process.env.MATCH_BY_NAME !== '0' && process.env.MATCH_BY_NAME !== 'false';
const RESUME = process.env.RESUME === '1' || process.env.RESUME === 'true';
const RESUME_LOG = process.env.RESUME_LOG || '';

const EXTERNAL_REF_PREFIX = 'ext:';

function loadDoneProductIds(logPath) {
  const done = new Set();
  if (!logPath) return done;
  for (const onePath of logPath.split(';').map((part) => part.trim()).filter(Boolean)) {
    if (!fs.existsSync(onePath)) continue;
    const buf = fs.readFileSync(onePath);
    const text =
      buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe ? buf.toString('utf16le') : buf.toString('utf8');
    let current = '';
    for (const line of text.split(/\r?\n/)) {
      const start = line.match(/→ .* \(([^)]+)\)\s*$/);
      if (start) {
        current = start[1].trim();
        continue;
      }
      if (current && line.includes('image(s) updated on master')) {
        done.add(current);
        current = '';
        continue;
      }
      if (current && line.includes('✗')) current = '';
    }
  }
  return done;
}

/** API uses masterItemId; some clients use id. */
function masterId(row) {
  if (!row) return null;
  return row.masterItemId || row.id || row.master_item_id || null;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

let activeToken = '';
let tokenIssuedAt = 0;

function isTransientFailure(error, status) {
  if (status === 502 || status === 503 || status === 504 || status === 429) return true;
  const msg = String(error?.message || error || '');
  const code = String(error?.code || error?.cause?.code || '');
  return /fetch failed|network|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|socket|UND_ERR/i.test(
    `${msg} ${code}`,
  );
}

async function api(method, apiPath, { token, body, formData } = {}) {
  const headers = { Accept: 'application/json' };
  const bearer = token || activeToken;
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  let payload;
  if (formData) {
    payload = formData;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let res;
  let json = {};
  let lastError;
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      res = await fetch(`${API_BASE}${apiPath}`, { method, headers, body: payload });
      json = await res.json().catch(() => ({}));
      lastError = null;
      if (formData || !isTransientFailure(null, res.status) || attempt === 6) break;
    } catch (error) {
      lastError = error;
      if (formData || !isTransientFailure(error) || attempt === 6) throw error;
    }
    const waitMs = Math.min(30000, 1000 * 2 ** (attempt - 1));
    console.log(`  retry ${method} ${apiPath} in ${waitMs}ms (attempt ${attempt}/6)`);
    await sleep(waitMs);
  }
  if (lastError) throw lastError;
  if (res.status === 401 && bearer && !apiPath.startsWith('/api/v1/auth/')) {
    const err = new Error(`${method} ${apiPath}: unauthorized`);
    err.code = 'UNAUTHORIZED';
    throw err;
  }
  if (!res.ok || json.success === false) {
    const msg = json.message || json.error || res.statusText || `HTTP ${res.status}`;
    const err = new Error(`${method} ${apiPath}: ${msg}`);
    if (isTransientFailure(err, res.status)) err.code = 'TRANSIENT';
    throw err;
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

function rememberMaster(index, item) {
  if (!index || !item) return;
  const id = masterId(item);
  if (!id) return;
  item = {
    masterItemId: id,
    barcode: item.barcode,
    searchNames: item.searchNames,
    name: item.name,
    categoryId: item.categoryId,
    imageUrls: Array.isArray(item.imageUrls) ? item.imageUrls.slice(0, 2) : [],
  };
  if (item.barcode) index.byBarcode.set(String(item.barcode), item);
  const names = String(item.searchNames ?? '');
  for (const part of names.split(',')) {
    const tag = part.trim().toLowerCase();
    if (tag.startsWith(EXTERNAL_REF_PREFIX)) index.byExt.set(tag, item);
  }
  const key = normName(item.name);
  if (key && !index.byName.has(key)) index.byName.set(key, item);
}

async function loadMasterIndex(token) {
  const index = { byBarcode: new Map(), byExt: new Map(), byName: new Map() };
  if (!token) return index;
  let page = 0;
  let totalPages = 1;
  while (page < totalPages) {
    const data = await api('GET', `/api/v1/catalog/master-items?page=${page}&size=200`, { token });
    totalPages = data.totalPages || 1;
    for (const item of data.items || []) rememberMaster(index, item);
    page += 1;
  }
  console.log(
    `Loaded ${index.byBarcode.size} barcodes and ${index.byExt.size} external refs from the current catalog`,
  );
  return index;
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
  const parentName = String(l0 ?? '').trim();
  const wantsParent =
    parentName &&
    parentName.toUpperCase() !== 'N/A' &&
    normName(parentName) !== key;
  let parentId = null;
  if (wantsParent) {
    parentId = await ensureCategory(token, categoryCache, parentName, parentName);
  }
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
    if (parentId && !hit.parentId) {
      await api('PATCH', `/api/v1/catalog/categories/${hit.id}`, {
        token,
        body: {
          name: hit.name,
          description: hit.description || undefined,
          parentId,
          applyParent: true,
        },
      });
      console.log(`  ~ category "${name}" under "${parentName}"`);
    }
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
    body: {
      name,
      description: l0 ? `External catalog import · ${l0}` : 'External catalog import',
      parentId: parentId || undefined,
    },
  });
  // Keep new catalog buckets off the live town shop until a shop lists them.
  await api('PATCH', `/api/v1/catalog/categories/${created.id}/visibility`, {
    token,
    body: { paused: true },
  });
  categoryCache.set(key, created.id);
  console.log(`  + category "${name}"${parentName && wantsParent ? ` under "${parentName}"` : ''}`);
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

async function uploadImage(token, buf, contentType, filename, localPath) {
  const blobPath =
    localPath && process.platform === 'win32' && !localPath.startsWith('\\\\?\\')
      ? `\\\\?\\${path.resolve(localPath)}`
      : localPath;
  let lastError;
  for (let attempt = 1; attempt <= 4; attempt++) {
    const form = new FormData();
    const file = blobPath ? await openAsBlob(blobPath, { type: contentType }) : new Blob([buf], { type: contentType });
    form.append('file', file, filename);
    form.append('context', 'CATALOG_PRODUCT');
    try {
      const data = await api('POST', '/api/v1/media/upload', { token, formData: form });
      const mediaId = data.mediaId || data.id;
      const url = data.url || data.publicUrl;
      if (!mediaId || !url) throw new Error('upload response missing mediaId/url');
      return { mediaId, url };
    } catch (error) {
      lastError = error;
      if (!isTransientFailure(error) || attempt === 4) throw error;
      const waitMs = Math.min(30000, 2000 * attempt);
      console.log(`  retry upload ${filename} in ${waitMs}ms (attempt ${attempt}/4)`);
      await sleep(waitMs);
    }
  }
  throw lastError;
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
    preferLocal: PREFER_LOCAL_ARCHIVE || LOCAL_ONLY,
    skipLocalWrite: SKIP_LOCAL_ARCHIVE || LOCAL_ONLY,
    localOnly: LOCAL_ONLY,
  });

  const refs = [];
  for (const item of archived) {
    const filename = `product-${productId}-${item.index + 1}.${item.ext}`;
    if (DRY_RUN) {
      console.log(`[dry-run] would upload ${filename}`);
      refs.push({ mediaId: `dry-media-${item.index}`, url: `/api/v1/media/dry-${item.index}/content` });
      item.buf = null;
      continue;
    }
    const up = await uploadImage(token, item.buf, item.contentType, filename, item.localPath);
    item.buf = null;
    refs.push(up);
    await sleep(Number.parseInt(process.env.UPLOAD_GAP_MS || '40', 10) || 0);
  }
  archived.length = 0;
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
  if (PREFER_LOCAL_ARCHIVE) console.log('PREFER_LOCAL_ARCHIVE — use local archive when files exist');
  if (LOCAL_ONLY) console.log('LOCAL_ONLY — vendor CDN downloads are off');
  if (!MATCH_BY_NAME) console.log('MATCH_BY_NAME=0 — barcode and ext:id only');
  if (DRY_RUN) console.log('DRY RUN — no writes');

  let token =
    DRY_RUN && !process.env.ADMIN_TOKEN?.trim() ? '' : await login();
  activeToken = token;
  tokenIssuedAt = Date.now();

  async function refreshTokenIfNeeded() {
    if (!token || process.env.ADMIN_TOKEN?.trim()) return token;
    if (Date.now() - tokenIssuedAt < 40 * 60 * 1000) return token;
    token = await login();
    activeToken = token;
    tokenIssuedAt = Date.now();
    console.log('Admin session refreshed');
    return token;
  }
  const doneIds = loadDoneProductIds(RESUME_LOG);
  if (doneIds.size > 0) console.log(`Resume log: skipping ${doneIds.size} products already finished`);
  const categoryRows = [];
  let totalRows = 0;
  if (!RESUME_LOG) {
    for await (const row of streamRows(XLSX_PATH)) {
      totalRows += 1;
      categoryRows.push({
        l0_category: row.l0_category,
        l1_category: row.l1_category,
        l2_category: row.l2_category,
      });
      if (Number.isFinite(LIMIT) && totalRows >= LIMIT) break;
    }
    console.log(`Rows to process: ${totalRows}`);
  } else {
    console.log('Resume: skipping the category pre-scan; missing categories are created per product');
  }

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
  if (categoryRows.length > 0) await ensureCategoriesFromRows(token, categoryCache, categoryRows);
  categoryRows.length = 0;
  const masterIndex = await loadMasterIndex(token);

  let ok = 0;
  let fail = 0;
  let consecutiveTransientFails = 0;
  let authRetriedIndex = -1;

  console.log('Incremental import — only rows in this Excel are updated; nothing else is deleted.');

  let rowIndex = 0;
  for await (const row of streamRows(XLSX_PATH)) {
    if (Number.isFinite(LIMIT) && rowIndex >= LIMIT) break;
    rowIndex += 1;
    const productId = String(row.product_id ?? '').trim();
    if (doneIds.has(productId)) {
      ok++;
      if (ok % 500 === 0) console.log(`progress ok=${ok} fail=${fail} skipped-done`);
      continue;
    }
    const name = String(row.product_name).trim().slice(0, 200);
    const brand = String(row.brand ?? '').trim();
    const barcode = safeBarcode(productId);
    const imageUrls = parseImageUrls(row.images);
    const details = parseProductDetails(row.Product_details);
    const categoryName = [row.l2_category, row.l1_category, row.l0_category]
      .map((v) => String(v ?? '').trim())
      .find((v) => v && v.toUpperCase() !== 'N/A');
    const mrp = Number.parseFloat(String(row.mrp ?? row.price ?? '0')) || undefined;

    console.log(`\n→ ${name} (${productId})`);

    let attempts = 0;
    while (attempts < 2) {
    attempts += 1;
    try {
      token = await refreshTokenIfNeeded();
      let master =
        (barcode && masterIndex.byBarcode.get(barcode)) ||
        masterIndex.byExt.get(externalRefTag(productId).toLowerCase()) ||
        (MATCH_BY_NAME ? masterIndex.byName.get(normName(name)) : null) ||
        (MATCH_BY_NAME && barcode ? await findMasterByBarcode(token, barcode) : null) ||
        (MATCH_BY_NAME ? await findMasterByExternalRef(token, productId) : null) ||
        (MATCH_BY_NAME ? await findMasterByName(token, name) : null);

      const categoryId = master?.categoryId
        ? master.categoryId
        : await ensureCategory(token, categoryCache, categoryName, row.l0_category);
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
          rememberMaster(masterIndex, master);
        }
      } else if (DRY_RUN) {
        console.log('[dry-run] create master', name);
        master = { masterItemId: `dry-${productId}`, imageUrls: [] };
        id = masterId(master);
      } else {
        master = await api('POST', '/api/v1/catalog/master-items', { token, body });
        id = masterId(master);
        if (!id) throw new Error('create master response missing masterItemId');
        rememberMaster(masterIndex, { ...master, barcode, searchNames: body.searchNames, name });
        console.log(`  + master ${id}`);
      }

      const existingImages = master.imageUrls?.length ?? 0;
      if ((SKIP_EXISTING || RESUME) && existingImages > 0) {
        console.log(`  skip images (${existingImages} already)`);
        ok++;
        consecutiveTransientFails = 0;
        break;
      }

      if (SKIP_IMAGES) {
        ok++;
        consecutiveTransientFails = 0;
        break;
      }
      if (imageUrls.length === 0) {
        console.log('  no image URLs in row — keeping existing catalog images');
        ok++;
        consecutiveTransientFails = 0;
        break;
      }

      const refs = await mirrorImages(token, imageUrls, productId, row, name);
      if (!id) throw new Error('no masterItemId before set images');
      if (refs.length === 0) {
        console.log('  no local images — keeping existing catalog images');
        ok++;
        consecutiveTransientFails = 0;
        break;
      }
      await setMasterImages(token, id, refs);
      console.log(`  ✓ ${refs.length} image(s) updated on master`);
      ok++;
      consecutiveTransientFails = 0;
      break;
    } catch (e) {
      if (e.code === 'UNAUTHORIZED' && attempts === 1 && !process.env.ADMIN_TOKEN?.trim()) {
        try {
          token = await login();
          activeToken = token;
          tokenIssuedAt = Date.now();
          console.log('Admin session refreshed after unauthorized response');
          continue;
        } catch (loginError) {
          console.error(`  ✗ ${loginError.message}`);
          fail++;
          break;
        }
      }
      console.error(`  ✗ ${e.message}`);
      fail++;
      if (isTransientFailure(e) || e.code === 'TRANSIENT') {
        consecutiveTransientFails++;
        if (consecutiveTransientFails >= 8) {
          console.error(
            `Stopping after ${consecutiveTransientFails} consecutive network failures so the remaining products can resume later.`,
          );
          console.log(`\nDone. ok=${ok} fail=${fail}`);
          process.exit(1);
        }
      } else {
        consecutiveTransientFails = 0;
      }
      break;
    }
    }
    if ((ok + fail) % 50 === 0) {
      if (global.gc) global.gc();
      const mem = process.memoryUsage();
      console.log(
        `progress ok=${ok} fail=${fail} rssMb=${Math.round(mem.rss / 1024 / 1024)} heapMb=${Math.round(mem.heapUsed / 1024 / 1024)}`,
      );
    }
  }

  console.log(`\nDone. ok=${ok} fail=${fail}`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});