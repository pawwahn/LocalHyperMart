import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/shared/auth/AuthContext';
import { ApiError } from '@/shared/api/http';
import { pageWindow } from '@/shared/table';
import {
  bulkPublishListings,
  deleteListing,
  enrichListingsWithCategory,
  emptyDraft,
  fetchCategories,
  fetchMasterItemsPage,
  fetchMyListings,
  listingToMasterItemView,
  parseDraftPricing,
  setListingImages,
  updateListingActive,
  updateListingBuyerOutOfStock,
  updateListingPricing,
  uploadListingImage,
  type CategoryView,
  type DraftPricing,
  type ListingView,
  type MasterItemView,
  type UploadedMedia,
} from '../api/listingsApi';

type CatalogStatusFilter = 'all' | 'not_listed' | 'live' | 'hidden';
type CatalogImageFilter = 'all' | 'with' | 'without';

type ListingsCache = {
  vendorId: string;
  listings: ListingView[];
  categories: CategoryView[];
  drafts: Record<string, DraftPricing>;
  selected: Record<string, boolean>;
  adminTotal: number;
};

export type PublishFailure = { masterItemId: string; name: string; message: string };

export type PublishResult =
  | { ok: true; count: number; failed: number; failures: PublishFailure[] }
  | { ok: false };

function publishFailureRows(
  masterItems: { id: string; name: string }[],
  errors: Record<string, string>,
): PublishFailure[] {
  return Object.entries(errors).map(([masterItemId, message]) => {
    const name = masterItems.find((m) => m.id === masterItemId)?.name ?? 'Product';
    const prefix = `${name}: `;
    const detail = message.startsWith(prefix) ? message.slice(prefix.length) : message;
    return { masterItemId, name, message: detail };
  });
}

let listingsCache: ListingsCache | null = null;

function cacheFor(vendorId: string): ListingsCache | null {
  if (!listingsCache || listingsCache.vendorId !== vendorId) return null;
  // Drop stale cache shapes after listing-image fields were added.
  const sample = listingsCache.listings[0] as ListingView | undefined;
  if (sample && !Array.isArray(sample.imageUrls)) {
    listingsCache = null;
    return null;
  }
  return listingsCache;
}

function listingMatchesCatalogFilters(
  listing: ListingView,
  categoryId: string,
  query: string,
  imageFilter: CatalogImageFilter,
): boolean {
  if (
    categoryId !== 'all' &&
    listing.categoryId !== categoryId &&
    listing.parentCategoryId !== categoryId &&
    listing.category !== categoryId
  ) {
    return false;
  }
  const hasImage = listing.imageUrls.length > 0 || listing.masterImageUrls.length > 0;
  if (imageFilter === 'with' && !hasImage) return false;
  if (imageFilter === 'without' && hasImage) return false;
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    listing.name.toLowerCase().includes(q) ||
    listing.searchNames.toLowerCase().includes(q) ||
    listing.category.toLowerCase().includes(q) ||
    listing.unit.toLowerCase().includes(q) ||
    listing.masterItemId.toLowerCase().includes(q) ||
    listing.productCode.toLowerCase().includes(q)
  );
}

function rememberMasters(store: Map<string, MasterItemView>, items: MasterItemView[]) {
  for (const item of items) store.set(item.id, item);
}

