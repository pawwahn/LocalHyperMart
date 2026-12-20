/**
 * Save the full vendor workbook locally.
 * Categories → F:\BIT-Main_Prod_images\Categories
 * Items      → F:\BIT-Main_Prod_images\Items
 *
 * Item photos are saved in image order: every product's first photo, then
 * every second photo, and so on. Stops while the destination drive still has
 * MIN_FREE_GB free. D: is left unused because the codebase is on that drive.
 * Re-run skips files already on disk.
 *
 * Env: XLSX_PATH, DEST_ROOT, CONCURRENCY, MIN_FREE_GB
 */

import ExcelJS from 'exceljs';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { sanitizePathSegment } from './excel-catalog-common.mjs';

const XLSX_PATH =
  process.env.XLSX_PATH ||
  'C:\\Users\\Pavan Kumar Kota\\Downloads\\act_ysssva_4441_blinkit_pdp_full.xlsx';
const DEST_ROOT = process.env.DEST_ROOT || 'F:\\BIT-Main_Prod_images';
const CATEGORY_ROOT = path.join(DEST_ROOT, 'Categories');
const ITEM_ROOT = path.join(DEST_ROOT, 'Items');
const PLAN_PATH = path.join(DEST_ROOT, '_item-plan.jsonl');
const PROGRESS_PATH = path.join(DEST_ROOT, '_progress.json');
const FAILURES_PATH = path.join(DEST_ROOT, '_failures.jsonl');
const CATEGORY_INDEX = path.join(CATEGORY_ROOT, '_index.json');
const CONCURRENCY = Number.parseInt(process.env.CONCURRENCY || '20', 10);
const MIN_FREE_BYTES = Number.parseFloat(process.env.MIN_FREE_GB || '25') * 1024 ** 3;
const MAX_IMAGES = process.env.MAX_IMAGES ? Number.parseInt(process.env.MAX_IMAGES, 10) : Infinity;
const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'gif'];

const progress = {
  startedAt: new Date().toISOString(),
  phase: 'read',
  xlsx: XLSX_PATH,
  dest: DEST_ROOT,
  categories: { total: 0, saved: 0, skipped: 0, failed: 0 },
  items: {
    products: 0,
    productsWithoutImages: 0,
    plannedImages: 0,
    maxIndex: 0,
    pass: 0,
    saved: 0,
    skipped: 0,
    failed: 0,
  },
  freeGb: null,
  stopReason: '',
  updatedAt: new Date().toISOString(),
};

let stopReason = '';
let lastFreeCheck = 0;
let lastFree = 0;
let failureStream;

function text(value) {
  if (value == null) return '';
  if (typeof value === 'object') {
    if (value.text) return String(value.text).trim();
    if (value.result != null) return String(value.result).trim();
    if (value.hyperlink) return String(value.hyperlink).trim();
  }
  return String(value).trim();
}

function segment(value, fallback, max) {
  return sanitizePathSegment(value, fallback).slice(0, max);
}

function lp(filePath) {
  const full = path.resolve(filePath);
  if (process.platform === 'win32' && full.length >= 240) return `\\\\?\\${full}`;
  return full;
}

function imageKind(buf) {
  if (!buf || buf.length < 32) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { ext: 'png' };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg' };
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
    return { ext: 'webp' };
  }
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return { ext: 'gif' };
  return null;
}

function existingImage(dir, base) {
  for (const ext of IMAGE_EXTS) {
    const filePath = path.join(dir, `${base}.${ext}`);
    if (fs.existsSync(lp(filePath))) {
      const size = fs.statSync(lp(filePath)).size;
      if (size > 32) return filePath;
    }
  }
  return null;
}

function volumeRoot() {
  return path.parse(path.resolve(DEST_ROOT)).root;
}

function freeBytes() {
  const now = Date.now();
  if (now - lastFreeCheck < 2000) return lastFree;
  const stat = fs.statfsSync(volumeRoot());
  lastFree = stat.bavail * stat.bsize;
  lastFreeCheck = now;
  progress.freeGb = Math.round((lastFree / 1024 ** 3) * 10) / 10;
  return lastFree;
}

