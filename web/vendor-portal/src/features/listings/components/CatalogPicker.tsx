import { formatSearchNamesForUi } from '@hlm-catalog';
import { useMemo, useState, type CSSProperties } from 'react';
import { Button, Card, ConfirmDialog } from '@/shared/ui';
import { VendorEmpty, VendorTableSkeleton } from '@/shared/VendorCommerceUx';
import type { CategoryView, DraftPricing, ListingView, MasterItemView } from '../api/listingsApi';
import type { PublishFailure, PublishResult } from '../hooks/useVendorListings';
import { TableScrollShell } from './TableScrollShell';
import { SortableTh } from './SortableTh';
import { TablePager } from './TablePager';
import { CatalogExcelToolbar } from './CatalogExcelToolbar';
import {
  PAGE_SIZES,
  compareNumber,
  compareText,
  parseSortNumber,
  toggleSort,
  type SortState,
} from './tableControls';

type CatalogStatusFilter = 'all' | 'not_listed' | 'live' | 'hidden';
type CatalogImageFilter = 'all' | 'with' | 'without';
type CatalogSortKey = 'name' | 'unit' | 'status' | 'mrp' | 'sell' | 'discount' | 'note';

type Props = {
  categories: CategoryView[];
  categoryId: string;
  onCategoryChange: (id: string) => void;
  query: string;
  onQueryChange: (value: string) => void;
  statusFilter: CatalogStatusFilter;
  onStatusFilterChange: (value: CatalogStatusFilter) => void;
  imageFilter: CatalogImageFilter;
  onImageFilterChange: (value: CatalogImageFilter) => void;
  items: MasterItemView[];
  listedByMaster: Map<string, ListingView>;
  selected: Record<string, boolean>;
  drafts: Record<string, DraftPricing>;
  rowErrors?: Record<string, string>;
  saving: boolean;
  selectedCount: number;
  adminTotal: number;
  inMyListing: number;
  page: number;
  pageSize: number;
  totalItems: number;
  loading?: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onToggle: (masterItemId: string, checked: boolean) => void;
  onDraftChange: (masterItemId: string, patch: Partial<DraftPricing>) => void;
  onPublish: () => Promise<PublishResult>;
  onRefresh: () => Promise<void>;
  onExcelUploaded: () => Promise<void>;
  masterItems: MasterItemView[];
  shopName?: string;
  onExcelNotice: (message: string) => void;
  onExcelError: (message: string) => void;
  onExcelUploadStart?: () => void;
};

const STATUS_FILTERS: Array<{ id: CatalogStatusFilter; label: string }> = [
  { id: 'all', label: 'All statuses' },
  { id: 'not_listed', label: 'Not listed' },
  { id: 'live', label: 'In town' },
  { id: 'hidden', label: 'Hidden' },
];

const IMAGE_FILTERS: Array<{ id: CatalogImageFilter; label: string }> = [
  { id: 'all', label: 'All images' },
  { id: 'with', label: 'With images' },
  { id: 'without', label: 'Without images' },
];

function catalogStatusRank(existing?: ListingView): number {
  if (!existing) return 0;
  return existing.active ? 2 : 1;
}

