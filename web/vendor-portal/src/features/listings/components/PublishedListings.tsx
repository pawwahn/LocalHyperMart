import { formatSearchNamesForUi, MAX_PRODUCT_IMAGES, productImageSlotIndexes } from '@hlm-catalog';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Button, Card, ConfirmDialog } from '@/shared/ui';
import { VendorEmpty } from '@/shared/VendorCommerceUx';
import type { DraftPricing, ListingView, UploadedMedia } from '../api/listingsApi';
import { TableScrollShell } from './TableScrollShell';
import { SortableTh } from './SortableTh';
import { TablePager } from './TablePager';
import {
  PAGE_SIZES,
  compareNumber,
  compareText,
  pageWindow,
  parseSortNumber,
  toggleSort,
  type SortState,
} from './tableControls';

type ListingStatusFilter = 'live' | 'hidden';
type ListingSortKey = 'name' | 'unit' | 'status' | 'sell' | 'mrp' | 'note';

type Props = {
  listings: ListingView[];
  filteredListings: ListingView[];
  query: string;
  onQueryChange: (value: string) => void;
  statusFilter: ListingStatusFilter;
  onStatusFilterChange: (value: ListingStatusFilter) => void;
  actionId: string | null;
  bulkBusy?: boolean;
  onToggle: (listing: ListingView) => void;
  onDelete: (listing: ListingView) => Promise<void>;
  onToggleOutOfStock: (listing: ListingView) => void;
  onHideSelected: (listingIds: string[]) => Promise<void>;
  onShowSelected: (listingIds: string[]) => Promise<void>;
  onDeleteSelected: (listingIds: string[]) => Promise<void>;
  onSavePricing: (listing: ListingView, draft: DraftPricing) => Promise<boolean>;
  onSaveBulkPricing: (
    items: Array<{ listing: ListingView; draft: DraftPricing }>,
  ) => Promise<boolean>;
  onUploadPhoto: (file: File) => Promise<UploadedMedia>;
  onSavePhotos: (listing: ListingView, images: UploadedMedia[]) => Promise<boolean>;
};

const LISTING_VIEW_TABS: Array<{ id: ListingStatusFilter; label: string; hint: string }> = [
  {
    id: 'live',
    label: 'Live in town',
    hint: 'Buyers can see and order these in your town shop.',
  },
  {
    id: 'hidden',
    label: 'Hidden',
    hint: 'Not visible to buyers — show again when you are ready.',
  },
];