function diskOk() {
  if (stopReason) return false;
  if (freeBytes() < MIN_FREE_BYTES) {
    stopReason = `stopped with ${progress.freeGb} GB free on ${volumeRoot()}`;
    progress.stopReason = stopReason;
    return false;
  }
  return true;
}

function writeProgress() {
  progress.updatedAt = new Date().toISOString();
  progress.freeGb = Math.round((freeBytes() / 1024 ** 3) * 10) / 10;
  const tmp = `${PROGRESS_PATH}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(progress, null, 2)}\n`);
  fs.renameSync(tmp, PROGRESS_PATH);
}

function recordFailure(entry) {
  failureStream.write(`${JSON.stringify({ ...entry, at: new Date().toISOString() })}\n`);
}

function writeLine(stream, line) {
  if (stream.write(line)) return Promise.resolve();
  return new Promise((resolve) => stream.once('drain', resolve));
}

function allImageUrls(raw) {
  const value = text(raw);
  if (!value || value.toUpperCase() === 'N/A' || !value.startsWith('[')) return [];
  try {
    const arr = JSON.parse(value);
    if (!Array.isArray(arr)) return [];
    return arr.filter((url) => typeof url === 'string' && /^https?:\/\//i.test(url));
  } catch {
    return [];
  }
}

async function fetchImage(url) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'KoyaKart-Catalog-Image-Archive/1.0',
          Accept: 'image/*',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(45000),
      });
      if (res.status === 404 || res.status === 410) {
        throw Object.assign(new Error(`HTTP ${res.status}`), { permanent: true });
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      const kind = imageKind(buf);
      if (!kind) throw Object.assign(new Error(`not an image (${buf.length} bytes)`), { permanent: true });
      return { buf, ext: kind.ext };
    } catch (error) {
      lastError = error;
      if (error.permanent) break;
      await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    }
  }
  throw lastError;
}

async function saveImage(dir, base, url) {
  const already = existingImage(dir, base);
  if (already) return { status: 'skipped', filePath: already };
  if (!diskOk()) return { status: 'stopped' };
  const image = await fetchImage(url);
  if (!diskOk()) return { status: 'stopped' };
  fs.mkdirSync(lp(dir), { recursive: true });
  const filePath = path.join(dir, `${base}.${image.ext}`);
  const partial = `${filePath}.partial`;
  fs.writeFileSync(lp(partial), image.buf);
  fs.renameSync(lp(partial), lp(filePath));
  return { status: 'saved', filePath };
}

async function mapPool(jobs, worker) {
  let cursor = 0;
  async function run() {
    while (!stopReason) {
      const index = cursor++;
      if (index >= jobs.length) return;
      await worker(jobs[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, CONCURRENCY) }, () => run()));
}

