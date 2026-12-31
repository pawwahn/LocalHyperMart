const SKIP = new Set(['whole spices', 'water', 'salt']);

/** Prefer catalog rows whose name is closest to the recipe line. */
const QUERY = {
  'ginger garlic paste': 'ginger',
  'ginger-garlic paste': 'ginger',
  'oil or ghee': 'refined oil',
  'coriander leaves': 'coriander',
  'mint leaves': 'mint',
  'green chilli': 'green chilli',
  'red chilli powder': 'chilli powder',
  'turmeric powder': 'turmeric',
  'chilli powder': 'chilli powder',
  'biryani masala': 'biryani masala',
  'garam masala': 'garam masala',
  'sambar powder': 'sambar powder',
  'cumin seeds': 'cumin',
  'mustard seeds': 'mustard',
  'urad dal': 'urad',
  'toor dal': 'toor dal',
  'moong dal': 'moong dal',
  'chana dal': 'chana dal',
  'basmati rice': 'basmati rice',
  'poha': 'poha',
  'rava': 'rava',
  'semiya': 'vermicelli',
  'eggs': 'egg',
  'egg': 'egg',
};

export function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildMasterIndex(masterRows) {
  const items = masterRows.filter((r) => r.id && r.name);
  const byNorm = new Map();
  const byToken = new Map();
  for (const it of items) {
    const n = norm(it.name);
    if (!byNorm.has(n)) byNorm.set(n, []);
    byNorm.get(n).push(it);
    for (const token of n.split(' ').filter((t) => t.length > 2)) {
      if (!byToken.has(token)) byToken.set(token, []);
      byToken.get(token).push(it);
    }
  }
  return { items, byNorm, byToken };
}

function candidatesForQuery(q, index) {
  const tokens = q.split(' ').filter((t) => t.length > 2);
  for (const token of tokens) {
    const hits = index.byToken.get(token);
    if (hits?.length) return hits.length > 600 ? hits.slice(0, 600) : hits;
  }
  if (tokens[0]) {
    const short = tokens[0].slice(0, 4);
    const out = [];
    for (const [tok, hits] of index.byToken) {
      if (tok.startsWith(short)) out.push(...hits);
      if (out.length > 600) break;
    }
    if (out.length) return out.slice(0, 600);
  }
  return [];
}

function pickBest(candidates) {
  return [...candidates].sort((a, b) => {
    const pa = /1\s*kg|500\s*g|1kg|500g/i.test(a.name) ? 0 : 1;
    const pb = /1\s*kg|500\s*g|1kg|500g/i.test(b.name) ? 0 : 1;
    if (pa !== pb) return pa - pb;
    return a.name.length - b.name.length;
  })[0];
}

export function matchIngredient(ingredientName, index) {
  let q = norm(ingredientName);
  if (!q || SKIP.has(q)) return null;
  if (QUERY[q]) q = norm(QUERY[q]);

  if (index.byNorm.has(q)) return pickBest(index.byNorm.get(q));

  let best = null;
  let bestScore = 0;
  for (const it of candidatesForQuery(q, index)) {
    const mn = norm(it.name);
    let score = 0;
    if (mn === q) score = 100;
    else if (mn.startsWith(q + ' ')) score = 92 - mn.length / 200;
    else if (mn.startsWith(q)) score = 88 - mn.length / 200;
    else if (q.startsWith(mn) && mn.length > 3) score = 75;
    else if (mn.includes(q) && q.length > 3) score = 65 - mn.length / 300;
    else {
      const qt = new Set(q.split(' ').filter(Boolean));
      const overlap = mn.split(' ').filter((t) => qt.has(t)).length;
      if (overlap >= 2) score = 48 + overlap * 4;
      else if (overlap === 1 && q.split(' ').length === 1) score = 42;
    }
    if (score > bestScore) {
      bestScore = score;
      best = it;
    }
  }
  return bestScore >= 42 ? best : null;
}