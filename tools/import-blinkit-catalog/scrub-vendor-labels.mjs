/**
 * One-off: replace legacy blinkit:* search names and category descriptions on catalog API.
 *
 * Env: API_BASE, ADMIN_TOKEN or ADMIN_PHONE + ADMIN_PASSWORD
 * Optional: DRY_RUN=1
 */

const API_BASE = (process.env.API_BASE || 'https://qa.koyakart.com').replace(/\/$/, '');
const DRY_RUN = process.env.DRY_RUN === '1';

function scrub(text) {
  if (text == null || text === '') return text;
  return String(text)
    .replace(/blinkit\s*:/gi, 'ext:')
    .replace(/blinkit\s+import/gi, 'External catalog import');
}

async function api(method, apiPath, { token, body } = {}) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${API_BASE}${apiPath}`, { method, headers, body: payload });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    throw new Error(`${method} ${apiPath}: ${json.message || res.statusText}`);
  }
  return json.data;
}

async function login() {
  if (process.env.ADMIN_TOKEN?.trim()) return process.env.ADMIN_TOKEN.trim();
  const phone = process.env.ADMIN_PHONE?.trim();
  const password = process.env.ADMIN_PASSWORD;
  if (!phone || !password) throw new Error('Set ADMIN_TOKEN or ADMIN_PHONE + ADMIN_PASSWORD');
  const flow = await api('POST', '/api/v1/auth/login', { body: { phone, password } });
  if (flow.step === 'COMPLETE' && flow.auth?.accessToken) return flow.auth.accessToken;
  throw new Error(`Login step=${flow.step}`);
}

async function main() {
  const token = await login();
  let page = 0;
  let masterPatched = 0;
  for (;;) {
    const data = await api(
      'GET',
      `/api/v1/catalog/master-items?q=blinkit&page=${page}&size=50`,
      { token },
    );
    const items = data.items || [];
    if (items.length === 0) break;
    for (const item of items) {
      const id = item.masterItemId || item.id;
      const raw = item.searchNames ?? '';
      if (!/blinkit/i.test(raw)) continue;
      const next = scrub(raw);
      if (DRY_RUN) {
        console.log(`[dry-run] master ${id}: ${raw} → ${next}`);
      } else {
        const full = await api('GET', `/api/v1/catalog/master-items/${id}`, { token });
        await api('PATCH', `/api/v1/catalog/master-items/${id}`, {
          token,
          body: {
            categoryId: full.categoryId,
            unitId: full.unitId,
            name: full.name,
            searchNames: next,
            description: scrub(full.description),
            mrp: full.mrp,
            barcode: full.barcode,
            hsnCode: full.hsnCode,
            gstPercent: full.gstPercent,
            cessPercent: full.cessPercent,
            priceIncludesTax: full.priceIncludesTax,
            countryOfOrigin: full.countryOfOrigin,
          },
        });
        console.log(`patched master ${id}`);
      }
      masterPatched++;
    }
    if (items.length < 50) break;
    page++;
  }

  const cats = await api('GET', '/api/v1/catalog/categories', { token });
  let catPatched = 0;
  for (const c of cats.items || []) {
    const desc = c.description ?? '';
    if (!/blinkit/i.test(desc)) continue;
    const next = scrub(desc);
    if (DRY_RUN) {
      console.log(`[dry-run] category ${c.id}: ${desc} → ${next}`);
    } else {
      await api('PATCH', `/api/v1/catalog/categories/${c.id}`, {
        token,
        body: { name: c.name, description: next },
      });
      console.log(`patched category ${c.name}`);
    }
    catPatched++;
  }

  console.log(`Done. masters=${masterPatched} categories=${catPatched}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});