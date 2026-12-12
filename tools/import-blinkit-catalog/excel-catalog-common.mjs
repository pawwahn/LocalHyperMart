import ExcelJS from 'exceljs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const DEFAULT_XLSX_PATH =
  process.env.XLSX_PATH ||
  path.resolve(__dirname, '../../../Documents/Blinkit_Platform_Sample_File.xlsx');

export const DEFAULT_LOCAL_IMAGE_ROOT =
  process.env.LOCAL_IMAGE_ROOT ||
  (process.platform === 'win32'
    ? 'D:\\LocalHyperMart\\BITImages'
    : path.resolve(__dirname, '../../../BITImages'));

const INVALID_PATH_CHARS = /[<>:"/\\|?*\x00-\x1f]/g;

export function sanitizePathSegment(value, fallback = 'Unknown') {
  const trimmed = String(value ?? '')
    .trim()
    .replace(INVALID_PATH_CHARS, '')
    .replace(/\s+/g, ' ')
    .replace(/\.+$/g, '');
  const segment = trimmed.slice(0, 120);
  return segment || fallback;
}

/** Folder: {root}/{l0}/{l1}/{l2}/{productId}_{shortName}/ */
export function productImageDir(root, row, productId, productName) {
  const l0 = sanitizePathSegment(row.l0_category, 'Uncategorized');
  const l1 = sanitizePathSegment(row.l1_category || row.l0_category, 'General');
  const l2 = sanitizePathSegment(
    row.l2_category || row.l1_category || row.l0_category,
    'Items',
  );
  const id = sanitizePathSegment(productId, 'no-id');
  const shortName = sanitizePathSegment(productName, 'product').slice(0, 80);
  return path.join(root, l0, l1, l2, `${id}_${shortName}`);
}

/** Grocery SKU photos — keep in sync with CatalogImageLimits.MAX_PRODUCT_IMAGES. */
export const MAX_PRODUCT_IMAGES = 10;

export function parseImageUrls(cell) {
  if (cell == null || cell === 'N/A') return [];
  const raw = String(cell).trim();
  if (!raw.startsWith('[')) return [];
  try {
    const arr = JSON.parse(raw);
    const urls = arr.filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u));
    if (urls.length > MAX_PRODUCT_IMAGES) {
      console.warn(`  truncated images ${urls.length} → ${MAX_PRODUCT_IMAGES}`);
    }
    return urls.slice(0, MAX_PRODUCT_IMAGES);
  } catch {
    return [];
  }
}

export async function loadRows(xlsxPath = DEFAULT_XLSX_PATH) {
  if (!fs.existsSync(xlsxPath)) {
    throw new Error(`XLSX not found: ${xlsxPath}`);
  }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(xlsxPath);
  const sheet = wb.worksheets[0];
  const headers = [];
  sheet.getRow(1).eachCell({ includeEmpty: true }, (cell, col) => {
    headers[col] = String(cell.value ?? '').trim();
  });
  const rows = [];
  for (let r = 2; r <= sheet.rowCount; r++) {
    const obj = {};
    sheet.getRow(r).eachCell({ includeEmpty: true }, (cell, col) => {
      const key = headers[col];
      if (key) obj[key] = cell.value;
    });
    if (obj.product_name) rows.push(obj);
  }
  return rows;
}

/** Trust file magic bytes over CDN Content-Type (vendor often serves JPEG as image/png). */
export function sniffImageType(buf) {
  if (!buf || buf.length < 3) {
    return { contentType: 'image/jpeg', ext: 'jpg' };
  }
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { contentType: 'image/png', ext: 'png' };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { contentType: 'image/jpeg', ext: 'jpg' };
  }
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return { contentType: 'image/webp', ext: 'webp' };
  }
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) {
    return { contentType: 'image/gif', ext: 'gif' };
  }
  return { contentType: 'image/jpeg', ext: 'jpg' };
}

export async function downloadImage(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'KoyaKart-Catalog-Image-Archive/1.0',
      Accept: 'image/*',
    },
    redirect: 'follow',
  });
  if (!res.ok) throw new Error(`download ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const sniffed = sniffImageType(buf);
  return { buf, contentType: sniffed.contentType, ext: sniffed.ext };
}

function findExistingImageFile(dir, index) {
  if (!fs.existsSync(dir)) return null;
  for (const ext of ['jpg', 'jpeg', 'png', 'webp', 'gif']) {
    const p = path.join(dir, `${index + 1}.${ext}`);
    if (fs.existsSync(p)) return { path: p, ext, buf: fs.readFileSync(p) };
  }
  return null;
}

function contentTypeForExt(ext) {
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  return 'image/jpeg';
}

export function writeProductManifest(dir, row, productId, productName) {
  const manifest = {
    productId,
    productName,
    brand: row.brand != null ? String(row.brand).trim() : '',
    grammage: row.grammage != null ? String(row.grammage).trim() : '',
    l0Category: row.l0_category != null ? String(row.l0_category).trim() : '',
    l1Category: row.l1_category != null ? String(row.l1_category).trim() : '',
    l2Category: row.l2_category != null ? String(row.l2_category).trim() : '',
    archivedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

/**
 * Download (or read from disk) up to MAX_PRODUCT_IMAGES into LOCAL_IMAGE_ROOT category tree.
 * Does not log vendor CDN URLs.
 */
export async function archiveProductImages({
  root,
  row,
  productId,
  productName,
  urls,
  dryRun = false,
  preferLocal = false,
  skipLocalWrite = false,
}) {
  const dir = productImageDir(root, row, productId, productName);
  const results = [];

  for (let i = 0; i < urls.length; i++) {
    let buf;
    let ext;
    let contentType;

    if (preferLocal) {
      const existing = findExistingImageFile(dir, i);
      if (existing) {
        buf = existing.buf;
        const sniffed = sniffImageType(buf);
        ext = sniffed.ext;
        contentType = sniffed.contentType;
        results.push({ index: i, buf, contentType, ext, localPath: existing.path, fromDisk: true });
        continue;
      }
    }

    if (dryRun) {
      console.log(`[dry-run] would fetch image ${i + 1}/${urls.length} → ${dir}`);
      results.push({ index: i, buf: Buffer.alloc(0), contentType: 'image/jpeg', ext: 'jpg', dryRun: true });
      continue;
    }

    const downloaded = await downloadImage(urls[i]);
    buf = downloaded.buf;
    ext = downloaded.ext;
    contentType = downloaded.contentType;

    let localPath = null;
    if (!skipLocalWrite) {
      fs.mkdirSync(dir, { recursive: true });
      localPath = path.join(dir, `${i + 1}.${ext}`);
      fs.writeFileSync(localPath, buf);
      if (i === 0) {
        writeProductManifest(dir, row, productId, productName);
      }
    }

    results.push({ index: i, buf, contentType, ext, localPath, fromDisk: false });
  }

  return results;
}