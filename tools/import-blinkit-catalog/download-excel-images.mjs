/**
 * Archive vendor Excel image URLs to local disk only (no API).
 * Default folder: D:\LocalHyperMart\BITImages (override with LOCAL_IMAGE_ROOT).
 *
 * Env: XLSX_PATH, LOCAL_IMAGE_ROOT, LIMIT, DRY_RUN=1, PREFER_LOCAL_ARCHIVE=1
 */

import {
  DEFAULT_LOCAL_IMAGE_ROOT,
  DEFAULT_XLSX_PATH,
  archiveProductImages,
  loadRows,
  parseImageUrls,
} from './excel-catalog-common.mjs';

const DRY_RUN = process.env.DRY_RUN === '1' || process.env.DRY_RUN === 'true';
const PREFER_LOCAL = process.env.PREFER_LOCAL_ARCHIVE === '1' || process.env.PREFER_LOCAL_ARCHIVE === 'true';
const LIMIT = process.env.LIMIT ? Number.parseInt(process.env.LIMIT, 10) : Infinity;
const ROOT = process.env.LOCAL_IMAGE_ROOT || DEFAULT_LOCAL_IMAGE_ROOT;
const XLSX_PATH = process.env.XLSX_PATH || DEFAULT_XLSX_PATH;

async function main() {
  console.log(`XLSX: ${XLSX_PATH}`);
  console.log(`Local archive: ${ROOT}`);
  if (DRY_RUN) console.log('DRY RUN — no downloads');

  const rows = await loadRows(XLSX_PATH);
  const slice = rows.slice(0, Number.isFinite(LIMIT) ? LIMIT : rows.length);
  console.log(`Rows: ${slice.length} / ${rows.length}`);

  let ok = 0;
  let fail = 0;
  let skipped = 0;

  for (const row of slice) {
    const productId = String(row.product_id ?? '').trim();
    const name = String(row.product_name).trim();
    const urls = parseImageUrls(row.images);
    console.log(`\n→ ${name} (${productId})`);

    if (urls.length === 0) {
      console.log('  no image URLs in sheet');
      skipped++;
      continue;
    }

    try {
      const archived = await archiveProductImages({
        root: ROOT,
        row,
        productId,
        productName: name,
        urls,
        dryRun: DRY_RUN,
        preferLocal: PREFER_LOCAL,
      });
      const fromDisk = archived.filter((a) => a.fromDisk).length;
      const saved = archived.filter((a) => a.localPath).length;
      console.log(
        `  ✓ ${archived.length} image(s)${fromDisk ? ` (${fromDisk} from disk)` : ''}${saved ? ` → saved under category folders` : ''}`,
      );
      ok++;
    } catch (e) {
      console.error(`  ✗ ${e.message}`);
      fail++;
    }
  }

  console.log(`\nDone. ok=${ok} skipped=${skipped} fail=${fail}`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});