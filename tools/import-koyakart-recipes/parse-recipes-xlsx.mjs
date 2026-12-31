/**
 * Parse KoyaKart_Recipes_Name_and_Ingredients.xlsx (inline strings, no sharedStrings).
 *
 * Env: XLSX_PATH — path to workbook (required)
 */
import AdmZip from 'adm-zip';
import { XMLParser } from 'fast-xml-parser';
import fs from 'node:fs';
import path from 'node:path';

const XLSX_PATH =
  process.env.XLSX_PATH ||
  'C:/Users/Pavan Kumar Kota/Downloads/KoyaKart_Recipes_Name_and_Ingredients.xlsx';

function decodeXmlEntities(s) {
  return String(s)
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function cellText(cell) {
  if (!cell) return '';
  const kind = cell['@_t'] ?? cell.t;
  if (kind === 'inlineStr' && cell.is?.t != null) return decodeXmlEntities(cell.is.t);
  if (cell.v != null) return decodeXmlEntities(cell.v);
  return '';
}

export function parseRecipesXlsx(xlsxPath = XLSX_PATH) {
  const abs = path.resolve(xlsxPath);
  if (!fs.existsSync(abs)) throw new Error(`XLSX not found: ${abs}`);
  const zip = new AdmZip(abs);
  const entry = zip.getEntry('xl/worksheets/sheet1.xml');
  if (!entry) throw new Error('sheet1.xml missing');
  const xml = entry.getData().toString('utf8');
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
  const doc = parser.parse(xml);
  const rows = doc?.worksheet?.sheetData?.row;
  if (!rows) return [];
  const list = Array.isArray(rows) ? rows : [rows];
  const recipes = [];
  for (const row of list) {
    const r = Number(row['@_r'] || 0);
    if (r < 2) continue;
    const cells = Array.isArray(row.c) ? row.c : row.c ? [row.c] : [];
    let name = '';
    let ingredients = '';
    for (const c of cells) {
      const ref = c['@_r'] || '';
      if (ref.startsWith('A')) name = cellText(c).trim();
      if (ref.startsWith('B')) ingredients = cellText(c).trim();
    }
    if (!name) continue;
    recipes.push({ name, ingredients });
  }
  return recipes;
}

/** Split "Chicken — 500 g, Rice — 1 cup" */
export function parseIngredientLines(raw) {
  if (!raw?.trim()) return [];
  const parts = raw.split(/,\s+/);
  const out = [];
  for (const part of parts) {
    const idx = part.indexOf('—');
    if (idx < 0) continue;
    const name = part.slice(0, idx).trim();
    const quantityLabel = part.slice(idx + 1).trim();
    if (!name || !quantityLabel) continue;
    out.push({ name, quantityLabel });
  }
  return out;
}

if (process.argv[1]?.endsWith('parse-recipes-xlsx.mjs')) {
  const recipes = parseRecipesXlsx();
  console.log(JSON.stringify({ count: recipes.length, sample: recipes.slice(0, 2) }, null, 2));
}