export function CatalogPicker({
  categories,
  categoryId,
  onCategoryChange,
  query,
  onQueryChange,
  statusFilter,
  onStatusFilterChange,
  imageFilter,
  onImageFilterChange,
  items,
  listedByMaster,
  selected,
  drafts,
  rowErrors = {},
  saving,
  selectedCount,
  adminTotal,
  inMyListing,
  page,
  pageSize,
  totalItems,
  loading = false,
  onPageChange,
  onPageSizeChange,
  onToggle,
  onDraftChange,
  onPublish,
  onRefresh,
  onExcelUploaded,
  masterItems,
  shopName,
  onExcelNotice,
  onExcelError,
  onExcelUploadStart,
}: Props) {
  const [sort, setSort] = useState<SortState<CatalogSortKey>>({ key: 'name', dir: 'asc' });
  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false);
  const [publishSuccessCount, setPublishSuccessCount] = useState<number | null>(null);
  const [publishFailedCount, setPublishFailedCount] = useState(0);
  const [publishFailures, setPublishFailures] = useState<PublishFailure[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  async function handlePublishConfirm() {
    const result = await onPublish();
    setPublishConfirmOpen(false);
    if (result.ok) {
      setPublishSuccessCount(result.count);
      setPublishFailedCount(result.failed);
      setPublishFailures(result.failures);
    }
  }

  async function handlePublishAcknowledged() {
    setRefreshing(true);
    try {
      await onRefresh();
      onPageChange(0);
    } finally {
      setRefreshing(false);
      setPublishSuccessCount(null);
      setPublishFailedCount(0);
      setPublishFailures([]);
    }
  }

  const publishResultDescription =
    publishSuccessCount == null
      ? ''
      : publishFailedCount > 0
        ? (
            <div style={styles.publishResultBody}>
              <p style={styles.publishResultLead}>
                {publishSuccessCount} product{publishSuccessCount === 1 ? '' : 's'} listed in your town.
              </p>
              <p style={styles.publishResultLead}>
                <strong>{publishFailedCount}</strong> could not be listed — fix the rows below (they stay
                selected in the table):
              </p>
              <ul style={styles.publishFailList}>
                {publishFailures.map((f) => (
                  <li key={f.masterItemId}>
                    <strong style={styles.publishFailName}>{f.name}</strong>
                    <span style={styles.publishFailDetail}>{f.message}</span>
                  </li>
                ))}
              </ul>
            </div>
          )
        : publishSuccessCount === 1
          ? '1 product is now in your town listing. Check My listings to review or hide it.'
          : `${publishSuccessCount} products are now in your town listing. Check My listings to review or hide them.`;

  const sortedItems = useMemo(() => {
    const rows = [...items];
    const dir = sort.dir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      const draftA = drafts[a.id];
      const draftB = drafts[b.id];
      let cmp = 0;
      switch (sort.key) {
        case 'name':
          cmp = compareText(a.name, b.name);
          break;
        case 'unit':
          cmp = compareText(a.unit, b.unit);
          break;
        case 'status':
          cmp = catalogStatusRank(listedByMaster.get(a.id)) - catalogStatusRank(listedByMaster.get(b.id));
          break;
        case 'mrp':
          cmp = compareNumber(
            parseSortNumber(draftA?.vendorMrp) ?? a.mrp,
            parseSortNumber(draftB?.vendorMrp) ?? b.mrp,
          );
          break;
        case 'sell':
          cmp = compareNumber(parseSortNumber(draftA?.price), parseSortNumber(draftB?.price));
          break;
        case 'discount':
          cmp = compareNumber(
            parseSortNumber(draftA?.discountPrice),
            parseSortNumber(draftB?.discountPrice),
          );
          break;
        case 'note':
          cmp = compareText(draftA?.vendorNote ?? '', draftB?.vendorNote ?? '');
          break;
        default:
          cmp = 0;
      }
      if (cmp === 0) cmp = compareText(a.name, b.name);
      return cmp * dir;
    });
    return rows;
  }, [items, sort, drafts, listedByMaster]);

  const { total, totalPages, safePage, from, to, pageItems } = useMemo(() => {
    const pagerTotal = totalItems;
    const pages = Math.max(1, Math.ceil(pagerTotal / pageSize) || 1);
    const current = Math.min(Math.max(0, page), pages - 1);
    const start = pagerTotal === 0 ? 0 : current * pageSize;
    return {
      total: pagerTotal,
      totalPages: pages,
      safePage: current,
      from: pagerTotal === 0 || sortedItems.length === 0 ? 0 : start + 1,
      to: pagerTotal === 0 ? 0 : Math.min(start + sortedItems.length, pagerTotal),
      pageItems: sortedItems,
    };
  }, [sortedItems, page, pageSize, totalItems]);

  const pageSelectedCount = pageItems.filter((item) => selected[item.id]).length;
  const allPageSelected = pageItems.length > 0 && pageSelectedCount === pageItems.length;

  function togglePage(checked: boolean) {
    for (const item of pageItems) {
      if (Boolean(selected[item.id]) !== checked) {
        onToggle(item.id, checked);
      }
    }
  }

  function onSort(column: CatalogSortKey) {
    setSort((prev) => toggleSort(prev, column));
  }

  return (
    <>
    <Card elevated className="vp-toolbar" style={styles.card}>
      <div style={styles.head}>
        <div>
          <h3 style={styles.title}>Admin catalog</h3>
          <p style={styles.hint}>
            {inMyListing} of {adminTotal} listed · pick, price, publish — or use Excel below
          </p>
        </div>
        <CatalogExcelToolbar
          masterItems={masterItems}
          listedByMaster={listedByMaster}
          shopName={shopName}
          disabled={saving}
          onUploaded={onExcelUploaded}
          onNotice={onExcelNotice}
          onError={onExcelError}
          onExcelUploadStart={onExcelUploadStart}
        />
      </div>

      <div style={styles.toolbar}>
        <input
          style={styles.search}
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search name, product ID, other names, category…"
          aria-label="Search admin catalog"
        />
        <select
          style={styles.select}
          value={categoryId}
          onChange={(e) => onCategoryChange(e.target.value)}
          aria-label="Category"
        >
          <option value="all">All categories</option>
          {categories
            .filter((cat) => !cat.parentId)
            .map((parent) => {
              const children = categories.filter((cat) => cat.parentId === parent.id);
              if (children.length === 0) {
                return (
                  <option key={parent.id} value={parent.id}>
                    {parent.name}
                  </option>
                );
              }
              return (
                <optgroup key={parent.id} label={parent.name}>
                  <option value={parent.id}>{parent.name} · all</option>
                  {children.map((child) => (
                    <option key={child.id} value={child.id}>
                      {child.name}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          {categories
            .filter((cat) => cat.parentId && !categories.some((parent) => parent.id === cat.parentId))
            .map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.parentName ? `${cat.parentName} › ${cat.name}` : cat.name}
              </option>
            ))}
        </select>
        <select
          style={styles.select}
          value={statusFilter}
          onChange={(e) => onStatusFilterChange(e.target.value as CatalogStatusFilter)}
          aria-label="Listing status"
        >
          {STATUS_FILTERS.map((filter) => (
            <option key={filter.id} value={filter.id}>
              {filter.label}
            </option>
          ))}
        </select>
        <select
          style={styles.select}
          value={imageFilter}
          onChange={(e) => onImageFilterChange(e.target.value as CatalogImageFilter)}
          aria-label="Product images"
        >
          {IMAGE_FILTERS.map((filter) => (
            <option key={filter.id} value={filter.id}>
              {filter.label}
            </option>
          ))}
        </select>
        <select
          style={styles.select}
          value={pageSize}
          onChange={(e) => onPageSizeChange(Number(e.target.value))}
          aria-label="Rows per page"
        >
          {PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {size} / page
            </option>
          ))}
        </select>
      </div>

      {loading && items.length === 0 ? (
        <VendorTableSkeleton tall />
      ) : items.length === 0 ? (
        <VendorEmpty
          title="No catalog matches"
          hint="Try another category, clear search, or switch image filter to see more admin products."
        />
      ) : (
        <TableScrollShell label="Admin catalog table" maxHeight="min(68vh, 720px)">
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.thCheck}>
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={(e) => togglePage(e.target.checked)}
                    aria-label="Select all on this page"
                  />
                </th>
                <SortableTh
                  label="Product"
                  column="name"
                  sort={sort}
                  onSort={onSort}
                  style={styles.thProduct}
                />
                <th style={styles.th}>ID</th>
                <SortableTh label="Unit" column="unit" sort={sort} onSort={onSort} style={styles.th} />
                <SortableTh label="Status" column="status" sort={sort} onSort={onSort} style={styles.th} />
                <SortableTh
                  label="MRP"
                  column="mrp"
                  sort={sort}
                  onSort={onSort}
                  align="right"
                  style={styles.thNum}
                />
                <SortableTh
                  label="Sell"
                  column="sell"
                  sort={sort}
                  onSort={onSort}
                  align="right"
                  style={styles.thNum}
                />
                <SortableTh
                  label="Discounted Price"
                  column="discount"
                  sort={sort}
                  onSort={onSort}
                  align="right"
                  style={styles.thNum}
                />
                <SortableTh label="Note" column="note" sort={sort} onSort={onSort} style={styles.thNote} />
                <th style={styles.thNote}>Other names</th>
              </tr>
            </thead>
            <tbody>
              {pageItems.map((item) => {
                const checked = Boolean(selected[item.id]);
                const draft = drafts[item.id];
                const existing = listedByMaster.get(item.id);
                const rowError = rowErrors[item.id];
                const rowBg = rowError
                  ? 'var(--danger-soft)'
                  : checked
                    ? 'var(--accent-soft)'
                    : 'var(--bg-elevated)';
                const cellBg = { background: rowBg, backgroundClip: 'padding-box' as const };
                const path = item.parentCategory ? `${item.parentCategory} › ${item.category}` : item.category;
                const subLabel = `${path}${item.mrpLabel ? ` · Admin MRP ${item.mrpLabel}` : ''}`;
                return (
                  <tr key={item.id} style={styles.tr}>
                    <td style={{ ...styles.tdCheck, ...cellBg }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => onToggle(item.id, e.target.checked)}
                        aria-label={`Select ${item.name}`}
                      />
                    </td>
                    <td style={{ ...styles.tdProduct, ...cellBg }} title={`${item.name} · ${subLabel}`}>
                      <div style={styles.productCell}>
                        {item.imageUrl ? (
                          <img src={item.imageUrl} alt="" style={styles.productThumb} />
                        ) : (
                          <span style={styles.productThumbEmpty} aria-hidden>
                            📦
                          </span>
                        )}
                        <div style={styles.productText}>
                          <span style={styles.name}>{item.name}</span>
                          <span style={styles.sub}>{subLabel}</span>
                          {rowError ? <span style={styles.inlineError}>{rowError}</span> : null}
                        </div>
                      </div>
                    </td>
                    <td style={{ ...styles.productId, ...cellBg }} title={item.productCode || item.id}>
                      {item.productCode || item.id}
                    </td>
                    <td style={{ ...styles.tdMuted, ...cellBg }}>{item.unit}</td>
                    <td style={{ ...styles.td, ...cellBg }}>
                      {existing?.active ? (
                        <span style={styles.live}>IN TOWN</span>
                      ) : existing ? (
                        <span style={styles.off}>HIDDEN</span>
                      ) : (
                        <span style={styles.mutedBadge}>—</span>
                      )}
                    </td>
                    <td style={{ ...styles.tdNum, ...cellBg }}>
                      {checked ? (
                        <input
                          style={{ ...styles.cellInput, ...(rowError ? styles.inputError : null) }}
                          inputMode="decimal"
                          value={draft?.vendorMrp ?? ''}
                          onChange={(e) => onDraftChange(item.id, { vendorMrp: e.target.value })}
                          placeholder="MRP"
                          aria-label={`${item.name} MRP`}
                        />
                      ) : (
                        <span style={styles.placeholder}>—</span>
                      )}
                    </td>
                    <td style={{ ...styles.tdNum, ...cellBg }}>
                      {checked ? (
                        <input
                          style={{ ...styles.cellInput, ...(rowError ? styles.inputError : null) }}
                          inputMode="decimal"
                          value={draft?.price ?? ''}
                          onChange={(e) => onDraftChange(item.id, { price: e.target.value })}
                          placeholder="Sell"
                          aria-label={`${item.name} selling price`}
                        />
                      ) : (
                        <span style={styles.placeholder}>—</span>
                      )}
                    </td>
                    <td style={{ ...styles.tdNum, ...cellBg }}>
                      {checked ? (
                        <input
                          style={styles.cellInput}
                          inputMode="decimal"
                          value={draft?.discountPrice ?? ''}
                          onChange={(e) => onDraftChange(item.id, { discountPrice: e.target.value })}
                          placeholder="—"
                          aria-label={`${item.name} discount`}
                        />
                      ) : (
                        <span style={styles.placeholder}>—</span>
                      )}
                    </td>
                    <td style={{ ...styles.tdNote, ...cellBg }}>
                      {checked ? (
                        <input
                          style={styles.cellInputWide}
                          value={draft?.vendorNote ?? ''}
                          onChange={(e) => onDraftChange(item.id, { vendorNote: e.target.value })}
                          placeholder="Note"
                          aria-label={`${item.name} note`}
                        />
                      ) : (
                        <span style={styles.placeholder}>—</span>
                      )}
                    </td>
                    <td style={{ ...styles.tdNote, ...cellBg }}>
                      {checked ? (
                        <input
                          style={styles.cellInputWide}
                          value={draft?.searchNames ?? ''}
                          onChange={(e) => onDraftChange(item.id, { searchNames: e.target.value })}
                          placeholder="bru coffee, green label"
                          aria-label={`${item.name} other names`}
                        />
                      ) : (
                        <span
                          style={styles.placeholder}
                          title={formatSearchNamesForUi(existing?.searchNames) || undefined}
                        >
                          {formatSearchNamesForUi(existing?.searchNames) || '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableScrollShell>
      )}

      {selectedCount > 0 ? (
        <div style={styles.publishBar}>
          <span style={styles.publishText}>{selectedCount} selected for publish</span>
          <Button size="sm" disabled={saving} onClick={() => setPublishConfirmOpen(true)}>
            {saving ? 'Publishing…' : 'Publish to town'}
          </Button>
        </div>
      ) : null}

      {items.length > 0 ? (
        <TablePager
          total={total}
          from={from}
          to={to}
          page={safePage}
          totalPages={totalPages}
          selectedLabel={`${selectedCount} selected`}
          onPageChange={onPageChange}
        />
      ) : null}
    </Card>

    <ConfirmDialog
      open={publishConfirmOpen}
      title={`Publish ${selectedCount} to town?`}
      description={
        selectedCount === 1
          ? 'This product will be added to your town listing for buyers if MRP and selling price are valid.'
          : `Valid products among these ${selectedCount} will be listed. Any with missing or invalid MRP / selling price are skipped so you can fix them.`
      }
      confirmLabel="Publish to town"
      cancelLabel="Cancel"
      busy={saving}
      onConfirm={() => void handlePublishConfirm()}
      onClose={() => {
        if (!saving) setPublishConfirmOpen(false);
      }}
    />

    <ConfirmDialog
      open={publishSuccessCount != null}
      title={publishFailedCount > 0 ? 'Some products listed' : 'Published to town'}
      description={publishResultDescription}
      confirmLabel="OK"
      alertOnly
      busy={refreshing}
      onConfirm={() => void handlePublishAcknowledged()}
      onClose={() => {
        if (!refreshing) void handlePublishAcknowledged();
      }}
    />
  </>
  );
}

const styles: Record<string, CSSProperties> = {
  publishResultBody: { display: 'grid', gap: '0.5rem' },
  publishResultLead: { margin: 0 },
  publishFailList: {
    margin: 0,
    paddingLeft: '1.1rem',
    display: 'grid',
    gap: '0.45rem',
    maxHeight: 'min(40vh, 16rem)',
    overflowY: 'auto',
  },
  publishFailName: { display: 'block', color: 'var(--text)', fontSize: '0.9rem' },
  publishFailDetail: { display: 'block', fontSize: '0.86rem', color: 'var(--danger)', fontWeight: 650 },
  card: { padding: '1rem', display: 'grid', gap: '0.65rem' },
  head: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: '0.75rem',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
  },
  title: { margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.1rem', fontWeight: 800 },
  hint: { margin: '0.2rem 0 0', color: 'var(--text-muted)', fontSize: '0.85rem' },
  toolbar: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
    gap: '0.5rem',
  },
  search: {
    padding: '0.55rem 0.7rem',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    fontSize: '0.9rem',
  },
  select: {
    padding: '0.55rem 0.65rem',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    fontSize: '0.85rem',
  },
  table: {
    width: 'max-content',
    minWidth: '100%',
    borderCollapse: 'separate',
    borderSpacing: 0,
    fontSize: '0.85rem',
  },
  thCheck: {
    position: 'sticky',
    top: 0,
    left: 0,
    background: 'var(--bg-muted)',
    backgroundClip: 'padding-box',
    padding: '0.45rem 0.5rem',
    textAlign: 'center',
    width: 40,
    minWidth: 40,
    height: 40,
    zIndex: 6,
    borderBottom: '1px solid var(--border)',
  },
  thProduct: {
    position: 'sticky',
    top: 0,
    left: 40,
    background: 'var(--bg-muted)',
    backgroundClip: 'padding-box',
    zIndex: 6,
    minWidth: 220,
    boxShadow: '4px 0 8px -4px rgba(15, 23, 42, 0.18)',
  },
  th: {
    position: 'sticky',
    top: 0,
    background: 'var(--bg-muted)',
    backgroundClip: 'padding-box',
    zIndex: 4,
  },
  thNum: {
    position: 'sticky',
    top: 0,
    background: 'var(--bg-muted)',
    backgroundClip: 'padding-box',
    zIndex: 4,
    width: 88,
    minWidth: 88,
  },
  thNote: {
    position: 'sticky',
    top: 0,
    background: 'var(--bg-muted)',
    backgroundClip: 'padding-box',
    zIndex: 4,
    minWidth: 140,
  },
  tr: { height: 52 },
  tdCheck: {
    position: 'sticky',
    left: 0,
    zIndex: 3,
    padding: '0.4rem 0.5rem',
    textAlign: 'center',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'middle',
    width: 40,
    minWidth: 40,
    height: 52,
    boxSizing: 'border-box',
  },
  tdProduct: {
    position: 'sticky',
    left: 40,
    zIndex: 3,
    padding: '0.4rem 0.5rem',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'middle',
    minWidth: 220,
    height: 52,
    boxSizing: 'border-box',
    boxShadow: '4px 0 8px -4px rgba(15, 23, 42, 0.18)',
  },
  td: {
    padding: '0.4rem 0.5rem',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'middle',
    whiteSpace: 'nowrap',
    height: 52,
    boxSizing: 'border-box',
  },
  tdMuted: {
    padding: '0.4rem 0.5rem',
    borderBottom: '1px solid var(--border)',
    color: 'var(--text-muted)',
    fontWeight: 600,
    verticalAlign: 'middle',
    whiteSpace: 'nowrap',
    height: 52,
    boxSizing: 'border-box',
  },
  tdNum: {
    padding: '0.4rem 0.35rem',
    borderBottom: '1px solid var(--border)',
    textAlign: 'right',
    verticalAlign: 'middle',
    minWidth: 88,
    height: 52,
    boxSizing: 'border-box',
  },
  tdNote: {
    padding: '0.4rem 0.4rem',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'middle',
    minWidth: 140,
    height: 52,
    boxSizing: 'border-box',
  },
  productCell: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.45rem',
    minWidth: 0,
  },
  productText: {
    display: 'grid',
    gap: 1,
    minWidth: 0,
    flex: 1,
  },
  productThumb: {
    width: 36,
    height: 36,
    borderRadius: 8,
    objectFit: 'cover',
    border: '1px solid var(--border)',
    flexShrink: 0,
    background: 'var(--bg-muted)',
  },
  productThumbEmpty: {
    width: 36,
    height: 36,
    borderRadius: 8,
    display: 'grid',
    placeItems: 'center',
    border: '1px solid var(--border)',
    flexShrink: 0,
    background: 'var(--bg-muted)',
    fontSize: '0.9rem',
  },
  name: {
    fontWeight: 700,
    lineHeight: 1.2,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  productId: {
    padding: '0.4rem 0.5rem',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'middle',
    whiteSpace: 'nowrap',
    color: 'var(--text)',
    fontSize: '0.72rem',
    lineHeight: 1.2,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    userSelect: 'text',
    height: 52,
    boxSizing: 'border-box',
  },
  sub: {
    color: 'var(--text-muted)',
    fontSize: '0.72rem',
    lineHeight: 1.2,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  inlineError: {
    color: 'var(--danger)',
    fontSize: '0.7rem',
    fontWeight: 600,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  cellInput: {
    width: 76,
    height: 30,
    boxSizing: 'border-box',
    padding: '0.25rem 0.35rem',
    borderRadius: 6,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--text)',
    textAlign: 'right',
    fontSize: '0.82rem',
  },
  cellInputWide: {
    width: '100%',
    minWidth: 100,
    height: 30,
    boxSizing: 'border-box',
    padding: '0.25rem 0.35rem',
    borderRadius: 6,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--text)',
    fontSize: '0.82rem',
  },
  inputError: { borderColor: 'var(--danger)' },
  placeholder: { color: 'var(--text-muted)' },
  live: {
    fontSize: '0.65rem',
    color: '#047857',
    background: 'var(--success-soft)',
    borderRadius: 'var(--radius-full)',
    padding: '0.1rem 0.4rem',
    fontWeight: 700,
    whiteSpace: 'nowrap',
  },
  off: {
    fontSize: '0.65rem',
    color: '#92400e',
    background: 'var(--warning-soft)',
    borderRadius: 'var(--radius-full)',
    padding: '0.1rem 0.4rem',
    fontWeight: 700,
    whiteSpace: 'nowrap',
  },
  mutedBadge: { color: 'var(--text-muted)' },
  empty: { margin: '0.5rem 0', color: 'var(--text-muted)' },
  publishBar: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '0.75rem',
    padding: '0.55rem 0.65rem',
    borderRadius: 'var(--radius-md)',
    background: 'var(--accent-soft)',
    border: '1px solid var(--accent)',
  },
  publishText: { fontWeight: 700, fontSize: '0.88rem', color: 'var(--accent-hover)' },
};
