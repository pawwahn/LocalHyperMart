import { listMasterItemsPage, type CategoryVm, type MasterItemVm } from '../api/catalogApi';

function escCsv(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  downloadBlob(filename, blob);
}

const EXPORT_PAGE_SIZE = 500;

export async function fetchAllMasterItemsForExport(
  token: string,
  opts: Parameters<typeof listMasterItemsPage>[1],
): Promise<MasterItemVm[]> {
  const first = await listMasterItemsPage(token, { ...opts, page: 0, size: EXPORT_PAGE_SIZE });
  const rows = [...first.items];
  const pages = Math.min(first.totalPages, 400);
  for (let page = 1; page < pages; page++) {
    const next = await listMasterItemsPage(token, { ...opts, page, size: EXPORT_PAGE_SIZE });
    rows.push(...next.items);
  }
  return rows;
}

export function masterItemsToCsv(items: MasterItemVm[], categories: CategoryVm[]): string {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const header = [
    'Product code',
    'Name',
    'Search names',
    'Category line',
    'Category',
    'Sub-category',
    'Unit',
    'MRP',
    'HSN',
    'GST %',
    'Cess %',
    'Tax inclusive',
    'Barcode',
    'Country',
    'Status',
    'Images',
  ];
  const lines = [header.map(escCsv).join(',')];
  for (const i of items) {
    const sub = i.parentCategoryId ? i.categoryName : '';
    const parent = i.parentCategoryName ?? (i.parentCategoryId ? '' : i.categoryName);
    const leaf = catById.get(i.categoryId ?? '');
    const lineName = leaf?.categoryLineName ?? '';
    lines.push(
      [
        i.productCode?.trim() || '',
        i.name,
        i.searchNames?.trim() || '',
        lineName,
        parent ?? '',
        sub ?? '',
        i.unitName ?? '',
        i.mrp != null ? String(i.mrp) : '',
        i.hsnCode ?? '',
        i.gstPercent != null ? String(i.gstPercent) : '',
        i.cessPercent != null ? String(i.cessPercent) : '',
        i.priceIncludesTax === false ? 'no' : 'yes',
        i.barcode ?? '',
        i.countryOfOrigin ?? '',
        i.status,
        String(i.imageUrls?.length ?? 0),
      ]
        .map((v) => escCsv(String(v)))
        .join(','),
    );
  }
  return lines.join('\r\n');
}

export function categoriesToCsv(rows: CategoryVm[], mode: 'categories' | 'subcategories'): string {
  if (mode === 'subcategories') {
    const header = ['Name', 'Category', 'Category line', 'Description', 'Items', 'Status'];
    const lines = [header.map(escCsv).join(',')];
    for (const c of rows) {
      lines.push(
        [
          c.name,
          c.parentName ?? '',
          c.categoryLineName ?? '',
          c.description ?? '',
          String(c.itemCount ?? 0),
          c.status ?? 'ACTIVE',
        ]
          .map((v) => escCsv(String(v)))
          .join(','),
      );
    }
    return lines.join('\r\n');
  }
  const header = ['Name', 'Category line', 'Description', 'Items', 'Status'];
  const lines = [header.map(escCsv).join(',')];
  for (const c of rows) {
    lines.push(
      [
        c.name,
        c.categoryLineName ?? '',
        c.description ?? '',
        String(c.itemCount ?? 0),
        c.status ?? 'ACTIVE',
      ]
        .map((v) => escCsv(String(v)))
        .join(','),
    );
  }
  return lines.join('\r\n');
}

export function categoryLinesToCsv(
  lines: Array<{
    name: string;
    tagline?: string | null;
    sortOrder: number;
    categoryCount?: number;
    status?: string;
  }>,
): string {
  const header = ['Name', 'Tagline', 'Sort order', 'Categories', 'Status'];
  const rows = [header.map(escCsv).join(',')];
  for (const line of lines) {
    rows.push(
      [
        line.name,
        line.tagline ?? '',
        String(line.sortOrder),
        String(line.categoryCount ?? 0),
        line.status ?? 'ACTIVE',
      ]
        .map((v) => escCsv(String(v)))
        .join(','),
    );
  }
  return rows.join('\r\n');
}

export function printCatalogTablePdf(title: string, headers: string[], bodyRows: string[][]): void {
  const win = window.open('', '_blank', 'noopener,noreferrer,width=960,height=720');
  if (!win) return;
  const headHtml = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('');
  const bodyHtml = bodyRows
    .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`)
    .join('');
  win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8" /><title>${escapeHtml(title)}</title>
<style>
  body { font-family: system-ui, sans-serif; font-size: 11px; margin: 1rem; color: #111; }
  h1 { font-size: 16px; margin: 0 0 0.75rem; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #ccc; padding: 4px 6px; text-align: left; vertical-align: top; }
  th { background: #f1f5f9; }
  @media print { body { margin: 0.4rem; } }
</style></head><body>
<h1>${escapeHtml(title)}</h1>
<table><thead><tr>${headHtml}</tr></thead><tbody>${bodyHtml}</tbody></table>
<script>window.onload = function(){ window.print(); };</script>
</body></html>`);
  win.document.close();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}