export function useVendorListings() {
  const { session } = useAuth();
  const cached = session ? cacheFor(session.vendorId) : null;
  const [listings, setListings] = useState<ListingView[]>(cached?.listings ?? []);
  const [categories, setCategories] = useState<CategoryView[]>(cached?.categories ?? []);
  const [masterItems, setMasterItems] = useState<MasterItemView[]>([]);
  const [adminTotal, setAdminTotal] = useState(cached?.adminTotal ?? 0);
  const [catalogTotal, setCatalogTotal] = useState(0);
  const [catalogPage, setCatalogPage] = useState(0);
  const [catalogPageSize, setCatalogPageSize] = useState(25);
  const [categoryId, setCategoryId] = useState<string>('all');
  const [catalogQuery, setCatalogQuery] = useState('');
  const [debouncedCatalogQuery, setDebouncedCatalogQuery] = useState('');
  const [catalogStatus, setCatalogStatus] = useState<CatalogStatusFilter>('all');
  const [catalogImageFilter, setCatalogImageFilter] = useState<CatalogImageFilter>('all');
  const [listingQuery, setListingQuery] = useState('');
  const [listingStatus, setListingStatus] = useState<'live' | 'hidden'>('live');
  const [selected, setSelected] = useState<Record<string, boolean>>(cached?.selected ?? {});
  const [drafts, setDrafts] = useState<Record<string, DraftPricing>>(cached?.drafts ?? {});
  const [loading, setLoading] = useState(!cached);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [listingsReady, setListingsReady] = useState(Boolean(cached));
  const [saving, setSaving] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const pendingRestoreRef = useRef<{
    failedIds: string[];
    drafts: Record<string, DraftPricing>;
    errors: Record<string, string>;
  } | null>(null);
  const mastersByIdRef = useRef(new Map<string, MasterItemView>());
  const catalogRequestRef = useRef(0);

  const reload = useCallback(async () => {
    if (!session) return;
    const soft = Boolean(cacheFor(session.vendorId));
    if (!soft) setLoading(true);
    setError(null);
    try {
      // Listings and categories are enough to open the page. Catalog rows load one page at a time.
      const [listResult, catsResult, countResult] = await Promise.allSettled([
        fetchMyListings(session.accessToken, session.vendorId),
        fetchCategories(session.accessToken),
        fetchMasterItemsPage(session.accessToken, { page: 0, size: 1 }),
      ]);

      if (listResult.status === 'rejected') {
        throw listResult.reason;
      }

      const list = enrichListingsWithCategory(listResult.value, []);
      setListings(list);

      const nextAdminTotal =
        countResult.status === 'fulfilled'
          ? countResult.value.totalElements
          : (cacheFor(session.vendorId)?.adminTotal ?? 0);
      if (countResult.status === 'fulfilled') {
        setAdminTotal(nextAdminTotal);
      }

      let nextCategories: CategoryView[];
      if (catsResult.status === 'fulfilled' && catsResult.value.length > 0) {
        nextCategories = catsResult.value;
        setCategories(nextCategories);
      } else {
        const derived = new Map<string, CategoryView>();
        for (const listing of list) {
          const key = listing.categoryId || listing.category || 'other';
          if (!derived.has(key)) {
            derived.set(key, {
              id: key,
              name: listing.category || 'Other',
              parentId: listing.parentCategoryId || null,
              parentName: listing.parentCategory || null,
            });
          }
        }
        nextCategories = [...derived.values()].sort((a, b) => a.name.localeCompare(b.name));
        setCategories(nextCategories);
      }

      const nextDrafts: Record<string, DraftPricing> = { ...(cacheFor(session.vendorId)?.drafts ?? {}) };
      const nextSelected: Record<string, boolean> = { ...(cacheFor(session.vendorId)?.selected ?? {}) };
      for (const existing of list) {
        nextSelected[existing.masterItemId] = existing.active;
        nextDrafts[existing.masterItemId] = {
          vendorMrp: existing.vendorMrp,
          price: existing.price,
          discountPrice: existing.discountPrice,
          vendorNote: existing.note,
          searchNames: existing.searchNames,
        };
      }
      setDrafts(nextDrafts);
      setSelected(nextSelected);
      setListingsReady(true);
      listingsCache = {
        vendorId: session.vendorId,
        listings: list,
        categories: nextCategories,
        drafts: nextDrafts,
        selected: nextSelected,
        adminTotal: nextAdminTotal,
      };
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Failed to load catalog');
    } finally {
      setLoading(false);
    }
  }, [session]);

  const invalidateAndReload = useCallback(async () => {
    listingsCache = null;
    await reload();
  }, [reload]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // HMR can keep React state with old listing rows that lack image fields.
  useEffect(() => {
    if (listings.some((row) => !Array.isArray(row.imageUrls))) {
      listingsCache = null;
      void reload();
    }
  }, [listings, reload]);

  const listedByMaster = useMemo(() => {
    const map = new Map<string, ListingView>();
    for (const listing of listings) map.set(listing.masterItemId, listing);
    return map;
  }, [listings]);

  const visibleItems = masterItems;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedCatalogQuery(catalogQuery), 250);
    return () => window.clearTimeout(timer);
  }, [catalogQuery]);

  useEffect(() => {
    setCatalogPage(0);
  }, [categoryId, debouncedCatalogQuery, catalogStatus, catalogImageFilter, catalogPageSize]);

  useEffect(() => {
    if (!session || !listingsReady) return;
    const requestId = ++catalogRequestRef.current;
    const listedIds = new Set(listings.map((listing) => listing.masterItemId));
    const listedMatches = listings.filter((listing) =>
      listingMatchesCatalogFilters(listing, categoryId, debouncedCatalogQuery, catalogImageFilter),
    );
    const categoryFilter =
      categoryId !== 'all' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(categoryId)
        ? categoryId
        : undefined;
    const hasImages =
      catalogImageFilter === 'with' ? true : catalogImageFilter === 'without' ? false : undefined;

    setCatalogLoading(true);
    void (async () => {
      try {
        let nextItems: MasterItemView[] = [];
        let nextTotal = 0;

        if (catalogStatus === 'live' || catalogStatus === 'hidden') {
          const filtered = listedMatches
            .filter((listing) => (catalogStatus === 'live' ? listing.active : !listing.active))
            .map(listingToMasterItemView)
            .sort((a, b) => a.name.localeCompare(b.name));
          const windowed = pageWindow(filtered, catalogPage, catalogPageSize);
          nextItems = windowed.pageItems;
          nextTotal = windowed.total;
          if (windowed.safePage !== catalogPage) setCatalogPage(windowed.safePage);
        } else {
          const page = await fetchMasterItemsPage(session.accessToken, {
            page: catalogPage,
            size: catalogPageSize,
            sort: 'name',
            dir: 'asc',
            categoryId: categoryFilter,
            q: debouncedCatalogQuery,
            hasImages,
          });
          nextItems =
            catalogStatus === 'not_listed'
              ? page.items.filter((item) => !listedIds.has(item.id))
              : page.items;
          nextTotal =
            catalogStatus === 'not_listed'
              ? Math.max(0, page.totalElements - listedMatches.length)
              : page.totalElements;
        }

        if (requestId !== catalogRequestRef.current) return;
        rememberMasters(mastersByIdRef.current, nextItems);
        setMasterItems(nextItems);
        setCatalogTotal(nextTotal);
        setDrafts((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const item of nextItems) {
            if (next[item.id]) continue;
            const existing = listedIds.has(item.id)
              ? listings.find((listing) => listing.masterItemId === item.id)
              : undefined;
            next[item.id] = existing
              ? {
                  vendorMrp: existing.vendorMrp,
                  price: existing.price,
                  discountPrice: existing.discountPrice,
                  vendorNote: existing.note,
                  searchNames: existing.searchNames,
                }
              : emptyDraft(item.mrp);
            changed = true;
          }
          return changed ? next : prev;
        });
      } catch (err) {
        if (requestId !== catalogRequestRef.current) return;
        setError(err instanceof ApiError || err instanceof Error ? err.message : 'Failed to load catalog');
        setMasterItems([]);
        setCatalogTotal(0);
      } finally {
        if (requestId === catalogRequestRef.current) setCatalogLoading(false);
      }
    })();
  }, [
    session,
    listingsReady,
    listings,
    categoryId,
    debouncedCatalogQuery,
    catalogStatus,
    catalogImageFilter,
    catalogPage,
    catalogPageSize,
  ]);

  const visibleListings = useMemo(() => {
    const q = listingQuery.trim().toLowerCase();
    return listings.filter((listing) => {
      if (listingStatus === 'live' && !listing.active) return false;
      if (listingStatus === 'hidden' && listing.active) return false;
      if (!q) return true;
      return (
        listing.name.toLowerCase().includes(q) ||
        listing.category.toLowerCase().includes(q) ||
        listing.unit.toLowerCase().includes(q) ||
        listing.note.toLowerCase().includes(q) ||
        listing.searchNames.toLowerCase().includes(q) ||
        listing.masterItemId.toLowerCase().includes(q)
      );
    });
  }, [listings, listingQuery, listingStatus]);

  const selectedCount = useMemo(
    () => Object.values(selected).filter(Boolean).length,
    [selected],
  );

  const catalogStats = useMemo(() => {
    const inMyListing = listings.length;
    const live = listings.filter((l) => l.active).length;
    const hidden = inMyListing - live;
    const notListed = Math.max(0, adminTotal - inMyListing);
    return { adminTotal, inMyListing, live, hidden, notListed };
  }, [adminTotal, listings]);

  function masterById(masterItemId: string): MasterItemView | undefined {
    return mastersByIdRef.current.get(masterItemId) ?? masterItems.find((m) => m.id === masterItemId);
  }

  function toggleItem(masterItemId: string, checked: boolean) {
    setSelected((prev) => ({ ...prev, [masterItemId]: checked }));
    setRowErrors((prev) => {
      if (!prev[masterItemId]) return prev;
      const next = { ...prev };
      delete next[masterItemId];
      return next;
    });
    setDrafts((prev) => {
      if (prev[masterItemId]) return prev;
      const master = masterById(masterItemId);
      return { ...prev, [masterItemId]: emptyDraft(master?.mrp) };
    });
  }

  function updateDraft(masterItemId: string, patch: Partial<DraftPricing>) {
    setDrafts((prev) => ({
      ...prev,
      [masterItemId]: { ...(prev[masterItemId] ?? emptyDraft()), ...patch },
    }));
    setRowErrors((prev) => {
      if (!prev[masterItemId]) return prev;
      const next = { ...prev };
      delete next[masterItemId];
      return next;
    });
  }

  async function publishSelected(): Promise<PublishResult> {
    if (!session) return { ok: false };
    const ids = Object.entries(selected)
      .filter(([, on]) => on)
      .map(([id]) => id);
    if (ids.length === 0) {
      setError('Check at least one product as available');
      setRowErrors({});
      return { ok: false };
    }

    setSaving(true);
    setError(null);
    setNotice(null);
    setRowErrors({});

    const nextRowErrors: Record<string, string> = {};
    const payload: Array<{
      masterItemId: string;
      vendorMrp: number | null;
      price: number;
      discountPrice: number | null;
      vendorNote: string | null;
      searchNames: string | null;
    }> = [];

    for (const masterItemId of ids) {
      const master = masterById(masterItemId);
      const productName = master?.name ?? listedByMaster.get(masterItemId)?.name ?? 'Product';
      try {
        const draft = drafts[masterItemId] ?? emptyDraft(master?.mrp);
        const pricing = parseDraftPricing(draft, productName);
        payload.push({
          masterItemId,
          vendorMrp: pricing.vendorMrp,
          price: pricing.price,
          discountPrice: pricing.discountPrice,
          vendorNote: pricing.vendorNote,
          searchNames: pricing.searchNames,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : `${productName}: invalid pricing`;
        nextRowErrors[masterItemId] = message;
      }
    }

    const failedIds = Object.keys(nextRowErrors);
    if (payload.length === 0) {
      setRowErrors(nextRowErrors);
      const first = Object.values(nextRowErrors)[0];
      const count = failedIds.length;
      setError(
        count === 1
          ? first
          : `${count} products need fixing. First: ${first}`,
      );
      setSaving(false);
      return { ok: false };
    }

    const failedDrafts: Record<string, DraftPricing> = {};
    for (const id of failedIds) {
      if (drafts[id]) failedDrafts[id] = drafts[id];
    }

    try {
      await bulkPublishListings(session.accessToken, session.vendorId, payload);
      pendingRestoreRef.current = {
        failedIds,
        drafts: failedDrafts,
        errors: nextRowErrors,
      };
      if (failedIds.length > 0) {
        setRowErrors(nextRowErrors);
        const first = Object.values(nextRowErrors)[0];
        setNotice(
          payload.length === 1
            ? '1 product listed in your town.'
            : `${payload.length} products listed in your town.`,
        );
        setError(
          failedIds.length === 1
            ? `1 still needs fixing. ${first}`
            : `${failedIds.length} still need fixing. First: ${first}`,
        );
      } else {
        setNotice(
          payload.length === 1
            ? '1 product listed in your town.'
            : `${payload.length} products listed in your town.`,
        );
      }
      return {
        ok: true,
        count: payload.length,
        failed: failedIds.length,
        failures: publishFailureRows([...mastersByIdRef.current.values()], nextRowErrors),
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not publish listings';
      setError(message);
      // Backend may return "Rice: …" — attach to matching product row when possible.
      const matched = [...mastersByIdRef.current.values()].find((m) => message.startsWith(`${m.name}:`));
      setRowErrors({
        ...nextRowErrors,
        ...(matched ? { [matched.id]: message } : {}),
      });
      return { ok: false };
    } finally {
      setSaving(false);
    }
  }

  async function acknowledgePublish() {
    listingsCache = null;
    await reload();
    const pending = pendingRestoreRef.current;
    pendingRestoreRef.current = null;
    if (!pending || pending.failedIds.length === 0) return;
    setDrafts((prev) => ({ ...prev, ...pending.drafts }));
    setSelected((prev) => {
      const next = { ...prev };
      for (const id of pending.failedIds) next[id] = true;
      return next;
    });
    setRowErrors(pending.errors);
  }

  async function setSelectedListingsActive(listingIds: string[], active: boolean) {
    if (!session || listingIds.length === 0) return;
    const targets = listings.filter((l) => listingIds.includes(l.id) && l.active !== active);
    if (targets.length === 0) {
      setNotice(
        active
          ? 'Selected listings are already live in town.'
          : 'Selected listings are already hidden.',
      );
      return;
    }
    setActionId('bulk');
    setError(null);
    setNotice(null);
    try {
      const settled = await Promise.allSettled(
        targets.map((listing) =>
          updateListingActive(session.accessToken, session.vendorId, listing.id, active),
        ),
      );
      const updated: ListingView[] = [];
      const failures: string[] = [];
      for (let i = 0; i < settled.length; i += 1) {
        const result = settled[i];
        const name = targets[i]?.name ?? 'Product';
        if (result.status === 'fulfilled') {
          updated.push(result.value);
        } else {
          const msg =
            result.reason instanceof Error ? result.reason.message : 'Could not update listing';
          failures.push(`${name}: ${msg}`);
        }
      }
      applyListingUpdates(updated);
      if (failures.length > 0) {
        setError(
          updated.length > 0
            ? `${active ? 'Showed' : 'Hidden'} ${updated.length}; ${failures.length} failed:\n${failures.join('\n')}`
            : failures.join('\n'),
        );
        return;
      }
      setNotice(
        active
          ? updated.length === 1
            ? `“${updated[0].name}” is live in town again.`
            : `Showed ${updated.length} listings in town.`
          : updated.length === 1
            ? `Hidden “${updated[0].name}” from town listing.`
            : `Hidden ${updated.length} listings from town.`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : active
            ? 'Could not show selected listings'
            : 'Could not hide selected listings',
      );
    } finally {
      setActionId(null);
    }
  }

  async function hideSelectedListings(listingIds: string[]) {
    await setSelectedListingsActive(listingIds, false);
  }

  async function showSelectedListings(listingIds: string[]) {
    await setSelectedListingsActive(listingIds, true);
  }

  async function deleteSelectedListings(listingIds: string[]) {
    if (!session || listingIds.length === 0) return;
    const targets = listings.filter((l) => listingIds.includes(l.id));
    if (targets.length === 0) return;
    setActionId('bulk');
    setError(null);
    setNotice(null);
    try {
      const settled = await Promise.allSettled(
        targets.map((listing) => deleteListing(session.accessToken, session.vendorId, listing.id)),
      );
      const deleted: ListingView[] = [];
      const failures: string[] = [];
      for (let i = 0; i < settled.length; i += 1) {
        const result = settled[i];
        const listing = targets[i];
        if (result.status === 'fulfilled' && listing) {
          deleted.push(listing);
        } else {
          const name = listing?.name ?? 'Product';
          const msg =
            result.status === 'rejected' && result.reason instanceof Error
              ? result.reason.message
              : 'Could not delete listing';
          failures.push(`${name}: ${msg}`);
        }
      }
      if (deleted.length > 0) {
        const deletedIds = new Set(deleted.map((row) => row.id));
        const deletedMasterIds = new Set(deleted.map((row) => row.masterItemId));
        setListings((prev) => {
          const next = prev.filter((row) => !deletedIds.has(row.id));
          if (listingsCache?.vendorId === session.vendorId) {
            const nextSelected = { ...listingsCache.selected };
            const nextDrafts = { ...listingsCache.drafts };
            for (const masterId of deletedMasterIds) {
              delete nextSelected[masterId];
              delete nextDrafts[masterId];
            }
            listingsCache = {
              ...listingsCache,
              listings: next,
              selected: nextSelected,
              drafts: nextDrafts,
            };
          }
          return next;
        });
      }
      if (failures.length > 0) {
        setError(
          deleted.length > 0
            ? `Deleted ${deleted.length}; ${failures.length} failed:\n${failures.join('\n')}`
            : failures.join('\n'),
        );
        return;
      }
      setNotice(
        deleted.length === 1
          ? `Deleted “${deleted[0].name}” from your shop.`
          : `Deleted ${deleted.length} listings from your shop.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete selected listings');
    } finally {
      setActionId(null);
    }
  }

  async function deleteOwnListing(listing: ListingView) {
    if (!session) return;
    setActionId(listing.id);
    setError(null);
    setNotice(null);
    try {
      await deleteListing(session.accessToken, session.vendorId, listing.id);
      setListings((prev) => {
        const next = prev.filter((row) => row.id !== listing.id);
        if (listingsCache?.vendorId === session.vendorId) {
          const nextSelected = { ...listingsCache.selected };
          const nextDrafts = { ...listingsCache.drafts };
          delete nextSelected[listing.masterItemId];
          delete nextDrafts[listing.masterItemId];
          listingsCache = {
            ...listingsCache,
            listings: next,
            selected: nextSelected,
            drafts: nextDrafts,
          };
        }
        return next;
      });
      const code = listing.productCode?.trim();
      setNotice(
        code
          ? `Deleted “${listing.name}” (${code}) from your shop.`
          : `Deleted “${listing.name}” from your shop.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete listing');
    } finally {
      setActionId(null);
    }
  }

  async function toggleActive(listing: ListingView) {
    if (!session) return;
    setActionId(listing.id);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateListingActive(
        session.accessToken,
        session.vendorId,
        listing.id,
        !listing.active,
      );
      applyListingUpdates([updated]);
      setNotice(updated.active ? 'Shown again in town listing.' : 'Removed from town listing.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update listing');
    } finally {
      setActionId(null);
    }
  }

  async function toggleListingOutOfStock(listing: ListingView) {
    if (!session) return;
    const markOutOfStock = !listing.buyerOutOfStock;
    setActionId(listing.id);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateListingBuyerOutOfStock(
        session.accessToken,
        session.vendorId,
        listing.id,
        markOutOfStock,
      );
      applyListingUpdates([updated]);
      setNotice(
        markOutOfStock
          ? `“${listing.name}” stays visible to buyers but cannot be added to cart until you mark it in stock.`
          : `“${listing.name}” is in stock again for buyers.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update stock status');
    } finally {
      setActionId(null);
    }
  }

  function draftFromListingRow(listing: ListingView): DraftPricing {
    return {
      vendorMrp: listing.vendorMrp,
      price: listing.price,
      discountPrice: listing.discountPrice,
      vendorNote: listing.note,
      searchNames: listing.searchNames,
    };
  }

  function applyListingUpdates(updates: ListingView[]) {
    if (updates.length === 0) return;
    const byId = new Map(updates.map((row) => [row.id, row]));
    setListings((prev) => {
      const next = prev.map((row) => byId.get(row.id) ?? row);
      if (session && listingsCache?.vendorId === session.vendorId) {
        const nextSelected = { ...listingsCache.selected };
        const nextDrafts = { ...listingsCache.drafts };
        for (const row of updates) {
          nextSelected[row.masterItemId] = row.active;
          nextDrafts[row.masterItemId] = draftFromListingRow(row);
        }
        listingsCache = {
          ...listingsCache,
          listings: next,
          selected: nextSelected,
          drafts: nextDrafts,
        };
      }
      return next;
    });
    setSelected((prev) => {
      const next = { ...prev };
      for (const row of updates) {
        next[row.masterItemId] = row.active;
      }
      return next;
    });
    setDrafts((prev) => {
      const next = { ...prev };
      for (const row of updates) {
        next[row.masterItemId] = draftFromListingRow(row);
      }
      return next;
    });
  }

  async function saveListingPricing(listing: ListingView, draft: DraftPricing): Promise<boolean> {
    if (!session) return false;
    setActionId(listing.id);
    setError(null);
    setNotice(null);
    try {
      const pricing = parseDraftPricing(draft, listing.name);
      // Clear discount on this simple edit so Sell column matches saved price.
      const updated = await updateListingPricing(session.accessToken, session.vendorId, listing.id, {
        ...pricing,
        discountPrice: null,
      });
      applyListingUpdates([updated]);
      setNotice(`Updated prices for ${listing.name}.`);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update prices');
      return false;
    } finally {
      setActionId(null);
    }
  }

  async function saveBulkListingPricing(
    items: Array<{ listing: ListingView; draft: DraftPricing }>,
  ): Promise<boolean> {
    if (!session || items.length === 0) return false;
    setActionId('bulk-pricing');
    setError(null);
    setNotice(null);

    const parsed: Array<{ listing: ListingView; pricing: ReturnType<typeof parseDraftPricing> }> = [];
    const validationErrors: string[] = [];
    for (const { listing, draft } of items) {
      try {
        parsed.push({ listing, pricing: parseDraftPricing(draft, listing.name) });
      } catch (err) {
        validationErrors.push(err instanceof Error ? err.message : 'Invalid pricing');
      }
    }
    if (validationErrors.length > 0) {
      setError(validationErrors.join('\n'));
      setActionId(null);
      return false;
    }

    try {
      const settled = await Promise.allSettled(
        parsed.map(({ listing, pricing }) =>
          updateListingPricing(session.accessToken, session.vendorId, listing.id, {
            ...pricing,
            discountPrice: null,
          }),
        ),
      );
      const updated: ListingView[] = [];
      const failures: string[] = [];
      for (let i = 0; i < settled.length; i += 1) {
        const result = settled[i];
        const name = parsed[i]?.listing.name ?? 'Product';
        if (result.status === 'fulfilled') {
          updated.push(result.value);
        } else {
          const msg =
            result.reason instanceof Error ? result.reason.message : 'Could not update prices';
          failures.push(`${name}: ${msg}`);
        }
      }
      applyListingUpdates(updated);
      if (failures.length > 0) {
        setError(
          updated.length > 0
            ? `Saved ${updated.length}; ${failures.length} failed:\n${failures.join('\n')}`
            : failures.join('\n'),
        );
        return false;
      }
      setNotice(
        updated.length === 1
          ? `Updated prices for ${updated[0].name}.`
          : `Updated prices for ${updated.length} listings.`,
      );
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update prices');
      return false;
    } finally {
      setActionId(null);
    }
  }

  async function saveListingPhotos(
    listing: ListingView,
    images: UploadedMedia[],
  ): Promise<boolean> {
    if (!session) return false;
    setActionId(listing.id);
    setError(null);
    setNotice(null);
    try {
      const urls = await setListingImages(
        session.accessToken,
        session.vendorId,
        listing.id,
        images.map((m) => ({ mediaId: m.mediaId, url: m.url })),
      );
      setListings((prev) => {
        const next = prev.map((row) =>
          row.id === listing.id
            ? {
                ...row,
                listingImageUrls: urls,
                customImages: urls.length > 0,
                imageUrls: urls.length > 0 ? urls : (row.masterImageUrls ?? []),
                masterImageUrls: row.masterImageUrls ?? [],
              }
            : row,
        );
        if (listingsCache?.vendorId === session.vendorId) {
          listingsCache = { ...listingsCache, listings: next };
        }
        return next;
      });
      setNotice(
        urls.length > 0
          ? `Updated photos for ${listing.name} (only your listing).`
          : `Cleared custom photos for ${listing.name}. Buyers will see catalog photos.`,
      );
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update photos');
      return false;
    } finally {
      setActionId(null);
    }
  }

  async function uploadPhoto(file: File): Promise<UploadedMedia> {
    if (!session) throw new Error('Sign in required');
    return uploadListingImage(session.accessToken, file);
  }

  return {
    listings,
    masterItems,
    categories,
    visibleItems,
    visibleListings,
    listedByMaster,
    categoryId,
    setCategoryId,
    catalogQuery,
    setCatalogQuery,
    catalogStatus,
    setCatalogStatus,
    catalogImageFilter,
    setCatalogImageFilter,
    catalogPage,
    setCatalogPage,
    catalogPageSize,
    setCatalogPageSize,
    catalogTotal,
    catalogLoading,
    listingQuery,
    setListingQuery,
    listingStatus,
    setListingStatus,
    selected,
    drafts,
    rowErrors,
    loading,
    saving,
    actionId,
    error,
    notice,
    selectedCount,
    catalogStats,
    reload,
    invalidateAndReload,
    toggleItem,
    updateDraft,
    publishSelected,
    acknowledgePublish,
    toggleActive,
    deleteOwnListing,
    deleteSelectedListings,
    toggleListingOutOfStock,
    hideSelectedListings,
    showSelectedListings,
    saveListingPricing,
    saveBulkListingPricing,
    saveListingPhotos,
    uploadPhoto,
  };
}
