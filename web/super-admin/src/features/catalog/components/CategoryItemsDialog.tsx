import { useEffect, useState, type CSSProperties } from 'react';
import { Button, SearchSelect, type SearchSelectOption } from '@/shared/ui';
import {
  fetchMasterItem,
  listMasterItemsPage,
  updateMasterItem,
  type CategoryVm,
  type MasterItemVm,
} from '../api/catalogApi';

const PAGE_SIZE = 25;

type Props = {
  token: string;
  category: CategoryVm;
  categoryOptions: SearchSelectOption[];
  canWrite: boolean;
  onClose: () => void;
  onChanged: () => void;
};

function productId(item: MasterItemVm): string {
  return item.productCode?.trim() || item.id;
}

export function CategoryItemsDialog({
  token,
  category,
  categoryOptions,
  canWrite,
  onClose,
  onChanged,
}: Props) {
  const [items, setItems] = useState<MasterItemVm[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(category.itemCount ?? 0);
  const [query, setQuery] = useState('');
  const [queryDraft, setQueryDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draftCategory, setDraftCategory] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !savingId) onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, savingId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void listMasterItemsPage(token, {
      page,
      size: PAGE_SIZE,
      q: query,
      categoryId: category.id,
      sort: 'name',
      dir: 'asc',
    })
      .then((data) => {
        if (cancelled) return;
        setItems(data.items);
        setTotalPages(data.totalPages);
        setTotalElements(data.totalElements);
        setDraftCategory({});
        if (data.items.length === 0 && page > 0 && data.totalElements > 0) {
          setPage((p) => Math.max(0, p - 1));
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setItems([]);
        setError(err instanceof Error ? err.message : 'Could not load items');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, category.id, page, query, reloadTick]);

  async function saveCategory(item: MasterItemVm) {
    const nextCategoryId = draftCategory[item.id] ?? item.categoryId ?? '';
    if (!nextCategoryId || nextCategoryId === item.categoryId) return;
    setSavingId(item.id);
    setError(null);
    try {
      const fresh = await fetchMasterItem(token, item.id);
      const hsn = fresh.hsnCode?.trim() || item.hsnCode?.trim() || '';
      const unitId = fresh.unitId || item.unitId || '';
      if (!unitId) {
        throw new Error(`“${item.name}” has no unit, so the category cannot be saved.`);
      }
      if (!/^[0-9]{4,8}$/.test(hsn)) {
        throw new Error(`“${item.name}” needs a valid HSN before the category can be saved.`);
      }
      await updateMasterItem(token, item.id, {
        name: fresh.name || item.name,
        searchNames: fresh.searchNames ?? item.searchNames ?? '',
        categoryId: nextCategoryId,
        unitId,
        mrp: fresh.mrp ?? item.mrp ?? undefined,
        barcode: (fresh.barcode ?? item.barcode ?? '').trim(),
        hsnCode: hsn,
        gstPercent: Number(fresh.gstPercent ?? item.gstPercent ?? 18),
        cessPercent: Number(fresh.cessPercent ?? item.cessPercent ?? 0),
        priceIncludesTax: fresh.priceIncludesTax ?? item.priceIncludesTax ?? true,
        countryOfOrigin: (fresh.countryOfOrigin ?? item.countryOfOrigin ?? 'IN').trim() || 'IN',
      });
      onChanged();
      setReloadTick((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update category');
    } finally {
      setSavingId(null);
    }
  }

  return (
    <div
      style={styles.backdrop}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !savingId) onClose();
      }}
    >
      <div
        style={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="category-items-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div style={styles.head}>
          <div>
            <h2 id="category-items-title" style={styles.title}>
              {category.name}
            </h2>
            <p style={styles.meta}>
              {loading ? 'Loading items…' : `${totalElements} item${totalElements === 1 ? '' : 's'}`}
            </p>
          </div>
          <button type="button" style={styles.close} aria-label="Close" onClick={onClose} disabled={Boolean(savingId)}>
            ✕
          </button>
        </div>

        <form
          style={styles.searchRow}
          onSubmit={(e) => {
            e.preventDefault();
            setPage(0);
            setQuery(queryDraft);
          }}
        >
          <input
            style={styles.search}
            value={queryDraft}
            onChange={(e) => setQueryDraft(e.target.value)}
            placeholder="Search name, other names, or P-id"
            aria-label="Search items in this category"
          />
          <Button type="submit" size="sm" variant="secondary">
            Search
          </Button>
        </form>

        {error ? <p style={styles.error}>{error}</p> : null}

        <div style={styles.tableWrap}>
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>Item</th>
                <th style={styles.th}>P-id</th>
                <th style={styles.th}>Unit</th>
                <th style={styles.thRight}>MRP</th>
                <th style={styles.th}>Category</th>
                <th style={styles.thRight}> </th>
              </tr>
            </thead>
            <tbody>
              {!loading && items.length === 0 ? (
                <tr>
                  <td colSpan={6} style={styles.empty}>
                    {query.trim() ? 'No items match this search.' : 'No items in this category.'}
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const current = item.categoryId ?? category.id;
                  const draft = draftCategory[item.id] ?? current;
                  const dirty = draft !== current;
                  const busy = savingId === item.id;
                  return (
                    <tr key={item.id}>
                      <td style={styles.td}>
                        <strong>{item.name}</strong>
                      </td>
                      <td style={styles.pid} title={productId(item)}>
                        {productId(item)}
                      </td>
                      <td style={styles.tdMuted}>{item.unitName ?? '—'}</td>
                      <td style={styles.tdRight}>
                        {item.mrp != null ? `₹${Number(item.mrp).toFixed(0)}` : '—'}
                      </td>
                      <td style={styles.td}>
                        <SearchSelect
                          compact
                          noun="categories"
                          value={draft}
                          options={categoryOptions}
                          onChange={(id) =>
                            setDraftCategory((prev) => ({ ...prev, [item.id]: id }))
                          }
                          placeholder="Category"
                          disabled={!canWrite || Boolean(savingId)}
                        />
                      </td>
                      <td style={styles.tdRight}>
                        <Button
                          type="button"
                          size="sm"
                          disabled={!canWrite || !dirty || Boolean(savingId)}
                          onClick={() => void saveCategory(item)}
                        >
                          {busy ? 'Saving…' : 'Save'}
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 || page > 0 ? (
          <div style={styles.pager}>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={page <= 0 || loading || Boolean(savingId)}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              Prev
            </Button>
            <span style={styles.pagerMeta}>
              Page {page + 1}
              {totalPages > 0 ? ` / ${totalPages}` : ''}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={page + 1 >= totalPages || loading || Boolean(savingId)}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  backdrop: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(15, 23, 20, 0.45)',
    display: 'grid',
    placeItems: 'center',
    padding: '0.75rem',
    zIndex: 1000,
  },
  dialog: {
    width: 'min(56rem, 100%)',
    maxHeight: 'min(42rem, calc(100dvh - 1.5rem))',
    background: 'var(--bg-elevated)',
    borderRadius: 16,
    border: '1px solid var(--border)',
    boxShadow: 'var(--shadow-elevated)',
    padding: '0.75rem 0.85rem 0.8rem',
    display: 'grid',
    gap: '0.5rem',
    gridTemplateRows: 'auto auto auto minmax(0, 1fr) auto',
  },
  head: { display: 'flex', justifyContent: 'space-between', gap: '0.75rem', alignItems: 'flex-start' },
  title: { margin: 0, fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: '1.05rem' },
  meta: { margin: '0.15rem 0 0', color: 'var(--text-muted)', fontSize: '0.78rem', fontWeight: 650 },
  close: {
    width: 32,
    height: 32,
    borderRadius: 999,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    cursor: 'pointer',
  },
  searchRow: { display: 'flex', gap: '0.4rem', alignItems: 'center' },
  search: {
    flex: 1,
    minWidth: 0,
    minHeight: 36,
    padding: '0.35rem 0.6rem',
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--text)',
    fontSize: '0.86rem',
  },
  error: {
    margin: 0,
    padding: '0.4rem 0.55rem',
    borderRadius: 8,
    background: 'var(--danger-soft, #fef2f2)',
    color: 'var(--danger, #b91c1c)',
    fontSize: '0.8rem',
    fontWeight: 700,
  },
  tableWrap: {
    minHeight: 0,
    overflow: 'auto',
    border: '1px solid var(--border)',
    borderRadius: 10,
  },
  table: { width: '100%', borderCollapse: 'collapse', minWidth: 640 },
  th: {
    textAlign: 'left',
    fontSize: '0.7rem',
    fontWeight: 800,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
    padding: '0.4rem 0.55rem',
    background: 'var(--bg-muted)',
    borderBottom: '1px solid var(--border)',
    position: 'sticky',
    top: 0,
  },
  thRight: {
    textAlign: 'right',
    fontSize: '0.7rem',
    fontWeight: 800,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
    padding: '0.4rem 0.55rem',
    background: 'var(--bg-muted)',
    borderBottom: '1px solid var(--border)',
    position: 'sticky',
    top: 0,
  },
  td: { padding: '0.35rem 0.55rem', borderBottom: '1px solid var(--border)', fontSize: '0.86rem', verticalAlign: 'middle' },
  tdMuted: {
    padding: '0.35rem 0.55rem',
    borderBottom: '1px solid var(--border)',
    fontSize: '0.82rem',
    color: 'var(--text-muted)',
    verticalAlign: 'middle',
    whiteSpace: 'nowrap',
  },
  tdRight: {
    padding: '0.35rem 0.55rem',
    borderBottom: '1px solid var(--border)',
    fontSize: '0.82rem',
    textAlign: 'right',
    verticalAlign: 'middle',
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
  },
  pid: {
    padding: '0.35rem 0.55rem',
    borderBottom: '1px solid var(--border)',
    fontSize: '0.74rem',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    verticalAlign: 'middle',
    whiteSpace: 'nowrap',
  },
  empty: { padding: '0.85rem 0.55rem', color: 'var(--text-muted)', fontSize: '0.86rem' },
  pager: { display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.4rem' },
  pagerMeta: { fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)' },
};
