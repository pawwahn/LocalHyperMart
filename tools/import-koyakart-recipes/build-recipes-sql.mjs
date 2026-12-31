/**
 * Build Flyway-style SQL for recipes + ingredients from Excel + master_items CSV.
 *
 * Env:
 *   XLSX_PATH          workbook path
 *   MASTER_CSV         path to "id","name" export (header required)
 *   OUT_SQL            default recipes-import.sql
 *   MIN_INGREDIENTS    skip dish if fewer matches (default 2)
 *   REPLACE_ALL        1 = DELETE all recipes first (default 1)
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseRecipesXlsx, parseIngredientLines } from './parse-recipes-xlsx.mjs';
import { buildMasterIndex, matchIngredient } from './match-ingredient.mjs';

const MASTER_CSV = process.env.MASTER_CSV || path.join(process.cwd(), 'qa-master-items.csv');
const OUT_SQL = process.env.OUT_SQL || path.join(process.cwd(), 'recipes-import.sql');
const MIN_INGREDIENTS = Number.parseInt(process.env.MIN_INGREDIENTS || '2', 10);
const REPLACE_ALL = process.env.REPLACE_ALL !== '0';

function sqlStr(s) {
  return `'${String(s).replace(/'/g, "''")}'`;
}

function readMasterCsv(filePath) {
  const text = fs.readFileSync(filePath, 'utf8');
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const rows = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i === 0 && /^"?id"?/i.test(line)) continue;
    const m = line.match(/^"?([0-9a-fA-F-]{36})"?,(.+)$/);
    if (m) {
      let name = m[2];
      if (name.startsWith('"') && name.endsWith('"')) name = name.slice(1, -1).replace(/""/g, '"');
      rows.push({ id: m[1], name });
      continue;
    }
    const comma = line.indexOf(',');
    if (comma > 0) {
      const id = line.slice(0, comma).replace(/"/g, '');
      let name = line.slice(comma + 1);
      if (name.startsWith('"') && name.endsWith('"')) name = name.slice(1, -1).replace(/""/g, '"');
      if (/^[0-9a-fA-F-]{36}$/.test(id)) rows.push({ id, name });
    }
  }
  return rows;
}

function main() {
  const recipes = parseRecipesXlsx();
  const masters = readMasterCsv(MASTER_CSV);
  const index = buildMasterIndex(masters);

  const sql = [];
  sql.push('-- KoyaKart recipes import (generated)');
  sql.push('BEGIN;');
  if (REPLACE_ALL) {
    sql.push('DELETE FROM recipe_ingredients;');
    sql.push('DELETE FROM recipes;');
  }

  let dishCount = 0;
  let lineCount = 0;
  const skipped = [];
  const unmatched = new Map();

  for (const dish of recipes) {
    const lines = parseIngredientLines(dish.ingredients);
    const mapped = [];
    const seenMaster = new Set();
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const master = matchIngredient(line.name, index);
      if (!master) {
        const k = line.name.toLowerCase();
        unmatched.set(k, (unmatched.get(k) || 0) + 1);
        continue;
      }
      if (seenMaster.has(master.id)) continue;
      seenMaster.add(master.id);
      mapped.push({
        masterItemId: master.id,
        quantityLabel: line.quantityLabel.slice(0, 80),
        sortOrder: mapped.length,
      });
    }
    if (mapped.length < MIN_INGREDIENTS) {
      skipped.push(`${dish.name} (${mapped.length} mapped)`);
      continue;
    }

    const recipeId = randomUUID();
    const searchText = dish.name.toLowerCase().slice(0, 500);
    sql.push(
      `INSERT INTO recipes (id, name, search_text, servings, enabled) VALUES (${sqlStr(recipeId)}::uuid, ${sqlStr(dish.name)}, ${sqlStr(searchText)}, 4, TRUE);`,
    );
    for (const ing of mapped) {
      const ingId = randomUUID();
      sql.push(
        `INSERT INTO recipe_ingredients (id, recipe_id, master_item_id, quantity_label, sort_order) VALUES (${sqlStr(ingId)}::uuid, ${sqlStr(recipeId)}::uuid, ${sqlStr(ing.masterItemId)}::uuid, ${sqlStr(ing.quantityLabel)}, ${ing.sortOrder});`,
      );
      lineCount++;
    }
    dishCount++;
  }

  sql.push('COMMIT;');
  fs.writeFileSync(OUT_SQL, `${sql.join('\n')}\n`, 'utf8');

  const topUnmatched = [...unmatched.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25);
  console.log(
    JSON.stringify(
      {
        dishesInSheet: recipes.length,
        dishesImported: dishCount,
        ingredientLines: lineCount,
        skippedCount: skipped.length,
        skippedSample: skipped.slice(0, 8),
        topUnmatched,
        outSql: OUT_SQL,
      },
      null,
      2,
    ),
  );
}

main();