async function readWorkbook() {
  const categories = [];
  const usedCategoryFiles = new Set();
  const plan = fs.createWriteStream(PLAN_PATH, { flags: 'w' });
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(XLSX_PATH, {
    entries: 'emit',
    sharedStrings: 'cache',
    styles: 'ignore',
    hyperlinks: 'ignore',
    worksheets: 'emit',
  });

  for await (const worksheet of reader) {
    if (worksheet.name === 'PDP') {
      let headers = [];
      for await (const row of worksheet) {
        if (row.number === 1) {
          row.eachCell({ includeEmpty: true }, (cell, col) => {
            headers[col] = text(cell.value);
          });
          continue;
        }
        const obj = {};
        row.eachCell({ includeEmpty: false }, (cell, col) => {
          const key = headers[col];
          if (key) obj[key] = cell.value;
        });
        const productName = text(obj.product_name);
        if (!productName) continue;
        progress.items.products++;
        const urls = allImageUrls(obj.images);
        if (urls.length === 0) {
          progress.items.productsWithoutImages++;
          continue;
        }
        const productId = text(obj.product_id) || 'no-id';
        const dir = path.join(
          ITEM_ROOT,
          segment(obj.l0_category, 'Uncategorized', 40),
          segment(text(obj.l1_category) || text(obj.l0_category), 'General', 40),
          segment(text(obj.l2_category) || text(obj.l1_category) || text(obj.l0_category), 'Items', 40),
          `${segment(productId, 'no-id', 24)}_${segment(productName, 'product', 40)}`,
        );
        const meta = {
          productId,
          productName,
          brand: text(obj.brand),
          grammage: text(obj.grammage),
          l0Category: text(obj.l0_category),
          l1Category: text(obj.l1_category),
          l2Category: text(obj.l2_category),
          price: text(obj.price),
          mrp: text(obj.mrp),
          inventory: text(obj.inventory),
          availability: text(obj.availability),
        };
        for (let index = 0; index < urls.length; index++) {
          await writeLine(
            plan,
            `${JSON.stringify({ dir, index, url: urls[index], meta: index === 0 ? meta : undefined })}\n`,
          );
          progress.items.plannedImages++;
          if (index > progress.items.maxIndex) progress.items.maxIndex = index;
        }
        if (progress.items.products % 5000 === 0) {
          process.stdout.write(`read ${progress.items.products} products\n`);
          writeProgress();
        }
      }
      continue;
    }

    if (worksheet.name !== 'Category Images') continue;
    let headers = [];
    for await (const row of worksheet) {
      const cells = [];
      row.eachCell({ includeEmpty: true }, (cell, col) => {
        cells[col] = text(cell.value);
      });
      if (row.number === 1) {
        headers = cells;
        continue;
      }
      const record = {};
      headers.forEach((key, col) => {
        if (key) record[key] = cells[col] || '';
      });
      const category = record['Category Name'];
      const subcategory = record['Sub_Category Name'];
      const url = record['Category Image URL'];
      if (!category || !subcategory || !/^https?:\/\//i.test(url)) continue;
      const parent = segment(category, 'Category', 60);
      let base = segment(subcategory, 'image', 80);
      let key = `${parent}\\${base}`.toLowerCase();
      let n = 2;
      while (usedCategoryFiles.has(key)) {
        base = `${segment(subcategory, 'image', 70)} (${n})`;
        key = `${parent}\\${base}`.toLowerCase();
        n++;
      }
      usedCategoryFiles.add(key);
      categories.push({
        category,
        subcategory,
        url,
        dir: path.join(CATEGORY_ROOT, parent),
        base,
      });
    }
  }

  await new Promise((resolve, reject) => {
    plan.end(() => resolve());
    plan.on('error', reject);
  });
  progress.categories.total = categories.length;
  writeProgress();
  return categories;
}

async function archiveCategories(categories) {
  progress.phase = 'categories';
  writeProgress();
  const index = [];
  let sinceWrite = 0;
  await mapPool(categories, async (job) => {
    try {
      const result = await saveImage(job.dir, job.base, job.url);
      if (result.status === 'saved') progress.categories.saved++;
      else if (result.status === 'skipped') progress.categories.skipped++;
      else return;
      index.push({
        category: job.category,
        subcategory: job.subcategory,
        file: path.relative(DEST_ROOT, result.filePath),
      });
    } catch (error) {
      progress.categories.failed++;
      recordFailure({
        kind: 'category',
        category: job.category,
        subcategory: job.subcategory,
        error: error.message,
      });
    }
    sinceWrite++;
    if (sinceWrite >= 25) {
      sinceWrite = 0;
      writeProgress();
      process.stdout.write(
        `categories saved=${progress.categories.saved} skipped=${progress.categories.skipped} failed=${progress.categories.failed}\n`,
      );
    }
  });
  fs.mkdirSync(CATEGORY_ROOT, { recursive: true });
  fs.writeFileSync(
    CATEGORY_INDEX,
    `${JSON.stringify({ archivedAt: new Date().toISOString(), count: index.length, categories: index }, null, 2)}\n`,
  );
  writeProgress();
}

async function archiveItems() {
  progress.phase = 'items';
  writeProgress();
  const lastIndex = Math.min(
    progress.items.maxIndex,
    Number.isFinite(MAX_IMAGES) ? Math.max(0, MAX_IMAGES - 1) : progress.items.maxIndex,
  );
  for (let imageIndex = 0; imageIndex <= lastIndex && !stopReason; imageIndex++) {
    progress.items.pass = imageIndex + 1;
    const jobs = [];
    const lines = readline.createInterface({
      input: fs.createReadStream(PLAN_PATH, { encoding: 'utf8' }),
      crlfDelay: Infinity,
    });
    for await (const line of lines) {
      if (!line) continue;
      const job = JSON.parse(line);
      if (job.index === imageIndex) jobs.push(job);
    }
    process.stdout.write(`item image ${imageIndex + 1}: ${jobs.length} files\n`);
    let sinceWrite = 0;
    await mapPool(jobs, async (job) => {
      try {
        const result = await saveImage(job.dir, String(job.index + 1), job.url);
        if (result.status === 'saved') progress.items.saved++;
        else if (result.status === 'skipped') progress.items.skipped++;
        if (job.meta && (result.status === 'saved' || result.status === 'skipped')) {
          const manifestPath = path.join(job.dir, 'manifest.json');
          if (result.status === 'saved' || !fs.existsSync(lp(manifestPath))) {
            fs.mkdirSync(lp(job.dir), { recursive: true });
            fs.writeFileSync(
              lp(manifestPath),
              `${JSON.stringify({ ...job.meta, archivedAt: new Date().toISOString() }, null, 2)}\n`,
            );
          }
        }
      } catch (error) {
        progress.items.failed++;
        recordFailure({
          kind: 'item',
          productId: job.meta?.productId,
          dir: job.dir,
          index: job.index,
          error: error.message,
        });
      }
      sinceWrite++;
      if (sinceWrite >= 200) {
        sinceWrite = 0;
        writeProgress();
        process.stdout.write(
          `items saved=${progress.items.saved} skipped=${progress.items.skipped} failed=${progress.items.failed} freeGb=${progress.freeGb}\n`,
        );
      }
    });
    writeProgress();
    if (stopReason) break;
  }
}

async function main() {
  if (!fs.existsSync(XLSX_PATH)) throw new Error(`Workbook not found: ${XLSX_PATH}`);
  fs.mkdirSync(DEST_ROOT, { recursive: true });
  fs.mkdirSync(CATEGORY_ROOT, { recursive: true });
  fs.mkdirSync(ITEM_ROOT, { recursive: true });
  failureStream = fs.createWriteStream(FAILURES_PATH, { flags: 'w' });
  process.stdout.write(`Reading ${XLSX_PATH}\n`);
  const categories = await readWorkbook();
  if (categories.length === 0) throw new Error('Category Images sheet was empty or missing');
  process.stdout.write(
    `Products ${progress.items.products}, item images ${progress.items.plannedImages}, categories ${categories.length}\n`,
  );
  await archiveCategories(categories);
  process.stdout.write(
    `Categories done. saved=${progress.categories.saved} skipped=${progress.categories.skipped} failed=${progress.categories.failed}\n`,
  );
  await archiveItems();
  progress.phase = stopReason ? 'stopped' : 'done';
  progress.stopReason = stopReason;
  writeProgress();
  failureStream.end();
  process.stdout.write(
    `Finished phase=${progress.phase} items saved=${progress.items.saved} skipped=${progress.items.skipped} failed=${progress.items.failed} ${stopReason}\n`,
  );
}

main().catch((error) => {
  progress.phase = 'error';
  progress.stopReason = error.message;
  try {
    writeProgress();
  } catch {
    // progress file is best-effort once the process is failing
  }
  console.error(error);
  process.exitCode = 1;
});
