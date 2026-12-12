import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/shared/auth/AuthContext';
import { ApiError } from '@/shared/api/http';
import {
  bulkPublishListings,
  enrichListingsWithCategory,
  emptyDraft,
  fetchCategories,
  fetchMasterItems,
  fetchMyListings,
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

type ListingsCache = {
  vendorId: string;
  listings: ListingView[];
  categories: CategoryView[];
  masterItems: MasterItemView[];
  drafts: Record<string, DraftPricing>;
  selected: Record<string, boolean>;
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

export function useVendorListings() {
  const { session } = useAuth();
  const cached = session ? cacheFor(session.vendorId) : null;
  const [listings, setListings] = useState<ListingView[]>(cached?.listings ?? []);
  const [categories, setCategories] = useState<CategoryView[]>(cached?.categories ?? []);
  const [masterItems, setMasterItems] = useState<MasterItemView[]>(cached?.masterItems ?? []);
  const [categoryId, setCategoryId] = useState<string>('all');
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogStatus, setCatalogStatus] = useState<'all' | 'not_listed' | 'live' | 'hidden'>('all');
  const [catalogImageFilter, setCatalogImageFilter] = useState<'all' | 'with' | 'without'>('all');
  const [listingQuery, setListingQuery] = useState('');
  const [listingStatus, setListingStatus] = useState<'live' | 'hidden'>('live');
  const [selected, setSelected] = useState<Record<string, boolean>>(cached?.selected ?? {});
  const [drafts, setDrafts] = useState<Record<string, DraftPricing>>(cached?.drafts ?? {});
  const [loading, setLoading] = useState(!cached);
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

  const reload = useCallback(async () => {
    if (!session) return;
    const soft = Boolean(cacheFor(session.vendorId));
    if (!soft) setLoading(true);
    setError(null);
    try {
      // Master items + my listings are required. Categories are optional (derive from items if API fails).
      const [listResult, mastersResult, catsResult] = await Promise.allSettled([
        fetchMyListings(session.accessToken, session.vendorId),
        fetchMasterItems(session.accessToken),
        fetchCategories(session.accessToken),
      ]);

      if (listResult.status === 'rejected') {
        throw listResult.reason;
      }
      if (mastersResult.status === 'rejected') {
        throw mastersResult.reason;
      }

      const masters = mastersResult.value;
      const list = enrichListingsWithCategory(listResult.value, masters);
      setListings(list);
      setMasterItems(masters);

      let nextCategories: CategoryView[];
      if (catsResult.status === 'fulfilled' && catsResult.value.length > 0) {
        nextCategories = catsResult.value;
        setCategories(nextCategories);
      } else {
        const derived = new Map<string, CategoryView>();
        for (const item of masters) {
          const key = item.categoryId || item.category || 'other';
          if (!derived.has(key)) {
            derived.set(key, { id: key, name: item.category || 'Other' });
          }
        }
        nextCategories = [...derived.values()].sort((a, b) => a.name.localeCompare(b.name));
        setCategories(nextCategories);
      }

      const nextDrafts: Record<string, DraftPricing> = {};
      const nextSelected: Record<string, boolean> = {};
      for (const master of masters) {
        const existing = list.find((l) => l.masterItemId === master.id);
        if (existing) {
          nextSelected[master.id] = existing.active;
          nextDrafts[master.id] = {
            vendorMrp: existing.vendorMrp,
            price: existing.price,
            discountPrice: existing.discountPrice,
            vendorNote: existing.note,
            searchNames: existing.searchNames,
          };
        } else {
          nextDrafts[master.id] = emptyDraft(master.mrp);
        }
      }
      setDrafts(nextDrafts);
      setSelected(nextSelected);
      listingsCache = {
        vendorId: session.vendorId,
        listings: list,
        categories: nextCategories,
        masterItems: masters,
        drafts: nextDrafts,
        selected: nextSelected,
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

  const visibleItems = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    return masterItems.filter((item) => {
      if (categoryId !== 'all' && item.categoryId !== categoryId && item.category !== categoryId) {
        return false;
      }
      const existing = listedByMaster.get(item.id);
      if (catalogStatus === 'not_listed' && existing) return false;
      if (catalogStatus === 'live' && !existing?.active) return false;
      if (catalogStatus === 'hidden' && !(existing && !existing.active)) return false;
      const hasImage = Boolean(item.imageUrl?.trim());
      if (catalogImageFilter === 'with' && !hasImage) return false;
      if (catalogImageFilter === 'without' && hasImage) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.searchNames.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.unit.toLowerCase().includes(q) ||
        (existing?.searchNames.toLowerCase().includes(q) ?? false)
      );
    });
  }, [masterItems, categoryId, catalogQuery, catalogStatus, catalogImageFilter, listedByMaster]);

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
        listing.searchNames.toLowerCase().includes(q)
      );
    });
  }, [listings, listingQuery, listingStatus]);

  const selectedCount = useMemo(
    () => Object.values(selected).filter(Boolean).length,
    [selected],
  );

  const catalogStats = useMemo(() => {
    const adminTotal = masterItems.length;
    const inMyListing = listings.length;
    const live = listings.filter((l) => l.active).length;
    const hidden = inMyListing - live;
    const notListed = Math.max(0, adminTotal - inMyListing);
    return { adminTotal, inMyListing, live, hidden, notListed };
  }, [masterItems, listings]);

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
      const master = masterItems.find((m) => m.id === masterItemId);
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
      const master = masterItems.find((m) => m.id === masterItemId);
      const productName = master?.name ?? 'Product';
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
        failures: publishFailureRows(masterItems, nextRowErrors),
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not publish listings';
      setError(message);
      // Backend may return "Rice: …" — attach to matching product row when possible.
      const matched = masterItems.find((m) => message.startsWith(`${m.name}:`));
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
    toggleListingOutOfStock,
    hideSelectedListings,
    showSelectedListings,
    saveListingPricing,
    saveBulkListingPricing,
    saveListingPhotos,
    uploadPhoto,
  };
}