function moneyValue(label: string | null | undefined): number | null {
  if (!label) return null;
  const n = Number(String(label).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : null;
}

export function PublishedListings({
  listings,
  filteredListings,
  query,
  onQueryChange,
  statusFilter,
  onStatusFilterChange,
  actionId,
  bulkBusy = false,
  onToggle,
  onDelete,
  onToggleOutOfStock,
  onHideSelected,
  onShowSelected,
  onDeleteSelected,
  onSavePricing,
  onSaveBulkPricing,
  onUploadPhoto,
  onSavePhotos,
}: Props) {
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [sort, setSort] = useState<SortState<ListingSortKey>>({ key: 'name', dir: 'asc' });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<DraftPricing | null>(null);
  const [imageListingId, setImageListingId] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [pendingSlot, setPendingSlot] = useState<number | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [pendingDelete, setPendingDelete] = useState<ListingView | null>(null);
  const [pendingBulkDelete, setPendingBulkDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [bulkEditIds, setBulkEditIds] = useState<string[] | null>(null);
  const [bulkDrafts, setBulkDrafts] = useState<Record<string, DraftPricing>>({});
  const [bulkSaveBusy, setBulkSaveBusy] = useState(false);
  const liveCount = listings.filter((l) => l.active).length;
  const hiddenCount = listings.length - liveCount;
  const imageListing = imageListingId
    ? listings.find((l) => l.id === imageListingId) ?? null
    : null;

  function draftFromListing(listing: ListingView): DraftPricing {
    return {
      vendorMrp: listing.vendorMrp,
      price: listing.price,
      discountPrice: listing.discountPrice,
      vendorNote: listing.note,
      searchNames: listing.searchNames,
    };
  }

  function startEdit(listing: ListingView) {
    cancelBulkEdit();
    setEditingId(listing.id);
    setEditDraft(draftFromListing(listing));
  }

  function cancelEdit() {
    setEditingId(null);
    setEditDraft(null);
  }

  function cancelBulkEdit() {
    setBulkEditIds(null);
    setBulkDrafts({});
    setBulkSaveBusy(false);
  }

  function startBulkEdit() {
    if (selectedIds.length === 0) return;
    cancelEdit();
    const drafts: Record<string, DraftPricing> = {};
    for (const id of selectedIds) {
      const listing = listings.find((l) => l.id === id);
      if (listing) drafts[id] = draftFromListing(listing);
    }
    setBulkDrafts(drafts);
    setBulkEditIds([...selectedIds]);
  }

  async function saveBulkEdit() {
    if (!bulkEditIds?.length) return;
    const items = bulkEditIds.flatMap((id) => {
      const listing = listings.find((l) => l.id === id);
      const draft = bulkDrafts[id];
      return listing && draft ? [{ listing, draft }] : [];
    });
    if (items.length === 0) return;
    setBulkSaveBusy(true);
    try {
      const ok = await onSaveBulkPricing(items);
      if (ok) {
        cancelBulkEdit();
        setSelected({});
      }
    } finally {
      setBulkSaveBusy(false);
    }
  }

  function rowDraft(listing: ListingView): DraftPricing | null {
    if (bulkEditIds?.includes(listing.id)) {
      return bulkDrafts[listing.id] ?? null;
    }
    if (editingId === listing.id && editDraft) return editDraft;
    return null;
  }

  function patchRowDraft(listing: ListingView, patch: Partial<DraftPricing>) {
    if (bulkEditIds?.includes(listing.id)) {
      setBulkDrafts((prev) => ({
        ...prev,
        [listing.id]: { ...(prev[listing.id] ?? draftFromListing(listing)), ...patch },
      }));
      return;
    }
    if (editingId === listing.id && editDraft) {
      setEditDraft({ ...editDraft, ...patch });
    }
  }

  async function saveEdit(listing: ListingView) {
    if (!editDraft) return;
    const ok = await onSavePricing(listing, editDraft);
    if (ok) cancelEdit();
  }

  function mediaFromUrl(url: string): UploadedMedia | null {
    const mediaId = url.split('/').filter(Boolean).at(-2) ?? '';
    if (!mediaId || mediaId === 'content') return null;
    return { mediaId, url };
  }

  /** Filled photos in order (custom listing images, else catalog). */
  function filledPhotos(listing: ListingView): UploadedMedia[] {
    const urls = listing.customImages
      ? listing.listingImageUrls ?? []
      : listing.masterImageUrls ?? listing.imageUrls ?? [];
    return urls
      .map((url) => mediaFromUrl(url))
      .filter((m): m is UploadedMedia => Boolean(m?.mediaId && m.url))
      .slice(0, MAX_PRODUCT_IMAGES);
  }

  async function replaceSlot(slotIndex: number, file: File | undefined) {
    if (!imageListing || !file) return;
    setImageBusy(true);
    setImageError(null);
    try {
      const base = filledPhotos(imageListing);
      const uploaded = await onUploadPhoto(file);
      if (!uploaded.mediaId || !uploaded.url) {
        throw new Error('Upload did not return a media URL');
      }
      if (slotIndex < base.length) {
        base[slotIndex] = uploaded;
      } else if (slotIndex === base.length && base.length < MAX_PRODUCT_IMAGES) {
        base.push(uploaded);
      } else {
        throw new Error('Fill earlier photo slots first');
      }
      const ok = await onSavePhotos(imageListing, base);
      if (!ok) setImageError('Could not save photo for this listing');
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'Could not replace photo');
    } finally {
      setImageBusy(false);
      setPendingSlot(null);
    }
  }

  async function removeSlot(slotIndex: number) {
    if (!imageListing?.customImages) return;
    setImageBusy(true);
    setImageError(null);
    try {
      const next = filledPhotos(imageListing).filter((_, i) => i !== slotIndex);
      const ok = await onSavePhotos(imageListing, next);
      if (!ok) setImageError('Could not remove photo');
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'Could not remove photo');
    } finally {
      setImageBusy(false);
    }
  }

  async function onClearImages() {
    if (!imageListing) return;
    setImageBusy(true);
    setImageError(null);
    try {
      const ok = await onSavePhotos(imageListing, []);
      if (!ok) setImageError('Could not restore catalog photos');
    } catch (err) {
      setImageError(err instanceof Error ? err.message : 'Could not restore catalog photos');
    } finally {
      setImageBusy(false);
    }
  }

  useEffect(() => {
    setPage(0);
    setSelected({});
    cancelBulkEdit();
    cancelEdit();
  }, [query, statusFilter, pageSize, sort]);

  const activeView = LISTING_VIEW_TABS.find((t) => t.id === statusFilter) ?? LISTING_VIEW_TABS[0];
  const onLiveTab = statusFilter === 'live';

  useEffect(() => {
    setImageError(null);
    setPendingSlot(null);
  }, [imageListingId]);

  const sortedListings = useMemo(() => {
    const rows = [...filteredListings];
    const dir = sort.dir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      let cmp = 0;
      switch (sort.key) {
        case 'name':
          cmp = compareText(a.name, b.name);
          break;
        case 'unit':
          cmp = compareText(a.unit, b.unit);
          break;
        case 'status':
          cmp = Number(a.active) - Number(b.active);
          break;
        case 'sell':
          cmp = compareNumber(
            moneyValue(a.effectiveLabel) ?? parseSortNumber(a.price),
            moneyValue(b.effectiveLabel) ?? parseSortNumber(b.price),
          );
          break;
        case 'mrp':
          cmp = compareNumber(
            moneyValue(a.mrpLabel) ?? parseSortNumber(a.vendorMrp),
            moneyValue(b.mrpLabel) ?? parseSortNumber(b.vendorMrp),
          );
          break;
        case 'note':
          cmp = compareText(a.note || '', b.note || '');
          break;
        default:
          cmp = 0;
      }
      if (cmp === 0) cmp = compareText(a.name, b.name);
      return cmp * dir;
    });
    return rows;
  }, [filteredListings, sort]);

  const { total, totalPages, safePage, from, to, pageItems } = useMemo(
    () => pageWindow(sortedListings, page, pageSize),
    [sortedListings, page, pageSize],
  );

  function onSort(column: ListingSortKey) {
    setSort((prev) => toggleSort(prev, column));
  }

  const selectedIds = useMemo(
    () => Object.keys(selected).filter((id) => selected[id]),
    [selected],
  );
  const selectedCount = selectedIds.length;
  const inBulkEdit = Boolean(bulkEditIds?.length);
  const multiSelected = selectedCount > 1;
  const pageSelectedCount = pageItems.filter((l) => selected[l.id]).length;
  const allPageSelected = pageItems.length > 0 && pageSelectedCount === pageItems.length;

  function toggleRow(listingId: string, checked: boolean) {
    setSelected((prev) => ({ ...prev, [listingId]: checked }));
  }

  function togglePage(checked: boolean) {
    setSelected((prev) => {
      const next = { ...prev };
      for (const row of pageItems) {
        if (checked) next[row.id] = true;
        else delete next[row.id];
      }
      return next;
    });
    if (checked && editingId) cancelEdit();
    if (checked && inBulkEdit) cancelBulkEdit();
  }

  async function handleHideSelected() {
    if (!onLiveTab || selectedIds.length === 0) return;
    await onHideSelected(selectedIds);
    setSelected({});
  }

  async function handleShowSelected() {
    if (onLiveTab || selectedIds.length === 0) return;
    await onShowSelected(selectedIds);
    setSelected({});
  }

  async function handleDeleteSelected() {
    if (selectedIds.length === 0 || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await onDeleteSelected(selectedIds);
      setSelected({});
      setPendingBulkDelete(false);
    } finally {
      setDeleteBusy(false);
    }
  }

  if (listings.length === 0) {
    return (
      <Card className="vp-toolbar" style={{ padding: '0.5rem' }}>
        <VendorEmpty
          title="Nothing in your town listing yet"
          hint="Open Add products, pick items from the catalog, set prices, and publish for buyers in your town."
        />
      </Card>
    );
  }

  return (
    <Card elevated className="vp-toolbar" style={styles.card}>
      <div style={styles.head}>
        <div>
          <h3 style={styles.title}>My town listings</h3>
          <p style={styles.hint}>
            {listings.length} published · {liveCount} live · {hiddenCount} hidden
          </p>
        </div>
      </div>

      <div style={styles.viewTabs} role="tablist" aria-label="Live or hidden listings">
        {LISTING_VIEW_TABS.map((tab) => {
          const count = tab.id === 'live' ? liveCount : hiddenCount;
          const active = statusFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              style={active ? styles.viewTabActive : styles.viewTab}
              onClick={() => onStatusFilterChange(tab.id)}
            >
              {tab.label}
              <span style={styles.viewTabCount}>{count}</span>
            </button>
          );
        })}
      </div>
      <p style={styles.viewHint}>{activeView.hint}</p>

      <div style={styles.toolbar}>
        <input
          style={styles.search}
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search name, product ID, other names, category…"
          aria-label="Search town listings"
        />
        <select
          style={styles.select}
          value={pageSize}
          onChange={(e) => setPageSize(Number(e.target.value))}
          aria-label="Rows per page"
        >
          {PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {size} / page
            </option>
          ))}
        </select>
      </div>

      {selectedCount > 0 ? (
        <div style={styles.bulkBar}>
          <span style={styles.bulkText}>{selectedCount} selected on this tab</span>
          <div style={styles.bulkActions}>
            {inBulkEdit ? (
              <>
                <Button
                  size="sm"
                  disabled={bulkBusy || bulkSaveBusy}
                  onClick={() => void saveBulkEdit()}
                >
                  {bulkSaveBusy ? 'Saving…' : `Bulk save (${bulkEditIds?.length ?? 0})`}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={bulkSaveBusy}
                  onClick={cancelBulkEdit}
                >
                  Cancel edit
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                disabled={bulkBusy || Boolean(editingId) || selectedCount === 0}
                onClick={startBulkEdit}
              >
                Bulk edit ({selectedCount})
              </Button>
            )}
            {onLiveTab ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={bulkBusy || bulkSaveBusy || inBulkEdit || selectedCount === 0}
                onClick={() => void handleHideSelected()}
              >
                {bulkBusy ? 'Updating…' : `Hide selected (${selectedCount})`}
              </Button>
            ) : (
              <Button
                size="sm"
                disabled={bulkBusy || bulkSaveBusy || inBulkEdit || selectedCount === 0}
                onClick={() => void handleShowSelected()}
              >
                {bulkBusy ? 'Updating…' : `Show selected (${selectedCount})`}
              </Button>
            )}
            <Button
              size="sm"
              variant="danger"
              disabled={bulkBusy || bulkSaveBusy || inBulkEdit || deleteBusy || selectedCount === 0}
              onClick={() => setPendingBulkDelete(true)}
            >
              {deleteBusy ? 'Deleting…' : `Delete selected (${selectedCount})`}
            </Button>
          </div>
        </div>
      ) : null}

      {filteredListings.length === 0 ? (
        <VendorEmpty
          title="No matches on this tab"
          hint={
            query.trim()
              ? 'Clear search or try the other Live / Hidden tab.'
              : onLiveTab
                ? liveCount === 0
                  ? 'Nothing is live yet — use Hidden to show items, or publish from Add products.'
                  : 'No live listings on this page.'
                : hiddenCount === 0
                  ? 'Everything you published is live for buyers.'
                  : 'No hidden listings on this page.'
          }
        />
      ) : (
        <TableScrollShell label="My listings table" maxHeight="min(68vh, 720px)">
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.thCheck}>
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    disabled={bulkBusy || bulkSaveBusy || Boolean(editingId) || inBulkEdit}
                    onChange={(e) => togglePage(e.target.checked)}
                    aria-label="Select all on this page"
                  />
                </th>
                <th style={styles.thPhoto}>Photo</th>
                <SortableTh
                  label="Product"
                  column="name"
                  sort={sort}
                  onSort={onSort}
                  style={styles.thProduct}
                />
                <th style={styles.th}>ID</th>
                <SortableTh label="Unit" column="unit" sort={sort} onSort={onSort} style={styles.th} />
                <SortableTh
                  label="MRP"
                  column="mrp"
                  sort={sort}
                  onSort={onSort}
                  align="right"
                  style={styles.thRight}
                />
                <SortableTh
                  label="Sell"
                  column="sell"
                  sort={sort}
                  onSort={onSort}
                  align="right"
                  style={styles.thRight}
                />
                <SortableTh label="Note" column="note" sort={sort} onSort={onSort} style={styles.th} />
                <th style={styles.th}>Other names</th>
                <th style={styles.thAction}>Action</th>
              </tr>
            </thead>
            <tbody>
              {pageItems.map((listing) => {
                const busy = actionId === listing.id || bulkBusy || bulkSaveBusy;
                const checked = Boolean(selected[listing.id]);
                const draft = rowDraft(listing);
                const editing = draft != null;
                const cellBg = {
                  background: editing
                    ? 'var(--accent-soft)'
                    : checked
                      ? 'var(--accent-soft)'
                      : 'var(--bg-elevated)',
                  backgroundClip: 'padding-box' as const,
                };
                const editDisabled = busy || inBulkEdit || Boolean(editingId) || multiSelected;
                return (
                  <tr key={listing.id} style={styles.tr}>
                    <td style={{ ...styles.tdCheck, ...cellBg }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={busy || Boolean(editingId) || inBulkEdit}
                        onChange={(e) => toggleRow(listing.id, e.target.checked)}
                        aria-label={`Select ${listing.name}`}
                      />
                    </td>
                    <td style={{ ...styles.tdPhoto, ...cellBg }}>
                      <button
                        type="button"
                        style={styles.thumbBtn}
                        onClick={() => setImageListingId(listing.id)}
                        aria-label={`Manage photos for ${listing.name}`}
                        title={listing.customImages ? 'Custom photos' : 'Catalog photos (click to replace)'}
                      >
                        {listing.imageUrls?.[0] ? (
                          <img src={listing.imageUrls[0]} alt="" style={styles.thumb} />
                        ) : (
                          <span style={styles.thumbEmpty}>📦</span>
                        )}
                        {listing.customImages ? <span style={styles.customDot} /> : null}
                        {listing.buyerOutOfStock ? <span style={styles.oosDot} title="Out of stock for buyers" /> : null}
                      </button>
                    </td>
                    <td style={{ ...styles.tdProduct, ...cellBg }} title={`${listing.name}${listing.parentCategory || listing.category ? ` · ${listing.parentCategory ? `${listing.parentCategory} › ${listing.category}` : listing.category}` : ''}`}>
                      <div style={styles.productCell}>
                        <strong style={styles.name}>{listing.name}</strong>
                        {listing.buyerOutOfStock && onLiveTab ? (
                          <span style={styles.oosChip}>Out of stock for buyers</span>
                        ) : null}
                      </div>
                    </td>
                    <td style={{ ...styles.productId, ...cellBg }} title={listing.productCode || listing.masterItemId}>
                      {listing.productCode || listing.masterItemId}
                    </td>
                    <td style={{ ...styles.tdMuted, ...cellBg }}>{listing.unit}</td>
                    <td style={{ ...styles.tdRight, ...cellBg }}>
                      {editing && draft ? (
                        <input
                          style={styles.cellInput}
                          inputMode="decimal"
                          value={draft.vendorMrp}
                          onChange={(e) => patchRowDraft(listing, { vendorMrp: e.target.value })}
                          aria-label={`${listing.name} MRP`}
                        />
                      ) : (
                        listing.mrpLabel ?? '—'
                      )}
                    </td>
                    <td style={{ ...styles.tdRight, ...cellBg }}>
                      {editing && draft ? (
                        <input
                          style={styles.cellInput}
                          inputMode="decimal"
                          value={draft.price}
                          onChange={(e) => patchRowDraft(listing, { price: e.target.value })}
                          aria-label={`${listing.name} sell price`}
                        />
                      ) : (
                        listing.priceLabel
                      )}
                    </td>
                    <td style={{ ...styles.tdMuted, ...cellBg }} title={listing.note || undefined}>
                      {editing && draft ? (
                        <input
                          style={styles.cellInputWide}
                          value={draft.vendorNote}
                          onChange={(e) => patchRowDraft(listing, { vendorNote: e.target.value })}
                          placeholder="Note"
                          aria-label={`${listing.name} note`}
                        />
                      ) : (
                        listing.note || '—'
                      )}
                    </td>
                    <td
                      style={{ ...styles.tdMuted, ...cellBg }}
                      title={formatSearchNamesForUi(listing.searchNames) || undefined}
                    >
                      {editing && draft ? (
                        <input
                          style={styles.cellInputWide}
                          value={draft.searchNames}
                          onChange={(e) => patchRowDraft(listing, { searchNames: e.target.value })}
                          placeholder="bru coffee, green label"
                          aria-label={`${listing.name} other names`}
                        />
                      ) : (
                        formatSearchNamesForUi(listing.searchNames) || '—'
                      )}
                    </td>
                    <td style={{ ...styles.tdAction, ...cellBg }}>
                      {editing && !inBulkEdit ? (
                        <div style={styles.actionRow}>
                          <Button size="sm" disabled={busy} onClick={() => void saveEdit(listing)}>
                            {busy ? '…' : 'Save'}
                          </Button>
                          <Button variant="ghost" size="sm" disabled={busy} onClick={cancelEdit}>
                            Cancel
                          </Button>
                        </div>
                      ) : inBulkEdit && bulkEditIds?.includes(listing.id) ? (
                        <span style={styles.bulkRowHint}>Bulk edit</span>
                      ) : (
                        <div style={styles.actionRow}>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={editDisabled}
                            onClick={() => startEdit(listing)}
                          >
                            Edit
                          </Button>
                          {onLiveTab ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={editDisabled}
                              onClick={() => onToggleOutOfStock(listing)}
                              title={
                                listing.buyerOutOfStock
                                  ? 'Allow buyers to add this item to cart again'
                                  : 'Keep visible in shop but block add to cart'
                              }
                            >
                              {listing.buyerOutOfStock ? 'In stock' : 'Out of stock'}
                            </Button>
                          ) : null}
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy || Boolean(editingId) || inBulkEdit}
                            onClick={() => onToggle(listing)}
                          >
                            {onLiveTab ? 'Hide' : 'Show'}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy || Boolean(editingId) || inBulkEdit}
                            onClick={() => setPendingDelete(listing)}
                          >
                            Delete
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableScrollShell>
      )}

      {filteredListings.length > 0 ? (
        <TablePager
          total={total}
          from={from}
          to={to}
          page={safePage}
          totalPages={totalPages}
          selectedLabel={selectedCount > 0 ? `${selectedCount} selected` : undefined}
          onPageChange={setPage}
        />
      ) : null}

      {imageListing ? (
        <div
          style={styles.modalBackdrop}
          role="presentation"
          onClick={() => setImageListingId(null)}
        >
          <div
            style={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="listing-images-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div style={styles.modalHead}>
              <div>
                <h3 id="listing-images-title" style={styles.modalTitle}>
                  Photos · {imageListing.name}
                </h3>
                <p style={styles.modalMeta}>
                  {filledPhotos(imageListing).length}/{MAX_PRODUCT_IMAGES} photos
                  {imageListing.customImages
                    ? ' · your listing only. Change or remove each slot separately.'
                    : ' · catalog photos. Change a slot to use your own photos for this shop.'}
                </p>
              </div>
              <button
                type="button"
                style={styles.modalClose}
                aria-label="Close"
                onClick={() => setImageListingId(null)}
              >
                ✕
              </button>
            </div>

            {imageError ? <p style={styles.imageError}>{imageError}</p> : null}

            <div style={styles.slotsRow}>
              {productImageSlotIndexes(filledPhotos(imageListing).length).map((index) => {
                const filled = filledPhotos(imageListing);
                const slot = filled[index] ?? null;
                const canAdd = !slot && index === filled.length;
                const canChange = Boolean(slot);
                const lockedEmpty = !slot && !canAdd;
                return (
                  <div key={`slot-${index}`} style={styles.slot}>
                    <div style={styles.slotLabel}>Photo {index + 1}</div>
                    <div
                      style={{
                        ...styles.slotFrame,
                        opacity: lockedEmpty ? 0.45 : 1,
                      }}
                    >
                      {slot ? (
                        <img src={slot.url} alt="" style={styles.thumbLarge} />
                      ) : (
                        <span style={styles.slotEmpty}>{lockedEmpty ? '—' : 'Empty'}</span>
                      )}
                      {!imageListing.customImages && slot ? (
                        <span style={styles.slotBadge}>Catalog</span>
                      ) : null}
                      {imageListing.customImages && slot ? (
                        <span style={styles.slotBadgeCustom}>Yours</span>
                      ) : null}
                    </div>
                    <div style={styles.slotActions}>
                      {canChange || canAdd ? (
                        <label
                          style={{
                            ...styles.slotBtn,
                            opacity: imageBusy ? 0.6 : 1,
                          }}
                        >
                          {imageBusy && pendingSlot === index
                            ? '…'
                            : canChange
                              ? 'Change this'
                              : 'Add photo'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            hidden
                            disabled={imageBusy}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              setPendingSlot(index);
                              void replaceSlot(index, file);
                            }}
                          />
                        </label>
                      ) : (
                        <span style={styles.slotHint}>Add photo {filled.length + 1} first</span>
                      )}
                      {imageListing.customImages && slot ? (
                        <button
                          type="button"
                          style={styles.slotBtnGhost}
                          disabled={imageBusy}
                          onClick={() => void removeSlot(index)}
                        >
                          Remove
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={styles.imageActions}>
              <Button
                type="button"
                variant="ghost"
                disabled={imageBusy || !imageListing.customImages}
                onClick={() => void onClearImages()}
              >
                Use catalog photos
              </Button>
              <Button type="button" variant="secondary" onClick={() => setImageListingId(null)}>
                Done
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete listing?"
        description={
          pendingDelete
            ? `Delete “${pendingDelete.name}”${pendingDelete.productCode ? ` (${pendingDelete.productCode})` : ''} from your shop only. The catalog item stays, and other shops are not changed.`
            : ''
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        danger
        busy={deleteBusy}
        onConfirm={() => {
          if (!pendingDelete || deleteBusy) return;
          setDeleteBusy(true);
          void onDelete(pendingDelete).finally(() => {
            setDeleteBusy(false);
            setPendingDelete(null);
          });
        }}
        onClose={() => {
          if (!deleteBusy) setPendingDelete(null);
        }}
      />

      <ConfirmDialog
        open={pendingBulkDelete}
        title={selectedCount === 1 ? 'Delete listing?' : 'Delete selected listings?'}
        description={
          selectedCount === 1
            ? 'Delete this listing from your shop only. The catalog item stays, and other shops are not changed.'
            : `Delete ${selectedCount} listings from your shop only. The catalog items stay, and other shops are not changed.`
        }
        confirmLabel={selectedCount === 1 ? 'Delete' : `Delete ${selectedCount}`}
        cancelLabel="Cancel"
        danger
        busy={deleteBusy}
        onConfirm={() => {
          void handleDeleteSelected();
        }}
        onClose={() => {
          if (!deleteBusy) setPendingBulkDelete(false);
        }}
      />
    </Card>
  );
}

const styles: Record<string, CSSProperties> = {
  card: { padding: '1rem', display: 'grid', gap: '0.65rem' },
  head: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' },
  title: { margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.05rem', fontWeight: 800 },
  hint: { margin: '0.2rem 0 0', color: 'var(--text-muted)', fontSize: '0.85rem' },
  viewTabs: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '0.35rem',
    padding: '0.25rem',
    borderRadius: 'var(--radius-lg)',
    border: '1px solid var(--border)',
    background: 'var(--bg-muted)',
  },
  viewTab: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.4rem',
    flexWrap: 'wrap',
    border: 'none',
    background: 'transparent',
    color: 'var(--text-muted)',
    borderRadius: 'var(--radius-md)',
    padding: '0.5rem 0.65rem',
    cursor: 'pointer',
    fontSize: '0.88rem',
    fontWeight: 700,
    fontFamily: 'inherit',
  },
  viewTabActive: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.4rem',
    flexWrap: 'wrap',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    borderRadius: 'var(--radius-md)',
    padding: '0.5rem 0.65rem',
    cursor: 'pointer',
    fontSize: '0.88rem',
    fontWeight: 800,
    fontFamily: 'inherit',
    boxShadow: 'var(--shadow-card)',
  },
  viewTabCount: {
    fontSize: '0.75rem',
    fontWeight: 700,
    color: 'var(--text-muted)',
    padding: '0.1rem 0.4rem',
    borderRadius: 999,
    background: 'var(--bg-muted)',
  },
  viewHint: {
    margin: 0,
    fontSize: '0.8rem',
    fontWeight: 600,
    color: 'var(--text-muted)',
    lineHeight: 1.35,
  },
  toolbar: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    gap: '0.5rem',
  },
  bulkBar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.5rem',
    padding: '0.45rem 0.65rem',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--border)',
    background: 'var(--bg-muted)',
  },
  bulkText: { fontSize: '0.85rem', fontWeight: 700, color: 'var(--text)' },
  bulkActions: { display: 'flex', flexWrap: 'wrap', gap: '0.4rem' },
  bulkRowHint: { fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 },
  thCheck: {
    position: 'sticky',
    top: 0,
    left: 0,
    zIndex: 7,
    background: 'var(--bg-muted)',
    backgroundClip: 'padding-box',
    padding: '0.45rem 0.35rem',
    textAlign: 'center',
    borderBottom: '1px solid var(--border)',
    width: 40,
    minWidth: 40,
  },
  tdCheck: {
    padding: '0.4rem 0.35rem',
    textAlign: 'center',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'middle',
    width: 40,
    minWidth: 40,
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
  thProduct: {
    position: 'sticky',
    top: 0,
    left: 0,
    background: 'var(--bg-muted)',
    backgroundClip: 'padding-box',
    zIndex: 6,
    minWidth: 180,
    boxShadow: '4px 0 8px -4px rgba(15, 23, 42, 0.18)',
  },
  th: {
    position: 'sticky',
    top: 0,
    background: 'var(--bg-muted)',
    backgroundClip: 'padding-box',
    zIndex: 4,
  },
  thRight: {
    position: 'sticky',
    top: 0,
    background: 'var(--bg-muted)',
    backgroundClip: 'padding-box',
    zIndex: 4,
    minWidth: 72,
  },
  thAction: {
    position: 'sticky',
    top: 0,
    right: 0,
    background: 'var(--bg-muted)',
    backgroundClip: 'padding-box',
    padding: '0.45rem 0.5rem',
    textAlign: 'right',
    fontWeight: 700,
    color: 'var(--text-muted)',
    zIndex: 6,
    borderBottom: '1px solid var(--border)',
    minWidth: 88,
    boxShadow: '-4px 0 8px -4px rgba(15, 23, 42, 0.18)',
  },
  tr: { minHeight: 48 },
  tdProduct: {
    position: 'sticky',
    left: 0,
    zIndex: 3,
    padding: '0.4rem 0.5rem',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'middle',
    minWidth: 180,
    minHeight: 48,
    boxSizing: 'border-box',
    boxShadow: '4px 0 8px -4px rgba(15, 23, 42, 0.18)',
  },
  productCell: {
    display: 'grid',
    gap: '0.1rem',
    minWidth: 0,
  },
  name: {
    display: 'block',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    maxWidth: '100%',
    lineHeight: 1.25,
  },
  category: {
    display: 'block',
    fontSize: '0.72rem',
    fontWeight: 600,
    color: 'var(--text-muted)',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    maxWidth: '100%',
    lineHeight: 1.2,
  },
  td: {
    padding: '0.4rem 0.5rem',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'middle',
    whiteSpace: 'nowrap',
    height: 48,
    boxSizing: 'border-box',
  },
  productId: {
    padding: '0.4rem 0.5rem',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'middle',
    whiteSpace: 'nowrap',
    fontSize: '0.72rem',
    color: 'var(--text)',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    userSelect: 'text',
    height: 48,
    boxSizing: 'border-box',
  },
  tdMuted: {
    padding: '0.4rem 0.5rem',
    borderBottom: '1px solid var(--border)',
    color: 'var(--text-muted)',
    verticalAlign: 'middle',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    minWidth: 90,
    height: 48,
    boxSizing: 'border-box',
  },
  tdRight: {
    padding: '0.4rem 0.5rem',
    borderBottom: '1px solid var(--border)',
    textAlign: 'right',
    fontWeight: 600,
    verticalAlign: 'middle',
    whiteSpace: 'nowrap',
    minWidth: 72,
    height: 48,
    boxSizing: 'border-box',
  },
  tdAction: {
    position: 'sticky',
    right: 0,
    zIndex: 3,
    padding: '0.25rem 0.4rem',
    borderBottom: '1px solid var(--border)',
    textAlign: 'right',
    verticalAlign: 'middle',
    minWidth: 140,
    height: 48,
    boxSizing: 'border-box',
    boxShadow: '-4px 0 8px -4px rgba(15, 23, 42, 0.18)',
  },
  actionRow: { display: 'flex', gap: '0.25rem', justifyContent: 'flex-end', flexWrap: 'wrap' },
  cellInput: {
    width: 72,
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
    minWidth: 80,
    height: 30,
    boxSizing: 'border-box',
    padding: '0.25rem 0.35rem',
    borderRadius: 6,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--text)',
    fontSize: '0.82rem',
  },
  on: {
    fontSize: '0.65rem',
    color: '#047857',
    background: 'var(--success-soft)',
    borderRadius: 'var(--radius-full)',
    padding: '0.1rem 0.4rem',
    fontWeight: 700,
  },
  off: {
    fontSize: '0.65rem',
    color: '#92400e',
    background: 'var(--warning-soft)',
    borderRadius: 'var(--radius-full)',
    padding: '0.1rem 0.4rem',
    fontWeight: 700,
  },
  empty: { margin: '0.35rem 0 0', color: 'var(--text-muted)' },
  thPhoto: {
    position: 'sticky',
    top: 0,
    zIndex: 2,
    background: 'var(--bg-elevated)',
    textAlign: 'left',
    padding: '0.45rem 0.5rem',
    borderBottom: '1px solid var(--border)',
    width: 56,
  },
  tdPhoto: {
    padding: '0.35rem 0.5rem',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'middle',
    width: 56,
  },
  thumbBtn: {
    position: 'relative',
    width: 40,
    height: 40,
    borderRadius: 8,
    border: '1px solid var(--border)',
    padding: 0,
    overflow: 'hidden',
    cursor: 'pointer',
    background: 'var(--bg)',
  },
  thumb: { width: '100%', height: '100%', objectFit: 'cover', display: 'block' },
  thumbEmpty: { display: 'grid', placeItems: 'center', height: '100%', fontSize: '1rem' },
  oosChip: {
    display: 'inline-block',
    marginTop: '0.15rem',
    fontSize: '0.68rem',
    fontWeight: 700,
    color: '#9a3412',
    background: '#ffedd5',
    border: '1px solid #fdba74',
    borderRadius: 6,
    padding: '0.08rem 0.35rem',
    width: 'fit-content',
  },
  oosDot: {
    position: 'absolute',
    bottom: 3,
    left: 3,
    width: 8,
    height: 8,
    borderRadius: 999,
    background: '#ea580c',
    border: '1px solid #fff',
    boxShadow: '0 0 0 1px rgba(234, 88, 12, 0.35)',
  },
  customDot: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 8,
    height: 8,
    borderRadius: 999,
    background: 'var(--accent)',
    border: '1px solid #fff',
  },
  modalBackdrop: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(15, 23, 42, 0.45)',
    zIndex: 90,
    display: 'grid',
    placeItems: 'center',
    padding: '1rem',
  },
  modal: {
    width: 'min(36rem, 100%)',
    background: 'var(--bg-elevated)',
    borderRadius: 14,
    padding: '0.85rem 0.9rem',
    display: 'grid',
    gap: '0.55rem',
    boxShadow: 'var(--shadow-elevated)',
  },
  modalHead: { display: 'flex', justifyContent: 'space-between', gap: '0.75rem' },
  modalTitle: { margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.05rem', fontWeight: 800 },
  modalMeta: { margin: '0.25rem 0 0', color: 'var(--text-muted)', fontSize: '0.82rem' },
  modalClose: {
    width: 32,
    height: 32,
    borderRadius: 999,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    cursor: 'pointer',
  },
  thumbsRow: { display: 'flex', flexWrap: 'wrap', gap: '0.55rem' },
  slotsRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(5.75rem, 1fr))',
    gap: '0.4rem',
    maxHeight: 'min(24rem, 58vh)',
    overflowY: 'auto',
  },
  slot: { display: 'grid', gap: '0.35rem', justifyItems: 'stretch' },
  slotLabel: {
    fontSize: '0.72rem',
    fontWeight: 700,
    color: 'var(--text-muted)',
    letterSpacing: '0.02em',
    textTransform: 'uppercase' as const,
  },
  slotFrame: {
    position: 'relative',
    width: '100%',
    aspectRatio: '1 / 1',
    borderRadius: 10,
    border: '1px solid var(--border)',
    overflow: 'hidden',
    background: 'var(--bg)',
  },
  slotEmpty: {
    display: 'grid',
    placeItems: 'center',
    height: '100%',
    color: 'var(--text-muted)',
    fontSize: '0.8rem',
    fontWeight: 600,
  },
  slotBadge: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    fontSize: '0.65rem',
    fontWeight: 700,
    padding: '0.12rem 0.35rem',
    borderRadius: 999,
    background: 'rgba(15, 23, 42, 0.72)',
    color: '#fff',
  },
  slotBadgeCustom: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    fontSize: '0.65rem',
    fontWeight: 700,
    padding: '0.12rem 0.35rem',
    borderRadius: 999,
    background: 'var(--accent)',
    color: '#fff',
  },
  slotActions: { display: 'grid', gap: '0.25rem' },
  slotBtn: {
    display: 'grid',
    placeItems: 'center',
    padding: '0.4rem 0.35rem',
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--accent)',
    fontWeight: 700,
    fontSize: '0.78rem',
    cursor: 'pointer',
  },
  slotBtnGhost: {
    padding: '0.35rem 0.35rem',
    borderRadius: 8,
    border: '1px solid transparent',
    background: 'transparent',
    color: 'var(--text-muted)',
    fontWeight: 600,
    fontSize: '0.75rem',
    cursor: 'pointer',
  },
  slotHint: {
    fontSize: '0.7rem',
    color: 'var(--text-muted)',
    textAlign: 'center' as const,
    lineHeight: 1.3,
  },
  imageError: {
    margin: 0,
    padding: '0.55rem 0.7rem',
    borderRadius: 8,
    background: 'var(--danger-soft, #fef2f2)',
    color: 'var(--danger, #b91c1c)',
    fontSize: '0.82rem',
  },
  thumbLarge: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
  },
  uploadTile: {
    width: 96,
    height: 96,
    borderRadius: 10,
    border: '1px dashed var(--border)',
    display: 'grid',
    placeItems: 'center',
    cursor: 'pointer',
    fontWeight: 700,
    color: 'var(--accent)',
    fontSize: '0.85rem',
    background: 'var(--bg)',
  },
  imageActions: { display: 'flex', justifyContent: 'space-between', gap: '0.5rem' },
};
