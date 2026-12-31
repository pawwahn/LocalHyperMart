#!/usr/bin/env node
/**
 * Replace block-level "Loading…" paragraphs with <LoadingBlock variant="panel" />.
 * Skips button labels like {loading ? 'Loading…' : 'Refresh'}.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dirname, '..');
const WEB_SRC = [
  path.join(ROOT, 'web/buyer-web/src'),
  path.join(ROOT, 'web/super-admin/src'),
  path.join(ROOT, 'web/delivery-portal/src'),
  path.join(ROOT, 'web/vendor-portal/src'),
];

const BLOCK_P =
  /<p\s+style=\{styles\.(?:muted|hint|errorDetail|loadHint|meta)\}[^>]*>Loading[^<]*<\/p>/g;
const BLOCK_CLASS = /<p\s+className="[^"]*">Loading[^<]*<\/p>/g;
const BLOCK_LOAD_P = /<p[^>]*>Loading[^<]*<\/p>/g;
const BLOCK_SPAN = /<span\s+style=\{styles\.(?:muted|hint|loadHint)\}[^>]*>Loading[^<]*<\/span>/g;
const REPLACE = '<LoadingBlock variant="panel" />';

function walk(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(p, out);
    else if (ent.name.endsWith('.tsx')) out.push(p);
  }
  return out;
}

function ensureImport(src) {
  if (!src.includes('LoadingBlock')) return src;
  if (/LoadingBlock[^'"]*from ['"]@\/shared\/ui['"]/.test(src)) return src;
  const uiImport = /import \{([^}]+)\} from '@\/shared\/ui';/;
  const m = src.match(uiImport);
  if (m && !m[1].includes('LoadingBlock')) {
    const names = m[1].trim();
    return src.replace(uiImport, `import { ${names}, LoadingBlock } from '@/shared/ui';`);
  }
  const importLine = "import { LoadingBlock } from '@/shared/ui';\n";
  if (src.includes(importLine)) return src;
  const first = src.match(/^import .+;\n/m);
  if (first) {
    const idx = src.indexOf(first[0]) + first[0].length;
    return src.slice(0, idx) + importLine + src.slice(idx);
  }
  return importLine + src;
}

let touched = 0;
for (const base of WEB_SRC) {
  if (!fs.existsSync(base)) continue;
  for (const file of walk(base)) {
    let src = fs.readFileSync(file, 'utf8');
    const orig = src;
    src = src.replace(BLOCK_P, REPLACE);
    src = src.replace(BLOCK_CLASS, REPLACE);
    src = src.replace(BLOCK_SPAN, REPLACE);
    src = src.replace(BLOCK_LOAD_P, REPLACE);
    src = ensureImport(src);
    if (src !== orig) {
      fs.writeFileSync(file, src);
      touched++;
      console.log(path.relative(ROOT, file));
    }
  }
}
console.log(`Updated ${touched} files.`);