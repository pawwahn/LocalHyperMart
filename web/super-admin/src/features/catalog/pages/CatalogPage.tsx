import { useCallback, useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import { PortalShell } from '@/shared/layout/PortalShell';
import { useAuth } from '@/shared/auth/AuthContext';
import { ConfigWriteBanner } from '@/shared/auth/ConfigWriteBanner';
import { usePlatformAdminAccess } from '@/shared/auth/usePlatformAdminAccess';
import { Banner, Button, ConfirmDialog, SearchSelect, TextField, Toast } from '@/shared/ui';
import { AdminHistoryPanel } from '@/shared/audit/AdminHistoryPanel';
import {
  formatSearchNamesForUi,
  MAX_PRODUCT_IMAGES,
  productImageSlotIndexes,
  scrubCompetitorBranding,
} from '@hlm-catalog';
import {
  createCategory,
  createCategoryLine,
  createMasterItem,
  deleteCategory,
  deleteCategoryLine,
  deleteMasterItem,
  fetchMasterItem,
  listCategories,
  listCategoryLines,
  listMasterItemsPage,
  listMasterItemVendorUsages,
  listUnits,
  setMasterItemImages,
  setCategoryImage,
  updateCategory,
  updateCategoryLine,
  updateMasterItem,
  uploadCatalogImage,
  setCategoryPaused,
  setAllCategoriesPaused,
  type CategoryLineVm,
  type CategoryVm,
  type MasterItemVendorUsageVm,
  type MasterItemVm,
  type UnitVm,
  type UploadedMedia,
} from '../api/catalogApi';
import { CategoryTownVisibilityDialog } from '../components/CategoryTownVisibilityDialog';
import { CategoryItemsDialog } from '../components/CategoryItemsDialog';
import {
  categoriesToCsv,
  categoryLinesToCsv,
  downloadCsv,
  fetchAllMasterItemsForExport,
  masterItemsToCsv,
  printCatalogTablePdf,
} from '../lib/catalogExport';

const PAGE_SIZE = 25;
const CAT_PAGE_SIZE = 15;
const GST_SLAB_OPTIONS = ['0', '0.25', '3', '5', '12', '18', '28'] as const;

function formatGstSlab(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '18';
  const match = GST_SLAB_OPTIONS.find((g) => Number(g) === Number(value));
  return match ?? String(value);
}

function isValidHsn(value: string): boolean {
  return /^[0-9]{4,8}$/.test(value.trim());
}

function isValidBarcode(value: string): boolean {
  const barcode = value.trim();
  return barcode.length === 0 || /^[0-9]{4,14}$/.test(barcode);
}

function enrichMasterItemRow(
  item: MasterItemVm,
  categories: CategoryVm[],
  units: UnitVm[],
): MasterItemVm {
  return {
    ...item,
    categoryName:
      item.categoryName ??
      categories.find((c) => c.id === item.categoryId)?.name ??
      null,
    parentCategoryId:
      item.parentCategoryId ??
      categories.find((c) => c.id === item.categoryId)?.parentId ??
      null,
    parentCategoryName:
      item.parentCategoryName ??
      categories.find((c) => c.id === item.categoryId)?.parentName ??
      null,
    unitName:
      item.unitName ??
      units.find((u) => u.id === item.unitId)?.displayName ??
      units.find((u) => u.id === item.unitId)?.label ??
      units.find((u) => u.id === item.unitId)?.code ??
      null,
  };
}

const IMAGE_FILTER_OPTIONS = [
  { value: '', label: 'All images' },
  { value: 'yes', label: 'With images' },
  { value: 'no', label: 'Without images' },
] as const;

function categoryPath(cat: Pick<CategoryVm, 'name' | 'parentName'>): string {
  return cat.parentName ? `${cat.parentName} › ${cat.name}` : cat.name;
}

function topLevelCategories(categories: CategoryVm[]): CategoryVm[] {
  return categories.filter((c) => !c.parentId);
}

function childCategories(categories: CategoryVm[], parentId: string): CategoryVm[] {
  return categories.filter((c) => c.parentId === parentId);
}

function parentIdForCategory(categories: CategoryVm[], categoryId: string): string {
  const cat = categories.find((c) => c.id === categoryId);
  return cat?.parentId || cat?.id || '';
}

function leafCategoryId(categories: CategoryVm[], parentId: string, subId: string): string {
  if (!parentId) return '';
  const kids = childCategories(categories, parentId);
  if (kids.length === 0) return parentId;
  return subId && kids.some((c) => c.id === subId) ? subId : '';
}

const GST_FILTER_OPTIONS = [
  { value: '', label: 'All GST' },
  { value: '0', label: '0%' },
  { value: '5', label: '5%' },
  { value: '12', label: '12%' },
  { value: '18', label: '18%' },
  { value: '28', label: '28%' },
] as const;

function patchMasterItemRow(
  prev: MasterItemVm[],
  updated: MasterItemVm,
  categories: CategoryVm[],
  units: UnitVm[],
  filterCategoryId: string,
  filterGstPercent: string,
  filterHasImages: string,
): MasterItemVm[] {
  const row = enrichMasterItemRow(updated, categories, units);
  if (
    filterCategoryId &&
    row.categoryId !== filterCategoryId &&
    row.parentCategoryId !== filterCategoryId
  ) {
    return prev.filter((i) => i.id !== row.id);
  }
  const imgCount = row.imageUrls?.length ?? 0;
  if (filterHasImages === 'yes' && imgCount === 0) {
    return prev.filter((i) => i.id !== row.id);
  }
  if (filterHasImages === 'no' && imgCount > 0) {
    return prev.filter((i) => i.id !== row.id);
  }
  if (filterGstPercent) {
    const slab = Number(filterGstPercent);
    const rowGst = row.gstPercent ?? null;
    if (rowGst == null || rowGst !== slab) {
      return prev.filter((i) => i.id !== row.id);
    }
  }
  const idx = prev.findIndex((i) => i.id === row.id);
  if (idx < 0) return prev;
  const next = [...prev];
  next[idx] = {
    ...next[idx],
    ...row,
    barcode: row.barcode ?? next[idx].barcode,
    hsnCode: row.hsnCode ?? next[idx].hsnCode,
    gstPercent: row.gstPercent ?? next[idx].gstPercent,
    cessPercent: row.cessPercent ?? next[idx].cessPercent,
    priceIncludesTax: row.priceIncludesTax ?? next[idx].priceIncludesTax,
    countryOfOrigin: row.countryOfOrigin ?? next[idx].countryOfOrigin,
    imageUrls: row.imageUrls?.length ? row.imageUrls : next[idx].imageUrls,
  };
  return next;
}

function mergeItemTaxFromPrior(prev: MasterItemVm[], incoming: MasterItemVm[]): MasterItemVm[] {
  const prevById = new Map(prev.map((i) => [i.id, i]));
  return incoming.map((row) => {
    const prior = prevById.get(row.id);
    if (!prior) return row;
    return {
      ...row,
      barcode: row.barcode ?? prior.barcode,
      hsnCode: row.hsnCode ?? prior.hsnCode,
      gstPercent: row.gstPercent ?? prior.gstPercent,
      cessPercent: row.cessPercent ?? prior.cessPercent,
      priceIncludesTax: row.priceIncludesTax ?? prior.priceIncludesTax,
      countryOfOrigin: row.countryOfOrigin ?? prior.countryOfOrigin,
    };
  });
}

type Tab = 'items' | 'lines' | 'categories' | 'subcategories' | 'history';
type ItemSortKey = 'name' | 'category' | 'unit' | 'mrp';
type CatSortKey = 'name' | 'parent' | 'description' | 'items';
type SortDir = 'asc' | 'desc';

function mediaFromUrl(url: string): UploadedMedia | null {
  const mediaId = url.split('/').filter(Boolean).at(-2) ?? '';
  if (!mediaId || mediaId === 'content') return null;
  return { mediaId, url };
}

export function CatalogPage() {
  const { session } = useAuth();
  const token = session?.accessToken ?? '';
  const { canWriteConfig } = usePlatformAdminAccess();

  const [tab, setTab] = useState<Tab>('items');
  const [items, setItems] = useState<MasterItemVm[]>([]);
  const [categories, setCategories] = useState<CategoryVm[]>([]);
  const [categoryLines, setCategoryLines] = useState<CategoryLineVm[]>([]);
  const [units, setUnits] = useState<UnitVm[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [q, setQ] = useState('');
  const [qDraft, setQDraft] = useState('');
  const [filterCategoryId, setFilterCategoryId] = useState('');
  const [filterParentId, setFilterParentId] = useState('');
  const [filterSubCategoryId, setFilterSubCategoryId] = useState('');
  const [filterUnitId, setFilterUnitId] = useState('');
  const [filterGstPercent, setFilterGstPercent] = useState('');
  const [filterHasImages, setFilterHasImages] = useState('');
  const [itemSort, setItemSort] = useState<ItemSortKey>('name');
  const [itemDir, setItemDir] = useState<SortDir>('asc');
  const [catQuery, setCatQuery] = useState('');
  const [catSort, setCatSort] = useState<CatSortKey>('name');
  const [catDir, setCatDir] = useState<SortDir>('asc');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [itemCreateToast, setItemCreateToast] = useState<string | null>(null);
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const [busy, setBusy] = useState(false);

  const [itemName, setItemName] = useState('');
  const [itemSearchNames, setItemSearchNames] = useState('');
  const [itemMrp, setItemMrp] = useState('');
  const [itemHsn, setItemHsn] = useState('');
  const [itemBarcode, setItemBarcode] = useState('');
  const [itemGst, setItemGst] = useState('18');
  const [itemCess, setItemCess] = useState('0');
  const [itemTaxIncl, setItemTaxIncl] = useState(true);
  const [itemOrigin, setItemOrigin] = useState('IN');
  const [itemCategoryId, setItemCategoryId] = useState('');
  const [itemParentCategoryId, setItemParentCategoryId] = useState('');
  const [itemSubCategoryId, setItemSubCategoryId] = useState('');
  const [itemUnitId, setItemUnitId] = useState('');

  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catParentId, setCatParentId] = useState('');
  const [catLineId, setCatLineId] = useState('');
  const [lineName, setLineName] = useState('');
  const [lineTagline, setLineTagline] = useState('');
  const [lineSort, setLineSort] = useState('');
  const [lineAccent, setLineAccent] = useState('');
  const [lineEmoji, setLineEmoji] = useState('');
  const [lineQuery, setLineQuery] = useState('');
  const [editingLine, setEditingLine] = useState<CategoryLineVm | null>(null);
  const [pendingLineDelete, setPendingLineDelete] = useState<CategoryLineVm | null>(null);
  const [exportBusy, setExportBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<CategoryVm | null>(null);
  const [deleteAlert, setDeleteAlert] = useState<string | null>(null);
  const [pendingItemDelete, setPendingItemDelete] = useState<MasterItemVm | null>(null);
  const [itemDeleteAlert, setItemDeleteAlert] = useState<string | null>(null);
  const [itemVendorUsages, setItemVendorUsages] = useState<MasterItemVendorUsageVm[] | null>(null);
  const [itemVendorUsagesBusy, setItemVendorUsagesBusy] = useState(false);
  const [itemVendorUsagesError, setItemVendorUsagesError] = useState<string | null>(null);
  const [editing, setEditing] = useState<CategoryVm | null>(null);
  const [converting, setConverting] = useState<CategoryVm | null>(null);
  const [convertParentId, setConvertParentId] = useState('');
  const [townsCategory, setTownsCategory] = useState<CategoryVm | null>(null);
  const [pendingPause, setPendingPause] = useState<CategoryVm | null>(null);
  const [pendingPauseAll, setPendingPauseAll] = useState<boolean | null>(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editParentId, setEditParentId] = useState('');
  const [editCatLineId, setEditCatLineId] = useState('');
  const [editingItem, setEditingItem] = useState<MasterItemVm | null>(null);
  const [editItemName, setEditItemName] = useState('');
  const [editItemSearchNames, setEditItemSearchNames] = useState('');
  const [editItemCategoryId, setEditItemCategoryId] = useState('');
  const [editItemParentCategoryId, setEditItemParentCategoryId] = useState('');
  const [editItemSubCategoryId, setEditItemSubCategoryId] = useState('');
  const [editItemUnitId, setEditItemUnitId] = useState('');
  const [editItemMrp, setEditItemMrp] = useState('');
  const [editItemHsn, setEditItemHsn] = useState('');
  const [editItemBarcode, setEditItemBarcode] = useState('');
  const [editItemGst, setEditItemGst] = useState('18');
  const [editItemCess, setEditItemCess] = useState('0');
  const [editItemTaxIncl, setEditItemTaxIncl] = useState(true);
  const [editItemOrigin, setEditItemOrigin] = useState('IN');
  const [catPage, setCatPage] = useState(0);
  const [imageItemId, setImageItemId] = useState<string | null>(null);
  const [imageCategoryId, setImageCategoryId] = useState<string | null>(null);
  const [addItemOpen, setAddItemOpen] = useState(false);
  const [itemsCategory, setItemsCategory] = useState<CategoryVm | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [pendingImageSlot, setPendingImageSlot] = useState<number | null>(null);

  const imageItem = items.find((i) => i.id === imageItemId) ?? null;
  const imageCategory = categories.find((c) => c.id === imageCategoryId) ?? null;
  const catNameNormalized = catName.trim().replace(/\s+/g, ' ');
  const catNameTaken = categories.some(
    (c) => c.name.trim().toLowerCase() === catNameNormalized.toLowerCase(),
  );
  const editNameNormalized = editName.trim().replace(/\s+/g, ' ');
  const editNameTaken = Boolean(
    editing &&
      editNameNormalized &&
      categories.some(
        (c) =>
          c.id !== editing.id &&
          c.name.trim().toLowerCase() === editNameNormalized.toLowerCase(),
      ),
  );
  const showingSubs = tab === 'subcategories';
  const filteredCategories = useMemo(() => {
    const scoped = categories.filter((c) => (showingSubs ? Boolean(c.parentId) : !c.parentId));
    const needle = catQuery.trim().toLowerCase();
    const list = needle
      ? scoped.filter(
          (c) =>
            c.name.toLowerCase().includes(needle) ||
            (c.parentName ?? '').toLowerCase().includes(needle) ||
            (c.description ?? '').toLowerCase().includes(needle),
        )
      : scoped;
    return [...list].sort((a, b) => {
      if (catSort === 'items') {
        const cmp = (a.itemCount ?? 0) - (b.itemCount ?? 0);
        if (cmp !== 0) return catDir === 'desc' ? -cmp : cmp;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      }
      const av =
        catSort === 'description'
          ? (a.description ?? '')
          : catSort === 'parent'
            ? (a.parentName ?? '')
            : a.name;
      const bv =
        catSort === 'description'
          ? (b.description ?? '')
          : catSort === 'parent'
            ? (b.parentName ?? '')
            : b.name;
      const cmp = av.localeCompare(bv, undefined, { sensitivity: 'base' });
      return catDir === 'desc' ? -cmp : cmp;
    });
  }, [categories, catQuery, catSort, catDir, showingSubs]);
  const catTotalPages = Math.max(1, Math.ceil(filteredCategories.length / CAT_PAGE_SIZE));
  const safeCatPage = Math.min(catPage, catTotalPages - 1);
  const pagedCategories = filteredCategories.slice(
    safeCatPage * CAT_PAGE_SIZE,
    (safeCatPage + 1) * CAT_PAGE_SIZE,
  );
  const bulkVisibility = useMemo(() => {
    if (categories.length === 0) {
      return { canPauseAll: false, canResumeAll: false };
    }
    const allCleanLive = categories.every(
      (c) =>
        c.status !== 'INACTIVE' &&
        !(c.hiddenTownCount ?? 0) &&
        !(c.liveTownCount ?? 0),
    );
    const allCleanPaused = categories.every(
      (c) => c.status === 'INACTIVE' && !(c.liveTownCount ?? 0),
    );
    return { canPauseAll: !allCleanPaused, canResumeAll: !allCleanLive };
  }, [categories]);
  const parentCategoryOptions = useMemo(
    () =>
      [...topLevelCategories(categories)]
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
        .map((c) => ({
          value: c.id,
          label: c.name,
          searchText: `${c.name} ${c.description ?? ''}`,
        })),
    [categories],
  );
  const categoryOptions = useMemo(
    () =>
      [...categories]
        .sort((a, b) => categoryPath(a).localeCompare(categoryPath(b), undefined, { sensitivity: 'base' }))
        .map((c) => ({
          value: c.id,
          label: categoryPath(c),
          searchText: `${c.name} ${c.parentName ?? ''} ${c.description ?? ''}`,
        })),
    [categories],
  );
  const filterSubOptions = useMemo(
    () =>
      childCategories(categories, filterParentId)
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
        .map((c) => ({ value: c.id, label: c.name, searchText: c.name })),
    [categories, filterParentId],
  );
  const itemSubOptions = useMemo(
    () =>
      childCategories(categories, itemParentCategoryId)
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
        .map((c) => ({ value: c.id, label: c.name, searchText: c.name })),
    [categories, itemParentCategoryId],
  );
  const editItemSubOptions = useMemo(
    () =>
      childCategories(categories, editItemParentCategoryId)
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
        .map((c) => ({ value: c.id, label: c.name, searchText: c.name })),
    [categories, editItemParentCategoryId],
  );
  const unitOptions = useMemo(
    () =>
      units.map((u) => ({
        value: u.id,
        label: u.displayName || u.label || u.code,
        searchText: `${u.displayName ?? ''} ${u.label ?? ''} ${u.code}`,
      })),
    [units],
  );
  const lineOptions = useMemo(
    () =>
      [...categoryLines]
        .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
        .map((line) => ({
          value: line.id,
          label: line.name,
          searchText: `${line.name} ${line.tagline ?? ''}`,
        })),
    [categoryLines],
  );
  const filteredLines = useMemo(() => {
    const needle = lineQuery.trim().toLowerCase();
    const list = needle
      ? categoryLines.filter(
          (line) =>
            line.name.toLowerCase().includes(needle) ||
            (line.tagline ?? '').toLowerCase().includes(needle),
        )
      : categoryLines;
    return [...list].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  }, [categoryLines, lineQuery]);

  useEffect(() => {
    if (catPage > catTotalPages - 1) setCatPage(Math.max(0, catTotalPages - 1));
  }, [catPage, catTotalPages]);

  useEffect(() => {
    setCatPage(0);
  }, [catQuery, tab]);

  const loadLookups = useCallback(async () => {
    if (!token) return;
    const errors: string[] = [];
    try {
      const [cats, lines] = await Promise.all([listCategories(token), listCategoryLines(token)]);
      setCategories(cats);
      setCategoryLines(lines);
      setItemCategoryId((prev) => {
        if (prev) return prev;
        const firstLeaf = cats.find((c) => c.parentId) ?? cats[0];
        const next = firstLeaf?.id || '';
        setItemParentCategoryId(firstLeaf?.parentId || firstLeaf?.id || '');
        setItemSubCategoryId(firstLeaf?.parentId ? firstLeaf.id : '');
        return next;
      });
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'Categories failed');
    }
    try {
      const uns = await listUnits(token);
      setUnits(uns);
      setItemUnitId((prev) => prev || uns[0]?.id || '');
    } catch (err) {
      errors.push(err instanceof Error ? err.message : 'Units failed');
    }
    if (errors.length) setError(errors.join(' · '));
  }, [token]);

  const loadItems = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await listMasterItemsPage(token, {
        page,
        size: PAGE_SIZE,
        q,
        categoryId: filterCategoryId || undefined,
        unitId: filterUnitId || undefined,
        gstPercent: filterGstPercent ? Number(filterGstPercent) : undefined,
        hasImages:
          filterHasImages === 'yes' ? true : filterHasImages === 'no' ? false : undefined,
        sort: itemSort,
        dir: itemDir,
      });
      setItems((prev) => mergeItemTaxFromPrior(prev, data.items ?? []));
      setTotalPages(data.totalPages);
      setTotalElements(data.totalElements);
    } catch (err) {
      setItems([]);
      setTotalPages(0);
      setTotalElements(0);
      setError(err instanceof Error ? err.message : 'Failed to load master items');
    } finally {
      setLoading(false);
    }
  }, [token, page, q, filterCategoryId, filterUnitId, filterGstPercent, filterHasImages, itemSort, itemDir]);

  useEffect(() => {
    void loadLookups();
  }, [loadLookups]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = qDraft.trim();
      setQ((prev) => {
        if (prev !== next) setPage(0);
        return next;
      });
    }, 280);
    return () => window.clearTimeout(timer);
  }, [qDraft]);

  function onSearch(e: FormEvent) {
    e.preventDefault();
    setPage(0);
    setQ(qDraft.trim());
  }

  function toggleItemSort(column: ItemSortKey) {
    if (itemSort === column) {
      setItemDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setItemSort(column);
      setItemDir('asc');
    }
    setPage(0);
  }

  function toggleCatSort(column: CatSortKey) {
    if (catSort === column) {
      setCatDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setCatSort(column);
      setCatDir('asc');
    }
    setCatPage(0);
  }

  async function onCreateItem(e: FormEvent) {
    e.preventDefault();
    if (!isValidHsn(itemHsn)) {
      setError('Enter a valid HSN code (4–8 digits) before creating this product.');
      return;
    }
    if (!isValidBarcode(itemBarcode)) {
      setError('Barcode must be 4–14 digits, or leave it empty.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    setItemCreateToast(null);
    const createdName = itemName.trim();
    try {
      await createMasterItem(token, {
        name: createdName,
        searchNames: itemSearchNames.trim(),
        categoryId: itemCategoryId,
        unitId: itemUnitId,
        mrp: itemMrp ? Number(itemMrp) : undefined,
        barcode: itemBarcode.trim() || undefined,
        hsnCode: itemHsn.trim(),
        gstPercent: Number(itemGst),
        cessPercent: itemCess ? Number(itemCess) : 0,
        priceIncludesTax: itemTaxIncl,
        countryOfOrigin: itemOrigin.trim() || 'IN',
      });
      setHistoryRefresh((n) => n + 1);
      setItemCreateToast(`${createdName} created in master table`);
      setItemName('');
      setItemSearchNames('');
      setItemMrp('');
      setItemHsn('');
      setItemBarcode('');
      setItemGst('18');
      setItemCess('0');
      setAddItemOpen(false);
      setPage(0);
      void loadLookups();
      setLoading(true);
      try {
        const data = await listMasterItemsPage(token, {
          page: 0,
          size: PAGE_SIZE,
          q,
          categoryId: filterCategoryId || undefined,
          unitId: filterUnitId || undefined,
          gstPercent: filterGstPercent ? Number(filterGstPercent) : undefined,
          hasImages:
            filterHasImages === 'yes' ? true : filterHasImages === 'no' ? false : undefined,
          sort: itemSort,
          dir: itemDir,
        });
        setItems(data.items);
        setTotalPages(data.totalPages);
        setTotalElements(data.totalElements);
      } finally {
        setLoading(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create item failed');
    } finally {
      setBusy(false);
    }
  }

  function startAddSubCategory(parent: CategoryVm) {
    setTab('subcategories');
    setCatParentId(parent.id);
    setCatName('');
    setCatQuery('');
    setCatPage(0);
    setError(null);
    setNotice(null);
    window.requestAnimationFrame(() => {
      document.getElementById('catalog-category-name')?.focus();
    });
  }

  async function onCreateCategory(e: FormEvent) {
    e.preventDefault();
    const name = catName.trim().replace(/\s+/g, ' ');
    if (!name) return;
    if (showingSubs && !catParentId) {
      setError('Choose the category for this sub-category');
      setNotice(null);
      return;
    }
    const duplicate = categories.some((c) => c.name.trim().toLowerCase() === name.toLowerCase());
    if (duplicate) {
      setError(`“${name}” already exists`);
      setNotice(null);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createCategory(token, {
        name,
        description: catDesc.trim() || undefined,
        parentId: showingSubs ? catParentId : null,
        categoryLineId: !showingSubs && catLineId ? catLineId : null,
        applyCategoryLine: !showingSubs,
      });
      setHistoryRefresh((n) => n + 1);
      setNotice(
        created.parentName
          ? `Sub-category “${created.name}” created under ${created.parentName}`
          : `Category “${created.name}” created`,
      );
      setCatName('');
      setCatDesc('');
      if (!showingSubs) {
        setCatParentId('');
        setCatLineId('');
      }
      setCatPage(0);
      await loadLookups();
      setItemCategoryId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create category failed');
    } finally {
      setBusy(false);
    }
  }

  async function onConfirmDelete() {
    if (!pendingDelete || !token) return;
    setBusy(true);
    setNotice(null);
    try {
      await deleteCategory(token, pendingDelete.id);
      setHistoryRefresh((n) => n + 1);
      setNotice(`Category “${pendingDelete.name}” deleted`);
      if (imageCategoryId === pendingDelete.id) setImageCategoryId(null);
      setFilterCategoryId((prev) => (prev === pendingDelete.id ? '' : prev));
      setFilterParentId((prev) => (prev === pendingDelete.id ? '' : prev));
      setFilterSubCategoryId((prev) => (prev === pendingDelete.id ? '' : prev));
      setItemCategoryId((prev) => (prev === pendingDelete.id ? '' : prev));
      setPendingDelete(null);
      setDeleteAlert(null);
      await loadLookups();
    } catch (err) {
      setDeleteAlert(err instanceof Error ? err.message : 'Delete category failed');
    } finally {
      setBusy(false);
    }
  }

  function itemDeleteLabel(item: MasterItemVm) {
    const code = item.productCode?.trim() || item.id;
    return `“${item.name}” (${code})`;
  }

  async function onConfirmDeleteItem() {
    if (!pendingItemDelete || !token) return;
    setBusy(true);
    setNotice(null);
    try {
      await deleteMasterItem(token, pendingItemDelete.id);
      setHistoryRefresh((n) => n + 1);
      setNotice(`Item ${itemDeleteLabel(pendingItemDelete)} deleted`);
      if (imageItemId === pendingItemDelete.id) setImageItemId(null);
      setPendingItemDelete(null);
      setItemDeleteAlert(null);
      setItemVendorUsages(null);
      setItemVendorUsagesError(null);
      await loadItems();
      await loadLookups();
    } catch (err) {
      setItemDeleteAlert(err instanceof Error ? err.message : 'Delete item failed');
    } finally {
      setBusy(false);
    }
  }

  async function onViewItemVendors() {
    if (!pendingItemDelete || !token || itemVendorUsagesBusy) return;
    setItemVendorUsagesBusy(true);
    setItemVendorUsagesError(null);
    try {
      const usages = await listMasterItemVendorUsages(token, pendingItemDelete.id);
      setItemVendorUsages(usages);
    } catch (err) {
      setItemVendorUsagesError(err instanceof Error ? err.message : 'Could not load vendors');
      setItemVendorUsages([]);
    } finally {
      setItemVendorUsagesBusy(false);
    }
  }

  function visibilityLabel(cat: CategoryVm) {
    const parentPaused =
      Boolean(cat.parentId) &&
      categories.find((row) => row.id === cat.parentId)?.status === 'INACTIVE';
    const paused = cat.status === 'INACTIVE' || parentPaused;
    const hidden = cat.hiddenTownCount ?? 0;
    const live = cat.liveTownCount ?? 0;
    if (paused && live === 0) return 'Paused';
    if (paused) return `Live in ${live} town${live === 1 ? '' : 's'}`;
    if (hidden === 0) return 'Live';
    return `Hidden in ${hidden}`;
  }

  function upsertCategory(next: CategoryVm) {
    setCategories((prev) => prev.map((c) => (c.id === next.id ? { ...c, ...next } : c)));
  }

  async function onConfirmPause() {
    if (!pendingPause || !token) return;
    const pause = pendingPause.status !== 'INACTIVE';
    setBusy(true);
    setError(null);
    try {
      const next = await setCategoryPaused(token, pendingPause.id, pause);
      upsertCategory(next);
      setNotice(
        pause
          ? `“${pendingPause.name}” paused in all towns`
          : `“${pendingPause.name}” live in all towns`,
      );
      setPendingPause(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update visibility');
    } finally {
      setBusy(false);
    }
  }

  async function onConfirmPauseAll() {
    if (pendingPauseAll === null || !token) return;
    setBusy(true);
    setError(null);
    try {
      const result = await setAllCategoriesPaused(token, pendingPauseAll);
      await loadLookups();
      setNotice(
        pendingPauseAll
          ? `Paused ${result.updatedCount} categories in all towns`
          : `Resumed ${result.updatedCount} categories in all towns`,
      );
      setPendingPauseAll(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update all categories');
    } finally {
      setBusy(false);
    }
  }

  async function onCreateLine(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    const name = lineName.trim().replace(/\s+/g, ' ');
    if (!name) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const sortOrder = lineSort.trim() ? Number(lineSort) : undefined;
      await createCategoryLine(token, {
        name,
        tagline: lineTagline.trim() || undefined,
        sortOrder: sortOrder != null && Number.isFinite(sortOrder) ? sortOrder : undefined,
        accentColor: lineAccent.trim() || undefined,
        iconEmoji: lineEmoji.trim() || undefined,
      });
      setHistoryRefresh((n) => n + 1);
      setNotice(`Category line “${name}” created`);
      setLineName('');
      setLineTagline('');
      setLineSort('');
      setLineAccent('');
      setLineEmoji('');
      await loadLookups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create category line failed');
    } finally {
      setBusy(false);
    }
  }

  async function onSaveLine(e: FormEvent) {
    e.preventDefault();
    if (!editingLine || !token) return;
    const name = lineName.trim().replace(/\s+/g, ' ');
    if (!name) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const sortOrder = lineSort.trim() ? Number(lineSort) : editingLine.sortOrder;
      await updateCategoryLine(token, editingLine.id, {
        name,
        tagline: lineTagline.trim() || undefined,
        sortOrder: Number.isFinite(sortOrder) ? sortOrder : editingLine.sortOrder,
        accentColor: lineAccent.trim() || undefined,
        iconEmoji: lineEmoji.trim() || undefined,
      });
      setHistoryRefresh((n) => n + 1);
      setNotice(`Category line “${name}” updated`);
      setEditingLine(null);
      await loadLookups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update category line failed');
    } finally {
      setBusy(false);
    }
  }

  async function onConfirmDeleteLine() {
    if (!pendingLineDelete || !token) return;
    setBusy(true);
    setNotice(null);
    try {
      await deleteCategoryLine(token, pendingLineDelete.id);
      setHistoryRefresh((n) => n + 1);
      setNotice(`Category line “${pendingLineDelete.name}” deleted`);
      setPendingLineDelete(null);
      await loadLookups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete category line failed');
    } finally {
      setBusy(false);
    }
  }

  function openEditLine(line: CategoryLineVm) {
    setEditingLine(line);
    setLineName(line.name);
    setLineTagline(line.tagline ?? '');
    setLineSort(String(line.sortOrder));
    setLineAccent(line.accentColor ?? '');
    setLineEmoji(line.iconEmoji ?? '');
  }

  async function exportItemsExcel() {
    if (!token) return;
    setExportBusy(true);
    setError(null);
    try {
      const rows = await fetchAllMasterItemsForExport(token, {
        q,
        categoryId: filterSubCategoryId || filterCategoryId || undefined,
        unitId: filterUnitId || undefined,
        gstPercent: filterGstPercent ? Number(filterGstPercent) : undefined,
        hasImages: filterHasImages === 'yes' ? true : filterHasImages === 'no' ? false : undefined,
        sort: itemSort,
        dir: itemDir,
      });
      downloadCsv(`master-items-${new Date().toISOString().slice(0, 10)}.csv`, masterItemsToCsv(rows, categories));
      setNotice(`Exported ${rows.length} items to Excel (CSV)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExportBusy(false);
    }
  }

  async function exportItemsPdf() {
    if (!token) return;
    setExportBusy(true);
    try {
      const rows = await fetchAllMasterItemsForExport(token, {
        q,
        categoryId: filterSubCategoryId || filterCategoryId || undefined,
        unitId: filterUnitId || undefined,
        gstPercent: filterGstPercent ? Number(filterGstPercent) : undefined,
        hasImages: filterHasImages === 'yes' ? true : filterHasImages === 'no' ? false : undefined,
        sort: itemSort,
        dir: itemDir,
      });
      printCatalogTablePdf(
        `Master items (${rows.length})`,
        ['Name', 'Category', 'Unit', 'MRP', 'GST %', 'Status'],
        rows.slice(0, 800).map((i) => [
          i.name,
          i.parentCategoryName ? `${i.parentCategoryName} › ${i.categoryName ?? ''}` : i.categoryName ?? '',
          i.unitName ?? '',
          i.mrp != null ? String(i.mrp) : '',
          i.gstPercent != null ? String(i.gstPercent) : '',
          i.status,
        ]),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setExportBusy(false);
    }
  }

  function exportCategoriesExcel() {
    const mode = showingSubs ? 'subcategories' : 'categories';
    const stamp = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `${mode}-${stamp}.csv`,
      categoriesToCsv(filteredCategories, mode),
    );
    setNotice(`Exported ${filteredCategories.length} ${mode} to Excel (CSV)`);
  }

  function exportCategoriesPdf() {
    const title = showingSubs
      ? `Sub-categories (${filteredCategories.length})`
      : `Categories (${filteredCategories.length})`;
    if (showingSubs) {
      printCatalogTablePdf(
        title,
        ['Name', 'Category', 'Line', 'Items'],
        filteredCategories.map((c) => [
          c.name,
          c.parentName ?? '',
          c.categoryLineName ?? '',
          String(c.itemCount ?? 0),
        ]),
      );
      return;
    }
    printCatalogTablePdf(
      title,
      ['Name', 'Category line', 'Items', 'Status'],
      filteredCategories.map((c) => [
        c.name,
        c.categoryLineName ?? '',
        String(c.itemCount ?? 0),
        c.status ?? 'ACTIVE',
      ]),
    );
  }

  function exportLinesExcel() {
    downloadCsv(
      `category-lines-${new Date().toISOString().slice(0, 10)}.csv`,
      categoryLinesToCsv(filteredLines),
    );
    setNotice(`Exported ${filteredLines.length} category lines to Excel (CSV)`);
  }

  function exportLinesPdf() {
    printCatalogTablePdf(
      `Category lines (${filteredLines.length})`,
      ['Name', 'Tagline', 'Sort', 'Categories'],
      filteredLines.map((line) => [
        line.name,
        line.tagline ?? '',
        String(line.sortOrder),
        String(line.categoryCount ?? 0),
      ]),
    );
  }

  function openEdit(cat: CategoryVm) {
    setEditing(cat);
    setEditName(cat.name);
    setEditDesc(scrubCompetitorBranding(cat.description ?? ''));
    setEditParentId(cat.parentId ?? '');
    setEditCatLineId(cat.categoryLineId ?? '');
    setError(null);
  }

  function categoryHasChildren(cat: CategoryVm): boolean {
    return categories.some((c) => c.parentId === cat.id);
  }

  function startConvertToSub(cat: CategoryVm) {
    if (categoryHasChildren(cat)) {
      setError(`Move sub-categories out of “${cat.name}” first, then convert it`);
      setNotice(null);
      return;
    }
    setConverting(cat);
    setConvertParentId('');
    setError(null);
    setNotice(null);
  }

  async function onConvertToSub(e: FormEvent) {
    e.preventDefault();
    if (!converting || !token) return;
    if (!convertParentId) {
      setError('Choose the category this should sit under');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateCategory(token, converting.id, {
        name: converting.name,
        description: converting.description ?? undefined,
        parentId: convertParentId,
        applyParent: true,
      });
      setHistoryRefresh((n) => n + 1);
      setNotice(
        `“${updated.name}” is now a sub-category under ${updated.parentName ?? 'the selected category'}`,
      );
      setConverting(null);
      setConvertParentId('');
      await loadLookups();
      setTab('subcategories');
      setCatQuery(updated.name);
      setCatPage(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not convert category');
    } finally {
      setBusy(false);
    }
  }

  async function onSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!editing || !token) return;
    const name = editNameNormalized;
    if (!name || editNameTaken) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateCategory(token, editing.id, {
        name,
        description: editDesc.trim() || undefined,
        parentId: editParentId || null,
        applyParent: true,
        categoryLineId: !editParentId ? editCatLineId || null : null,
        applyCategoryLine: !editParentId,
      });
      setHistoryRefresh((n) => n + 1);
      setNotice(
        updated.parentName
          ? `Sub-category “${updated.name}” updated`
          : `Category “${updated.name}” updated`,
      );
      setEditing(null);
      await loadLookups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update category failed');
    } finally {
      setBusy(false);
    }
  }

  function applyEditFormFromItem(item: MasterItemVm) {
    setEditItemName(item.name);
    setEditItemSearchNames(formatSearchNamesForUi(item.searchNames));
    const nextCategoryId = item.categoryId ?? itemCategoryId;
    setEditItemCategoryId(nextCategoryId);
    setEditItemParentCategoryId(parentIdForCategory(categories, nextCategoryId));
    setEditItemSubCategoryId(
      categories.find((c) => c.id === nextCategoryId)?.parentId ? nextCategoryId : '',
    );
    setEditItemUnitId(item.unitId ?? itemUnitId);
    setEditItemMrp(item.mrp != null ? String(item.mrp) : '');
    setEditItemHsn(item.hsnCode?.trim() ?? '');
    setEditItemBarcode(item.barcode?.trim() ?? '');
    setEditItemGst(formatGstSlab(item.gstPercent));
    setEditItemCess(item.cessPercent != null ? String(item.cessPercent) : '0');
    setEditItemTaxIncl(item.priceIncludesTax !== false);
    setEditItemOrigin(item.countryOfOrigin?.trim() || 'IN');
  }

  function openEditItem(item: MasterItemVm) {
    setEditingItem(item);
    applyEditFormFromItem(item);
    setError(null);
    if (!token) return;
    void fetchMasterItem(token, item.id)
      .then((fresh) => applyEditFormFromItem(fresh))
      .catch(() => {
        /* keep list row data if detail fetch fails */
      });
  }

  async function onSaveEditItem(e: FormEvent) {
    e.preventDefault();
    if (!editingItem || !token) return;
    const name = editItemName.trim();
    if (!name || !editItemCategoryId || !editItemUnitId) return;
    if (!isValidHsn(editItemHsn)) {
      setError('Enter a valid HSN code (4–8 digits). Save is blocked until HSN is set for GST invoices.');
      return;
    }
    if (!isValidBarcode(editItemBarcode)) {
      setError('Barcode must be 4–14 digits, or leave it empty.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateMasterItem(token, editingItem.id, {
        name,
        searchNames: editItemSearchNames.trim(),
        categoryId: editItemCategoryId,
        unitId: editItemUnitId,
        mrp: editItemMrp ? Number(editItemMrp) : undefined,
        barcode: editItemBarcode.trim(),
        hsnCode: editItemHsn.trim(),
        gstPercent: Number(editItemGst),
        cessPercent: editItemCess ? Number(editItemCess) : 0,
        priceIncludesTax: editItemTaxIncl,
        countryOfOrigin: editItemOrigin.trim() || 'IN',
      });
      const rowForList: MasterItemVm = {
        ...updated,
        barcode: updated.barcode ?? (editItemBarcode.trim() || null),
        hsnCode: updated.hsnCode ?? editItemHsn.trim(),
        gstPercent: updated.gstPercent ?? Number(editItemGst),
        cessPercent: updated.cessPercent ?? (editItemCess ? Number(editItemCess) : 0),
        priceIncludesTax: updated.priceIncludesTax ?? editItemTaxIncl,
        countryOfOrigin: updated.countryOfOrigin ?? (editItemOrigin.trim() || 'IN'),
      };
      setEditingItem(null);
      setItems((prev) =>
        patchMasterItemRow(
          prev,
          rowForList,
          categories,
          units,
          filterCategoryId,
          filterGstPercent,
          filterHasImages,
        ),
      );
      setHistoryRefresh((n) => n + 1);
      setNotice(`Item “${updated.name}” updated`);
      void loadItems();
      void loadLookups();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update item failed');
    } finally {
      setBusy(false);
    }
  }

  function filledMasterPhotos(item: MasterItemVm): UploadedMedia[] {
    return (item.imageUrls ?? [])
      .map((url) => mediaFromUrl(url))
      .filter((m): m is UploadedMedia => Boolean(m?.mediaId && m.url))
      .slice(0, MAX_PRODUCT_IMAGES);
  }

  async function persistMasterPhotos(photos: UploadedMedia[]) {
    if (!token || !imageItem) return false;
    if (!canWriteConfig) {
      setError('Write access required to change catalog images.');
      return false;
    }
    const urls = await setMasterItemImages(
      token,
      imageItem.id,
      photos.map((m) => ({ mediaId: m.mediaId, url: m.url })),
    );
    setItems((prev) =>
      prev.map((item) => (item.id === imageItem.id ? { ...item, imageUrls: urls } : item)),
    );
    return true;
  }

  async function replaceMasterSlot(slotIndex: number, file: File | undefined) {
    if (!token || !imageItem || !file) return;
    setImageBusy(true);
    setError(null);
    setNotice(null);
    try {
      const base = filledMasterPhotos(imageItem);
      const uploaded = await uploadCatalogImage(token, file);
      if (slotIndex < base.length) {
        base[slotIndex] = uploaded;
      } else if (slotIndex === base.length && base.length < MAX_PRODUCT_IMAGES) {
        base.push(uploaded);
      } else {
        throw new Error('Fill earlier photo slots first');
      }
      const ok = await persistMasterPhotos(base);
      if (ok) {
        setNotice(
          `Saved ${base.length} image${base.length === 1 ? '' : 's'} for ${imageItem.name}`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setImageBusy(false);
      setPendingImageSlot(null);
    }
  }

  async function removeMasterSlot(slotIndex: number) {
    if (!imageItem) return;
    setImageBusy(true);
    setError(null);
    setNotice(null);
    try {
      const next = filledMasterPhotos(imageItem).filter((_, i) => i !== slotIndex);
      const ok = await persistMasterPhotos(next);
      if (ok) {
        setNotice(
          next.length === 0
            ? 'Images cleared'
            : `Saved ${next.length} image${next.length === 1 ? '' : 's'} for ${imageItem.name}`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove image');
    } finally {
      setImageBusy(false);
    }
  }

  async function onClearImages() {
    if (!imageItem) return;
    setImageBusy(true);
    setError(null);
    setNotice(null);
    try {
      const ok = await persistMasterPhotos([]);
      if (ok) setNotice('Images cleared');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear images');
    } finally {
      setImageBusy(false);
    }
  }

  async function onPickCategoryImage(files: FileList | null) {
    if (!token || !imageCategory || !files?.[0]) return;
    setImageBusy(true);
    setError(null);
    setNotice(null);
    try {
      const uploaded = await uploadCatalogImage(token, files[0]);
      const updated = await setCategoryImage(token, imageCategory.id, {
        mediaId: uploaded.mediaId,
        url: uploaded.url,
      });
      setCategories((prev) => prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)));
      setNotice(`Cover saved for ${updated.name}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setImageBusy(false);
    }
  }

  async function onClearCategoryImage() {
    if (!token || !imageCategory) return;
    setImageBusy(true);
    setError(null);
    try {
      const updated = await setCategoryImage(token, imageCategory.id, null);
      setCategories((prev) => prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)));
      setNotice('Cover image cleared');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear cover');
    } finally {
      setImageBusy(false);
    }
  }

  useEffect(() => {
    if (!imageItemId) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setImageItemId(null);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [imageItemId]);

  useEffect(() => {
    setPendingImageSlot(null);
  }, [imageItemId]);

  useEffect(() => {
    if (!imageCategoryId) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setImageCategoryId(null);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [imageCategoryId]);

  useEffect(() => {
    if (!addItemOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) setAddItemOpen(false);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [addItemOpen, busy]);

  return (
    <PortalShell
      title="Master catalog"
      subtitle="Platform products vendors can list in their shops"
      onRefresh={() => {
        void loadLookups();
        void loadItems();
      }}
    >
      <ConfigWriteBanner noun="catalog items" />
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {notice ? <Banner tone="success">{notice}</Banner> : null}

      <div style={styles.tabs} role="tablist" aria-label="Catalog sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'items'}
          style={tab === 'items' ? styles.tabActive : styles.tab}
          onClick={() => setTab('items')}
        >
          Items
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'lines'}
          style={tab === 'lines' ? styles.tabActive : styles.tab}
          onClick={() => setTab('lines')}
        >
          Category lines
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'categories'}
          style={tab === 'categories' ? styles.tabActive : styles.tab}
          onClick={() => {
            setTab('categories');
            setCatQuery('');
            if (catSort === 'parent') setCatSort('name');
          }}
        >
          Categories
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'subcategories'}
          style={tab === 'subcategories' ? styles.tabActive : styles.tab}
          onClick={() => {
            setTab('subcategories');
            setCatQuery('');
          }}
        >
          Sub-categories
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'history'}
          style={tab === 'history' ? styles.tabActive : styles.tab}
          onClick={() => setTab('history')}
        >
          Change history
        </button>
      </div>

      {tab === 'history' && token ? (
        <div style={styles.historyPane}>
          <AdminHistoryPanel
            token={token}
            screen="catalog"
            refreshTick={historyRefresh}
            fullPage
            searchPlaceholder="Search changes (GST, HSN, name, category)…"
            emptyHint="Each save lists every field that changed (previous → new). GST %, HSN, MRP, category, and unit appear here."
          />
        </div>
      ) : null}

      {tab === 'items' ? (
        <div style={styles.itemsPage}>
          <section style={styles.listSection} aria-labelledby="catalog-master-items-heading">
          <div style={styles.toolbar}>
            <div style={styles.toolbarTop}>
              <div style={styles.toolbarLead}>
                <h2 id="catalog-master-items-heading" style={styles.h2}>
                  Master items
                  <span style={styles.countInline}>
                    {loading ? 'Loading…' : `${totalElements}`}
                  </span>
                </h2>
                <button
                  type="button"
                  style={styles.editLink}
                  onClick={() => {
                    setError(null);
                    setAddItemOpen(true);
                  }}
                >
                  Add item
                </button>
              </div>
              <div style={styles.bulkActions}>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={exportBusy || loading}
                  onClick={() => void exportItemsExcel()}
                >
                  Download Excel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={exportBusy || loading}
                  onClick={() => void exportItemsPdf()}
                >
                  Download PDF
                </Button>
              </div>
                <label style={styles.sortInline}>
                  Sort
                  <select
                    style={styles.sortSelect}
                    value={`${itemSort}-${itemDir}`}
                    aria-label="Sort items"
                    onChange={(e) => {
                      const [col, dir] = e.target.value.split('-') as [ItemSortKey, SortDir];
                      setItemSort(col);
                      setItemDir(dir);
                      setPage(0);
                    }}
                  >
                    <option value="name-asc">Name A–Z</option>
                    <option value="name-desc">Name Z–A</option>
                    <option value="category-asc">Category A–Z</option>
                    <option value="category-desc">Category Z–A</option>
                    <option value="unit-asc">Unit A–Z</option>
                    <option value="unit-desc">Unit Z–A</option>
                    <option value="mrp-asc">MRP low–high</option>
                    <option value="mrp-desc">MRP high–low</option>
                  </select>
                </label>
              </div>
              <form style={styles.filterBar} onSubmit={onSearch}>
                <label style={styles.searchLead}>
                  <span style={styles.searchGlyph} aria-hidden>
                    ⌕
                  </span>
                  <input
                    style={styles.searchInput}
                    value={qDraft}
                    onChange={(e) => setQDraft(e.target.value)}
                    placeholder="Search name, other names, barcode, or product ID"
                    aria-label="Search master items"
                  />
                </label>
                <SearchSelect
                  compact
                  noun="categories"
                  value={filterParentId}
                  options={[{ value: '', label: 'All categories' }, ...parentCategoryOptions]}
                  onChange={(id) => {
                    setFilterParentId(id);
                    setFilterSubCategoryId('');
                    setFilterCategoryId(id);
                    setPage(0);
                  }}
                  placeholder="Category"
                />
                <SearchSelect
                  compact
                  noun="sub-categories"
                  value={filterSubCategoryId}
                  options={[{ value: '', label: filterParentId ? 'All sub-categories' : 'Sub-category' }, ...filterSubOptions]}
                  onChange={(id) => {
                    setFilterSubCategoryId(id);
                    setFilterCategoryId(id || filterParentId);
                    setPage(0);
                  }}
                  placeholder="Sub-category"
                />
                <SearchSelect
                  compact
                  noun="units"
                  value={filterUnitId}
                  options={[{ value: '', label: 'All units' }, ...unitOptions]}
                  onChange={(id) => {
                    setFilterUnitId(id);
                    setPage(0);
                  }}
                  placeholder="Unit"
                />
                <label style={styles.gstFilter}>
                  <span style={styles.gstFilterLabel}>GST</span>
                  <select
                    style={styles.gstFilterSelect}
                    value={filterGstPercent}
                    aria-label="Filter by GST percent"
                    onChange={(e) => {
                      setFilterGstPercent(e.target.value);
                      setPage(0);
                    }}
                  >
                    {GST_FILTER_OPTIONS.map((opt) => (
                      <option key={opt.value || 'all'} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label style={styles.gstFilter}>
                  <span style={styles.gstFilterLabel}>Images</span>
                  <select
                    style={styles.gstFilterSelect}
                    value={filterHasImages}
                    aria-label="Filter by product images"
                    onChange={(e) => {
                      setFilterHasImages(e.target.value);
                      setPage(0);
                    }}
                  >
                    {IMAGE_FILTER_OPTIONS.map((opt) => (
                      <option key={opt.value || 'all'} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </form>
            </div>

            <div style={styles.tableWrapFill}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <SortTh
                      label="Item"
                      column="name"
                      active={itemSort}
                      dir={itemDir}
                      onSort={toggleItemSort}
                    />
                    <th style={styles.th}>ID</th>
                    <SortTh
                      label="Category"
                      column="category"
                      active={itemSort}
                      dir={itemDir}
                      onSort={toggleItemSort}
                    />
                    <th style={styles.th}>Sub-category</th>
                    <SortTh
                      label="Unit"
                      column="unit"
                      active={itemSort}
                      dir={itemDir}
                      onSort={toggleItemSort}
                    />
                    <SortTh
                      label="MRP"
                      column="mrp"
                      active={itemSort}
                      dir={itemDir}
                      onSort={toggleItemSort}
                      align="right"
                    />
                    <th style={styles.thRight}>HSN</th>
                    <th style={styles.th}>Barcode</th>
                    <th style={styles.thRight}>GST</th>
                    <th style={styles.thRight}> </th>
                  </tr>
                </thead>
                <tbody>
                  {items.length === 0 && !loading ? (
                    <tr>
                      <td colSpan={10} style={styles.empty}>
                        No master items match.
                      </td>
                    </tr>
                  ) : (
                    items.map((item) => (
                      <tr key={item.id}>
                        <td style={styles.td}>
                          <div style={styles.itemCell}>
                            <button
                              type="button"
                              style={styles.thumbBtn}
                              title="Manage images"
                              aria-label={`Manage images for ${item.name}`}
                              onClick={() => setImageItemId(item.id)}
                            >
                              <Thumb urls={item.imageUrls} />
                            </button>
                            <span style={styles.itemText}>
                              <strong>{item.name}</strong>
                              {item.searchNames ? (
                                <span
                                  style={styles.aliasLine}
                                  title={formatSearchNamesForUi(item.searchNames)}
                                >
                                  {formatSearchNamesForUi(item.searchNames)}
                                </span>
                              ) : null}
                            </span>
                          </div>
                        </td>
                        <td style={styles.productId} title={item.productCode || item.id}>
                          {item.productCode || item.id}
                        </td>
                        <td style={styles.tdMuted}>{item.parentCategoryName ?? item.categoryName ?? '—'}</td>
                        <td style={styles.tdMuted}>
                          {item.parentCategoryName ? item.categoryName ?? '—' : '—'}
                        </td>
                        <td style={styles.tdMuted}>{item.unitName ?? '—'}</td>
                        <td style={{ ...styles.td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                          {item.mrp != null ? `₹${Number(item.mrp).toFixed(0)}` : '—'}
                        </td>
                        <td style={{ ...styles.tdMuted, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                          {item.hsnCode?.trim() ? item.hsnCode : '—'}
                        </td>
                        <td style={{ ...styles.tdMuted, fontVariantNumeric: 'tabular-nums' }}>
                          {item.barcode?.trim() ? item.barcode : '—'}
                        </td>
                        <td style={{ ...styles.tdMuted, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                          {item.gstPercent != null ? `${item.gstPercent}%` : '—'}
                        </td>
                        <td style={styles.tdRight}>
                          <div style={styles.rowActions}>
                            <button
                              type="button"
                              style={styles.editLink}
                              disabled={busy}
                              onClick={() => openEditItem(item)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              style={styles.deleteLink}
                              disabled={busy}
                              onClick={() => {
                                setItemDeleteAlert(null);
                                setItemVendorUsages(null);
                                setItemVendorUsagesError(null);
                                setPendingItemDelete(item);
                              }}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <Pager
              page={page}
              totalPages={totalPages}
              total={totalElements}
              loading={loading}
              onPrev={() => setPage((p) => Math.max(0, p - 1))}
              onNext={() => setPage((p) => p + 1)}
              onPage={setPage}
            />
          </section>
        </div>
      ) : tab === 'lines' ? (
        <div style={styles.itemsPage}>
          <section style={styles.sectionCard} aria-labelledby="catalog-add-line-heading">
            <div style={styles.addStripHead}>
              <h2 id="catalog-add-line-heading" style={styles.addTitle}>
                Add category line
              </h2>
            </div>
            <form
              style={{
                ...styles.catFormInline,
                gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 1.2fr) 72px 88px 56px minmax(140px, auto)',
              }}
              onSubmit={(e) => void onCreateLine(e)}
            >
              <TextField
                label="Name"
                value={lineName}
                onChange={(e) => setLineName(e.target.value)}
                placeholder="e.g. Fresh items"
              />
              <TextField
                label="Tagline"
                value={lineTagline}
                onChange={(e) => setLineTagline(e.target.value)}
                placeholder="Farm to your door"
              />
              <TextField
                label="Sort"
                value={lineSort}
                onChange={(e) => setLineSort(e.target.value)}
                placeholder="10"
              />
              <TextField
                label="Accent"
                value={lineAccent}
                onChange={(e) => setLineAccent(e.target.value)}
                placeholder="#009111"
              />
              <TextField
                label="Icon"
                value={lineEmoji}
                onChange={(e) => setLineEmoji(e.target.value)}
                placeholder="🥬"
              />
              <div style={styles.addCreateWrap}>
                <Button type="submit" size="sm" disabled={busy || !lineName.trim() || !canWriteConfig}>
                  Create line
                </Button>
              </div>
            </form>
          </section>
          <section style={styles.listSection} aria-labelledby="catalog-lines-heading">
            <div style={styles.toolbar}>
              <div style={styles.toolbarTop}>
                <h2 id="catalog-lines-heading" style={styles.h2}>
                  Category lines
                  <span style={styles.countInline}>{filteredLines.length}</span>
                </h2>
                <div style={styles.bulkActions}>
                  <Button type="button" size="sm" variant="ghost" disabled={exportBusy} onClick={exportLinesExcel}>
                    Download Excel
                  </Button>
                  <Button type="button" size="sm" variant="ghost" disabled={exportBusy} onClick={exportLinesPdf}>
                    Download PDF
                  </Button>
                </div>
              </div>
              <TextField
                label="Search"
                value={lineQuery}
                onChange={(e) => setLineQuery(e.target.value)}
                placeholder="Search category lines"
                aria-label="Search category lines"
              />
            </div>
            <div style={styles.tableWrap}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>Name</th>
                    <th style={styles.th}>Tagline</th>
                    <th style={styles.th}>Sort</th>
                    <th style={styles.th}>Categories</th>
                    <th style={styles.thRight}> </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLines.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={styles.empty}>
                        {lineQuery.trim() ? 'No category lines match.' : 'No category lines yet.'}
                      </td>
                    </tr>
                  ) : (
                    filteredLines.map((line) => (
                      <tr key={line.id}>
                        <td style={styles.td}>
                          <strong>
                            {line.iconEmoji ? `${line.iconEmoji} ` : ''}
                            {line.name}
                          </strong>
                        </td>
                        <td style={styles.tdMuted}>{line.tagline || '—'}</td>
                        <td style={styles.tdMuted}>{line.sortOrder}</td>
                        <td style={styles.tdMuted}>{line.categoryCount ?? 0}</td>
                        <td style={styles.tdRight}>
                          <div style={styles.rowActions}>
                            <button
                              type="button"
                              style={styles.editLink}
                              disabled={busy || !canWriteConfig}
                              onClick={() => openEditLine(line)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              style={styles.deleteLink}
                              disabled={busy || !canWriteConfig}
                              onClick={() => setPendingLineDelete(line)}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : tab === 'categories' || tab === 'subcategories' ? (
        <div style={styles.itemsPage}>
          <section style={styles.sectionCard} aria-labelledby="catalog-add-category-heading">
            <div style={styles.addStripHead}>
              <h2 id="catalog-add-category-heading" style={styles.addTitle}>
                {showingSubs ? 'Add sub-category' : 'Add category'}
              </h2>
            </div>
            <form
              style={{
                ...styles.catFormInline,
                gridTemplateColumns: showingSubs
                  ? 'minmax(0, 1.1fr) minmax(0, 1.1fr) minmax(0, 1.4fr) minmax(160px, auto)'
                  : 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.2fr) minmax(160px, auto)',
              }}
              onSubmit={(e) => void onCreateCategory(e)}
            >
              <TextField
                id="catalog-category-name"
                label="Name"
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder={showingSubs ? 'e.g. Basmati' : 'e.g. Dairy'}
              />
              {showingSubs ? (
                <SearchSelect
                  compact
                  label="Category"
                  noun="categories"
                  value={catParentId}
                  options={parentCategoryOptions}
                  onChange={setCatParentId}
                  placeholder="Choose category"
                />
              ) : (
                <SearchSelect
                  compact
                  label="Category line"
                  noun="category lines"
                  value={catLineId}
                  options={[{ value: '', label: 'No line' }, ...lineOptions]}
                  onChange={setCatLineId}
                  placeholder="Choose line"
                />
              )}
              <TextField
                label="Description"
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Optional"
              />
              <div style={styles.addCreateWrap}>
                <Button
                  type="submit"
                  size="sm"
                  disabled={
                    busy ||
                    !catNameNormalized ||
                    catNameTaken ||
                    (showingSubs && !catParentId)
                  }
                >
                  {showingSubs ? 'Create sub-category' : 'Create category'}
                </Button>
              </div>
              {catNameTaken ? (
                <span style={styles.dupHint}>“{catNameNormalized}” exists</span>
              ) : null}
            </form>
          </section>

          <section style={styles.listSection} aria-labelledby="catalog-categories-heading">
          <div style={styles.toolbar}>
            <div style={styles.toolbarTop}>
              <h2 id="catalog-categories-heading" style={styles.h2}>
                {showingSubs ? 'Sub-categories' : 'Categories'}
                <span style={styles.countInline}>{filteredCategories.length}</span>
              </h2>
              <label style={styles.sortInline}>
                Sort
                <select
                  style={styles.sortSelect}
                  value={`${catSort}-${catDir}`}
                  aria-label={showingSubs ? 'Sort sub-categories' : 'Sort categories'}
                  onChange={(e) => {
                    const [col, dir] = e.target.value.split('-') as [CatSortKey, SortDir];
                    setCatSort(col);
                    setCatDir(dir);
                    setCatPage(0);
                  }}
                >
                  <option value="name-asc">Name A–Z</option>
                  <option value="name-desc">Name Z–A</option>
                  {showingSubs ? (
                    <>
                      <option value="parent-asc">Category A–Z</option>
                      <option value="parent-desc">Category Z–A</option>
                    </>
                  ) : null}
                  <option value="description-asc">Description A–Z</option>
                  <option value="description-desc">Description Z–A</option>
                  <option value="items-desc">Items high–low</option>
                  <option value="items-asc">Items low–high</option>
                </select>
              </label>
              <div style={styles.bulkActions}>
                <div style={styles.bulkActions}>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={exportBusy}
                  onClick={exportCategoriesExcel}
                >
                  Download Excel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={exportBusy}
                  onClick={exportCategoriesPdf}
                >
                  Download PDF
                </Button>
              </div>
              <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy || !bulkVisibility.canPauseAll}
                  onClick={() => setPendingPauseAll(true)}
                >
                  Pause all
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || !bulkVisibility.canResumeAll}
                  onClick={() => setPendingPauseAll(false)}
                >
                  Resume all
                </Button>
              </div>
            </div>
            <label style={styles.searchLead}>
              <span style={styles.searchGlyph} aria-hidden>
                ⌕
              </span>
              <input
                style={styles.searchInput}
                value={catQuery}
                onChange={(e) => setCatQuery(e.target.value)}
                placeholder={showingSubs ? 'Search sub-categories' : 'Search categories'}
                aria-label={showingSubs ? 'Search sub-categories' : 'Search categories'}
              />
            </label>
          </div>
          <div style={styles.tableWrapFill}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>Cover</th>
                  <SortTh
                    label="Name"
                    column="name"
                    active={catSort}
                    dir={catDir}
                    onSort={toggleCatSort}
                  />
                  {showingSubs ? (
                    <SortTh
                      label="Category"
                      column="parent"
                      active={catSort}
                      dir={catDir}
                      onSort={toggleCatSort}
                    />
                  ) : null}
                  <th style={styles.th}>Category line</th>
                  <SortTh
                    label="Description"
                    column="description"
                    active={catSort}
                    dir={catDir}
                    onSort={toggleCatSort}
                  />
                  <SortTh
                    label="Items"
                    column="items"
                    active={catSort}
                    dir={catDir}
                    onSort={toggleCatSort}
                    align="right"
                  />
                  <th style={styles.th}>Status</th>
                  <th style={styles.thRight}> </th>
                </tr>
              </thead>
              <tbody>
                {pagedCategories.length === 0 ? (
                  <tr>
                    <td colSpan={showingSubs ? 8 : 7} style={styles.empty}>
                      {catQuery.trim()
                        ? showingSubs
                          ? 'No sub-categories match.'
                          : 'No categories match.'
                        : showingSubs
                          ? 'No sub-categories yet.'
                          : 'No categories yet.'}
                    </td>
                  </tr>
                ) : (
                  pagedCategories.map((c) => (
                    <tr key={c.id}>
                      <td style={styles.td}>
                        <button
                          type="button"
                          style={styles.thumbBtn}
                          title="Category cover for buyer home"
                          aria-label={`Cover image for ${c.name}`}
                          onClick={() => setImageCategoryId(c.id)}
                        >
                          <Thumb urls={c.imageUrl ? [c.imageUrl] : []} />
                        </button>
                      </td>
                      <td style={styles.td}>
                        <strong>{c.name}</strong>
                      </td>
                      {showingSubs ? <td style={styles.tdMuted}>{c.parentName || '—'}</td> : null}
                      <td style={styles.tdMuted}>{c.categoryLineName || '—'}</td>
                      <td style={styles.tdMuted}>
                        {scrubCompetitorBranding(c.description || '') || '—'}
                      </td>
                      <td
                        style={{
                          ...styles.tdMuted,
                          textAlign: 'right',
                          fontVariantNumeric: 'tabular-nums',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <button
                          type="button"
                          style={styles.countLink}
                          aria-label={`Show ${c.itemCount ?? 0} items in ${c.name}`}
                          onClick={() => setItemsCategory(c)}
                        >
                          {c.itemCount ?? 0}
                        </button>
                      </td>
                      <td style={styles.tdMuted}>{visibilityLabel(c)}</td>
                      <td style={styles.tdRight}>
                        <div style={styles.rowActions}>
                          {!c.parentId ? (
                            <>
                              <button
                                type="button"
                                style={styles.editLink}
                                disabled={busy}
                                onClick={() => startAddSubCategory(c)}
                              >
                                Add sub
                              </button>
                              <button
                                type="button"
                                style={styles.editLink}
                                disabled={busy}
                                onClick={() => startConvertToSub(c)}
                              >
                                Make sub
                              </button>
                            </>
                          ) : null}
                          <button
                            type="button"
                            style={styles.editLink}
                            disabled={busy}
                            onClick={() => openEdit(c)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            style={styles.pauseLink}
                            disabled={busy}
                            onClick={() => setPendingPause(c)}
                          >
                            {c.status === 'INACTIVE' ? 'Resume' : 'Pause'}
                          </button>
                          <button
                            type="button"
                            style={styles.editLink}
                            disabled={busy}
                            onClick={() => setTownsCategory(c)}
                          >
                            Towns
                          </button>
                          <button
                            type="button"
                            style={styles.deleteLink}
                            disabled={busy}
                            onClick={() => {
                              setDeleteAlert(null);
                              setPendingDelete(c);
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <Pager
            page={safeCatPage}
            totalPages={filteredCategories.length === 0 ? 0 : catTotalPages}
            total={filteredCategories.length}
            noun={showingSubs ? 'sub-categories' : 'categories'}
            onPrev={() => setCatPage((p) => Math.max(0, p - 1))}
            onNext={() => setCatPage((p) => p + 1)}
            onPage={setCatPage}
          />
          </section>
        </div>
      ) : null}

      {addItemOpen ? (
        <div
          style={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) setAddItemOpen(false);
          }}
        >
          <form
            style={styles.addItemDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="catalog-add-item-heading"
            onSubmit={(e) => void onCreateItem(e)}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div style={styles.addStripHead}>
              <h2 id="catalog-add-item-heading" style={styles.addTitle}>
                Add item
              </h2>
              <span style={styles.addHintInline}>HSN required (4–8 digits) · GST-inclusive MRP usual</span>
              <button
                type="button"
                style={styles.modalClose}
                aria-label="Close"
                disabled={busy}
                onClick={() => setAddItemOpen(false)}
              >
                ✕
              </button>
            </div>
            {error ? <p style={styles.fieldError}>{error}</p> : null}
            <div style={styles.addForm}>
              <div style={styles.addRowPrimary}>
                <TextField
                  label="Name"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="e.g. Tomato"
                />
                <TextField
                  label="Other names"
                  value={itemSearchNames}
                  onChange={(e) => setItemSearchNames(e.target.value)}
                  placeholder="tamatar, tomato local"
                />
                <SearchSelect
                  compact
                  label="Category"
                  noun="categories"
                  value={itemParentCategoryId}
                  options={parentCategoryOptions}
                  onChange={(id) => {
                    setItemParentCategoryId(id);
                    const kids = childCategories(categories, id);
                    const nextSub = kids[0]?.id ?? '';
                    setItemSubCategoryId(nextSub);
                    setItemCategoryId(leafCategoryId(categories, id, nextSub) || (kids.length ? '' : id));
                  }}
                  placeholder="Category"
                />
                <SearchSelect
                  compact
                  label="Sub-category"
                  noun="sub-categories"
                  value={itemSubCategoryId}
                  options={itemSubOptions}
                  onChange={(id) => {
                    setItemSubCategoryId(id);
                    setItemCategoryId(id);
                  }}
                  placeholder={itemSubOptions.length ? 'Sub-category' : 'None'}
                />
                <SearchSelect
                  compact
                  label="Unit"
                  noun="units"
                  value={itemUnitId}
                  options={unitOptions}
                  onChange={setItemUnitId}
                  placeholder="Unit"
                />
                <TextField
                  label="MRP"
                  value={itemMrp}
                  onChange={(e) => setItemMrp(e.target.value)}
                  inputMode="decimal"
                  placeholder="Opt."
                />
                <TextField
                  label="HSN"
                  value={itemHsn}
                  onChange={(e) => setItemHsn(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  inputMode="numeric"
                  placeholder="4–8 digits"
                />
                <TextField
                  label="Barcode"
                  value={itemBarcode}
                  onChange={(e) => setItemBarcode(e.target.value.replace(/\D/g, '').slice(0, 14))}
                  inputMode="numeric"
                  placeholder="Optional"
                />
              </div>
              <div style={styles.addRowSecondary}>
                <label style={styles.fieldMini}>
                  GST %
                  <select
                    style={styles.miniSelectCompact}
                    value={itemGst}
                    onChange={(e) => setItemGst(e.target.value)}
                  >
                    {GST_SLAB_OPTIONS.map((g) => (
                      <option key={g} value={g}>
                        {g}%
                      </option>
                    ))}
                  </select>
                </label>
                <TextField
                  label="Cess %"
                  value={itemCess}
                  onChange={(e) => setItemCess(e.target.value)}
                  inputMode="decimal"
                  placeholder="0"
                />
                <TextField
                  label="Origin"
                  value={itemOrigin}
                  onChange={(e) => setItemOrigin(e.target.value.toUpperCase().slice(0, 2))}
                  placeholder="IN"
                />
                <label style={styles.checkMini}>
                  <input
                    type="checkbox"
                    checked={itemTaxIncl}
                    onChange={(e) => setItemTaxIncl(e.target.checked)}
                  />
                  Incl. GST
                </label>
                <div style={styles.addCreateWrap}>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={busy || !itemName.trim() || !itemCategoryId || !itemUnitId}
                  >
                    {busy ? 'Creating…' : 'Create'}
                  </Button>
                </div>
              </div>
              {!itemHsn.trim() || isValidHsn(itemHsn) ? null : (
                <p style={styles.fieldError}>HSN must be 4–8 digits.</p>
              )}
              {!itemBarcode.trim() || isValidBarcode(itemBarcode) ? null : (
                <p style={styles.fieldError}>Barcode must be 4–14 digits.</p>
              )}
            </div>
          </form>
        </div>
      ) : null}

      {itemsCategory && token ? (
        <CategoryItemsDialog
          token={token}
          category={itemsCategory}
          categoryOptions={categoryOptions}
          canWrite={canWriteConfig}
          onClose={() => setItemsCategory(null)}
          onChanged={() => {
            setHistoryRefresh((n) => n + 1);
            void loadLookups();
            void loadItems();
          }}
        />
      ) : null}

      {imageItem ? (
        <div
          style={styles.modalBackdrop}
          role="presentation"
          onClick={() => setImageItemId(null)}
        >
          <div
            style={styles.imageModal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="master-images-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div style={styles.modalHead}>
              <div>
                <h3 id="master-images-title" style={styles.h3}>
                  Images · {imageItem.name}
                </h3>
                <p style={styles.meta}>
                  {filledMasterPhotos(imageItem).length}/{MAX_PRODUCT_IMAGES} photos. Vendors inherit
                  these when they add this item.
                </p>
              </div>
              <button
                type="button"
                style={styles.modalClose}
                aria-label="Close"
                onClick={() => setImageItemId(null)}
              >
                ✕
              </button>
            </div>

            <div style={styles.slotsRow}>
              {productImageSlotIndexes(filledMasterPhotos(imageItem).length).map((index) => {
                const filled = filledMasterPhotos(imageItem);
                const slot = filled[index] ?? null;
                const canAdd = canWriteConfig && !slot && index === filled.length;
                const canChange = canWriteConfig && Boolean(slot);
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
                        <img src={slot.url} alt="" style={styles.thumbLargeFill} />
                      ) : (
                        <span style={styles.slotEmpty}>{lockedEmpty ? '—' : 'Empty'}</span>
                      )}
                    </div>
                    <div style={styles.slotActions}>
                      {canChange || canAdd ? (
                        <label
                          style={{
                            ...styles.slotBtn,
                            opacity: imageBusy ? 0.6 : 1,
                          }}
                        >
                          {imageBusy && pendingImageSlot === index
                            ? '…'
                            : canChange
                              ? 'Change'
                              : 'Add photo'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            hidden
                            disabled={imageBusy || !canWriteConfig}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              setPendingImageSlot(index);
                              void replaceMasterSlot(index, file);
                            }}
                          />
                        </label>
                      ) : !canWriteConfig && slot ? (
                        <span style={styles.slotHint}>View only</span>
                      ) : (
                        <span style={styles.slotHint}>
                          {canWriteConfig
                            ? `Add photo ${filled.length + 1} first`
                            : '—'}
                        </span>
                      )}
                      {canWriteConfig && slot ? (
                        <button
                          type="button"
                          style={styles.slotBtnGhost}
                          disabled={imageBusy}
                          onClick={() => void removeMasterSlot(index)}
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
                disabled={
                  imageBusy ||
                  !canWriteConfig ||
                  filledMasterPhotos(imageItem).length === 0
                }
                title={canWriteConfig ? undefined : 'Write access required'}
                onClick={() => void onClearImages()}
              >
                Clear images
              </Button>
              <Button type="button" variant="secondary" onClick={() => setImageItemId(null)}>
                Done
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {imageCategory ? (
        <div
          style={styles.modalBackdrop}
          role="presentation"
          onClick={() => setImageCategoryId(null)}
        >
          <div
            style={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="category-cover-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div style={styles.modalHead}>
              <div>
                <h3 id="category-cover-title" style={styles.h3}>
                  Cover · {imageCategory.name}
                </h3>
                <p style={styles.meta}>One photo for the buyer category tile.</p>
              </div>
              <button
                type="button"
                style={styles.modalClose}
                aria-label="Close"
                onClick={() => setImageCategoryId(null)}
              >
                ✕
              </button>
            </div>
            <div style={styles.thumbsRow}>
              {imageCategory.imageUrl ? (
                <img src={imageCategory.imageUrl} alt="" style={styles.thumbLarge} />
              ) : null}
              <label style={styles.uploadTile}>
                {imageBusy ? '…' : imageCategory.imageUrl ? 'Replace' : '+ Add'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  hidden
                  disabled={imageBusy}
                  onChange={(e) => {
                    void onPickCategoryImage(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            <div style={styles.imageActions}>
              <Button
                type="button"
                variant="ghost"
                disabled={imageBusy || !imageCategory.imageUrl}
                onClick={() => void onClearCategoryImage()}
              >
                Clear
              </Button>
              <Button type="button" variant="secondary" onClick={() => setImageCategoryId(null)}>
                Done
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {editingItem ? (
        <div
          style={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) setEditingItem(null);
          }}
        >
          <form
            style={styles.editDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-item-title"
            onSubmit={(e) => void onSaveEditItem(e)}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <h2 id="edit-item-title" style={styles.editTitle}>
              Edit item
            </h2>
            <div style={styles.editRow}>
              <TextField
                label="Name"
                value={editItemName}
                onChange={(e) => setEditItemName(e.target.value)}
              />
              <TextField
                label="Other names"
                value={editItemSearchNames}
                onChange={(e) => setEditItemSearchNames(e.target.value)}
                placeholder="tamatar, tomato local"
                disabled={busy}
              />
              <SearchSelect
                compact
                label="Category"
                noun="categories"
                value={editItemParentCategoryId}
                options={parentCategoryOptions}
                onChange={(id) => {
                  setEditItemParentCategoryId(id);
                  const kids = childCategories(categories, id);
                  const nextSub = kids[0]?.id ?? '';
                  setEditItemSubCategoryId(nextSub);
                  setEditItemCategoryId(leafCategoryId(categories, id, nextSub) || (kids.length ? '' : id));
                }}
                placeholder="Search category"
                disabled={busy}
              />
              <SearchSelect
                compact
                label="Sub-category"
                noun="sub-categories"
                value={editItemSubCategoryId}
                options={editItemSubOptions}
                onChange={(id) => {
                  setEditItemSubCategoryId(id);
                  setEditItemCategoryId(id);
                }}
                placeholder={editItemSubOptions.length ? 'Sub-category' : 'None'}
                disabled={busy}
              />
              <SearchSelect
                compact
                label="Unit"
                noun="units"
                value={editItemUnitId}
                options={unitOptions}
                onChange={setEditItemUnitId}
                placeholder="Search unit"
                disabled={busy}
              />
              <TextField
                label="MRP"
                value={editItemMrp}
                onChange={(e) => setEditItemMrp(e.target.value)}
                inputMode="decimal"
                placeholder="Optional"
              />
              <TextField
                label="HSN code"
                value={editItemHsn}
                onChange={(e) => setEditItemHsn(e.target.value.replace(/\D/g, '').slice(0, 8))}
                inputMode="numeric"
                placeholder="4–8 digits"
              />
              {!isValidHsn(editItemHsn) ? (
                <p style={styles.fieldError}>
                  HSN is required (4–8 digits) for GST invoices — e.g. 18069010 for chocolate.
                </p>
              ) : null}
              <label style={styles.fieldMini}>
                GST %
                <select
                  style={styles.miniSelect}
                  value={editItemGst}
                  disabled={busy}
                  onChange={(e) => setEditItemGst(e.target.value)}
                >
                  {GST_SLAB_OPTIONS.map((g) => (
                    <option key={g} value={g}>
                      {g}%
                    </option>
                  ))}
                </select>
              </label>
              <TextField
                label="Cess %"
                value={editItemCess}
                onChange={(e) => setEditItemCess(e.target.value)}
                inputMode="decimal"
                disabled={busy}
              />
              <TextField
                label="Barcode"
                value={editItemBarcode}
                onChange={(e) => setEditItemBarcode(e.target.value.replace(/\D/g, '').slice(0, 14))}
                inputMode="numeric"
                placeholder="Optional"
                disabled={busy}
              />
              {!editItemBarcode.trim() || isValidBarcode(editItemBarcode) ? null : (
                <p style={{ ...styles.fieldError, gridColumn: '1 / -1' }}>Barcode must be 4–14 digits.</p>
              )}
              <TextField
                label="Country of origin"
                value={editItemOrigin}
                onChange={(e) => setEditItemOrigin(e.target.value.toUpperCase().slice(0, 2))}
                disabled={busy}
              />
              <label style={styles.checkMini}>
                <input
                  type="checkbox"
                  checked={editItemTaxIncl}
                  disabled={busy}
                  onChange={(e) => setEditItemTaxIncl(e.target.checked)}
                />
                Price includes GST
              </label>
            </div>
            <div style={styles.editActions}>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setEditingItem(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={busy || !editItemName.trim() || !editItemCategoryId || !editItemUnitId}
              >
                {busy ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {converting ? (
        <div
          style={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) setConverting(null);
          }}
        >
          <form
            style={styles.editDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="convert-category-title"
            onSubmit={(e) => void onConvertToSub(e)}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <h2 id="convert-category-title" style={styles.editTitle}>
              Make sub-category
            </h2>
            <p style={styles.pagerMeta}>
              “{converting.name}” will move under the category you choose. Its items stay with it.
            </p>
            <SearchSelect
              compact
              label="Category"
              noun="categories"
              value={convertParentId}
              options={parentCategoryOptions.filter((opt) => opt.value !== converting.id)}
              onChange={setConvertParentId}
              placeholder="Choose category"
            />
            <div style={styles.editActions}>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setConverting(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || !convertParentId}>
                {busy ? 'Saving…' : 'Convert'}
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {editingLine ? (
        <div
          style={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) setEditingLine(null);
          }}
        >
          <form
            style={styles.editDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-line-title"
            onSubmit={(e) => void onSaveLine(e)}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <h2 id="edit-line-title" style={styles.editTitle}>
              Edit category line
            </h2>
            <div style={styles.editRow}>
              <TextField label="Name" value={lineName} onChange={(e) => setLineName(e.target.value)} />
              <TextField label="Tagline" value={lineTagline} onChange={(e) => setLineTagline(e.target.value)} />
              <TextField label="Sort order" value={lineSort} onChange={(e) => setLineSort(e.target.value)} />
              <TextField label="Accent color" value={lineAccent} onChange={(e) => setLineAccent(e.target.value)} />
              <TextField label="Icon" value={lineEmoji} onChange={(e) => setLineEmoji(e.target.value)} />
            </div>
            <div style={styles.editActions}>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setEditingLine(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || !lineName.trim()}>
                {busy ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(pendingLineDelete)}
        title="Delete category line?"
        description={
          pendingLineDelete
            ? `“${pendingLineDelete.name}” will be removed. Reassign its categories first.`
            : ''
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        danger
        busy={busy}
        onConfirm={() => void onConfirmDeleteLine()}
        onClose={() => {
          if (!busy) setPendingLineDelete(null);
        }}
      />

      {editing ? (
        <div
          style={styles.modalBackdrop}
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) setEditing(null);
          }}
        >
          <form
            style={styles.editDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-category-title"
            onSubmit={(e) => void onSaveEdit(e)}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <h2 id="edit-category-title" style={styles.editTitle}>
              {editing.parentId ? 'Edit sub-category' : 'Edit category'}
            </h2>
            <div style={styles.editRow}>
              <TextField
                label="Name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
              <SearchSelect
                compact
                label="Parent category"
                noun="categories"
                value={editParentId}
                options={[
                  { value: '', label: 'Top-level category' },
                  ...parentCategoryOptions.filter((opt) => opt.value !== editing?.id),
                ]}
                onChange={(id) => {
                  setEditParentId(id);
                  if (id) setEditCatLineId('');
                }}
                placeholder="Top-level category"
              />
              {!editParentId ? (
                <SearchSelect
                  compact
                  label="Category line"
                  noun="category lines"
                  value={editCatLineId}
                  options={[{ value: '', label: 'No line' }, ...lineOptions]}
                  onChange={setEditCatLineId}
                  placeholder="Choose line"
                />
              ) : null}
              <TextField
                label="Description"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                placeholder="Optional"
              />
            </div>
            {editNameTaken ? (
              <p style={styles.dupHint}>“{editNameNormalized}” already exists</p>
            ) : null}
            <div style={styles.editActions}>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || !editNameNormalized || editNameTaken}>
                {busy ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {townsCategory ? (
        <CategoryTownVisibilityDialog
          token={token}
          category={townsCategory}
          busy={busy}
          onClose={() => setTownsCategory(null)}
          onSaved={(next) => {
            upsertCategory(next);
            setNotice(`Town visibility updated for “${next.name}”`);
          }}
          onError={(message) => setError(message)}
        />
      ) : null}

      <ConfirmDialog
        open={pendingPauseAll !== null}
        title={pendingPauseAll ? 'Pause all categories?' : 'Resume all categories?'}
        description={
          pendingPauseAll
            ? `All ${categories.length} categories will be hidden from buyers in every town, including towns launched later. Town exceptions are cleared. Listings stay in the catalog.`
            : `All ${categories.length} categories will show in every town, including towns launched later. Town exceptions are cleared.`
        }
        confirmLabel={pendingPauseAll ? 'Pause all' : 'Resume all'}
        cancelLabel="Cancel"
        danger={pendingPauseAll === true}
        busy={busy}
        onConfirm={() => void onConfirmPauseAll()}
        onClose={() => {
          if (!busy) setPendingPauseAll(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingPause)}
        title={pendingPause?.status === 'INACTIVE' ? 'Resume everywhere?' : 'Pause everywhere?'}
        description={
          pendingPause?.status === 'INACTIVE'
            ? `“${pendingPause.name}” will show in all towns, including towns launched later.`
            : `“${pendingPause?.name}” will be hidden from buyers in all towns, including towns launched later. Listings stay in the catalog.`
        }
        confirmLabel={pendingPause?.status === 'INACTIVE' ? 'Resume' : 'Pause'}
        cancelLabel="Cancel"
        danger={pendingPause?.status !== 'INACTIVE'}
        busy={busy}
        onConfirm={() => void onConfirmPause()}
        onClose={() => {
          if (!busy) setPendingPause(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={deleteAlert ? 'Cannot delete' : 'Delete category?'}
        description={
          deleteAlert
            ? deleteAlert
            : pendingDelete
              ? `“${pendingDelete.name}” will be removed. Items already in this category must be moved first.`
              : ''
        }
        confirmLabel={deleteAlert ? 'OK' : 'Delete'}
        cancelLabel="Cancel"
        danger={!deleteAlert}
        alertOnly={Boolean(deleteAlert)}
        busy={busy}
        onConfirm={() => void onConfirmDelete()}
        onClose={() => {
          if (!busy) {
            setPendingDelete(null);
            setDeleteAlert(null);
          }
        }}
      />
      <ConfirmDialog
        open={Boolean(pendingItemDelete) && itemVendorUsages == null}
        title={itemDeleteAlert ? 'Cannot delete' : 'Delete item?'}
        description={
          itemDeleteAlert
            ? itemDeleteAlert
            : pendingItemDelete
              ? `${itemDeleteLabel(pendingItemDelete)} will be removed from the master catalog.`
              : ''
        }
        confirmLabel={itemDeleteAlert ? 'OK' : 'Delete'}
        cancelLabel="Cancel"
        danger={!itemDeleteAlert}
        alertOnly={Boolean(itemDeleteAlert)}
        busy={busy}
        extraLabel={
          itemDeleteAlert ? (itemVendorUsagesBusy ? 'Loading…' : 'View vendors') : undefined
        }
        extraVariant="ghost"
        extraDisabled={itemVendorUsagesBusy}
        onExtra={itemDeleteAlert ? () => void onViewItemVendors() : undefined}
        onConfirm={() => {
          if (itemDeleteAlert) {
            setPendingItemDelete(null);
            setItemDeleteAlert(null);
            setItemVendorUsages(null);
            setItemVendorUsagesError(null);
            return;
          }
          void onConfirmDeleteItem();
        }}
        onClose={() => {
          if (!busy && !itemVendorUsagesBusy) {
            setPendingItemDelete(null);
            setItemDeleteAlert(null);
            setItemVendorUsages(null);
            setItemVendorUsagesError(null);
          }
        }}
      />
      <ConfirmDialog
        open={itemVendorUsages != null}
        title="Vendors using this item"
        description={
          <div style={styles.vendorUsageBox}>
            {pendingItemDelete ? (
              <p style={styles.vendorUsageEmpty}>{itemDeleteLabel(pendingItemDelete)}</p>
            ) : null}
            {itemVendorUsagesError ? <p style={styles.vendorUsageError}>{itemVendorUsagesError}</p> : null}
            {!itemVendorUsagesError && itemVendorUsages && itemVendorUsages.length === 0 ? (
              <p style={styles.vendorUsageEmpty}>No vendor listings found for this item.</p>
            ) : null}
            {itemVendorUsages && itemVendorUsages.length > 0 ? (
              <ul style={styles.vendorUsageList}>
                {itemVendorUsages.map((usage) => (
                  <li key={usage.listingId} style={styles.vendorUsageRow}>
                    <span style={styles.vendorUsageName}>{usage.shopName}</span>
                    <span style={styles.vendorUsageMeta}>{usage.active ? 'Active' : 'Inactive'}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        }
        confirmLabel="OK"
        alertOnly
        onConfirm={() => {
          setItemVendorUsages(null);
          setItemVendorUsagesError(null);
        }}
        onClose={() => {
          setItemVendorUsages(null);
          setItemVendorUsagesError(null);
        }}
      />
      <Toast
        open={Boolean(itemCreateToast)}
        message={itemCreateToast ?? ''}
        onClose={() => setItemCreateToast(null)}
      />
    </PortalShell>
  );
}

function SortTh<T extends string>({
  label,
  column,
  active,
  dir,
  onSort,
  align = 'left',
}: {
  label: string;
  column: T;
  active: T;
  dir: SortDir;
  onSort: (column: T) => void;
  align?: 'left' | 'right';
}) {
  const isActive = active === column;
  return (
    <th style={{ ...styles.th, textAlign: align }}>
      <button
        type="button"
        style={{
          ...styles.sortThBtn,
          justifyContent: align === 'right' ? 'flex-end' : 'flex-start',
          color: isActive ? 'var(--text)' : 'var(--text-muted)',
        }}
        onClick={() => onSort(column)}
      >
        {label}
        <span aria-hidden>{isActive ? (dir === 'asc' ? ' ↑' : ' ↓') : ' ↕'}</span>
      </button>
    </th>
  );
}

function Thumb({ urls }: { urls?: string[] }) {
  const url = urls?.[0];
  if (!url) {
    return <span style={styles.thumbEmpty}>📦</span>;
  }
  return <img src={url} alt="" style={styles.thumb} />;
}

function pagerPages(page: number, totalPages: number): Array<number | 'gap'> {
  const current = page + 1;
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const wanted = new Set<number>([1, totalPages, current - 1, current, current + 1]);
  if (current <= 3) {
    wanted.add(2);
    wanted.add(3);
    wanted.add(4);
  }
  if (current >= totalPages - 2) {
    wanted.add(totalPages - 1);
    wanted.add(totalPages - 2);
    wanted.add(totalPages - 3);
  }
  const sorted = [...wanted].filter((n) => n >= 1 && n <= totalPages).sort((a, b) => a - b);
  const out: Array<number | 'gap'> = [];
  let prev = 0;
  for (const n of sorted) {
    if (prev && n - prev > 1) out.push('gap');
    out.push(n);
    prev = n;
  }
  return out;
}

function Pager({
  page,
  totalPages,
  total,
  loading,
  noun = 'items',
  onPrev,
  onNext,
  onPage,
}: {
  page: number;
  totalPages: number;
  total: number;
  loading?: boolean;
  noun?: string;
  onPrev: () => void;
  onNext: () => void;
  onPage: (page: number) => void;
}) {
  if (totalPages <= 1 && page === 0) return null;
  const canNext = page + 1 < totalPages;
  const pages = pagerPages(page, totalPages);
  return (
    <div style={styles.pager}>
      <div style={styles.pagerPages}>
        <button
          type="button"
          style={page <= 0 || loading ? styles.pagerBtnDisabled : styles.pagerBtn}
          disabled={page <= 0 || loading}
          onClick={onPrev}
        >
          ‹ Prev
        </button>
        {pages.map((entry, idx) =>
          entry === 'gap' ? (
            <span key={`gap-${idx}`} style={styles.pagerGap}>
              …
            </span>
          ) : (
            <button
              key={entry}
              type="button"
              aria-label={`Page ${entry}`}
              aria-current={entry === page + 1 ? 'page' : undefined}
              style={entry === page + 1 ? styles.pagerBtnActive : styles.pagerBtn}
              disabled={loading}
              onClick={() => onPage(entry - 1)}
            >
              {entry}
            </button>
          ),
        )}
        <button
          type="button"
          style={!canNext || loading ? styles.pagerBtnDisabled : styles.pagerBtn}
          disabled={!canNext || loading}
          onClick={onNext}
        >
          Next ›
        </button>
      </div>
      <span style={styles.pagerMeta}>
        {total} {noun}
      </span>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  vendorUsageBox: {
    display: 'grid',
    gap: '0.4rem',
    margin: 0,
  },
  vendorUsageList: {
    listStyle: 'none',
    margin: 0,
    padding: 0,
    display: 'grid',
    gap: '0.3rem',
    maxHeight: '14rem',
    overflow: 'auto',
  },
  vendorUsageRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.5rem',
    padding: '0.35rem 0.45rem',
    border: '1px solid var(--border)',
    borderRadius: 8,
    background: 'var(--bg)',
  },
  vendorUsageName: {
    color: 'var(--text)',
    fontWeight: 600,
    fontSize: '0.88rem',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  vendorUsageMeta: {
    color: 'var(--text-muted)',
    fontSize: '0.78rem',
    flexShrink: 0,
  },
  vendorUsageEmpty: {
    margin: 0,
    color: 'var(--text-muted)',
  },
  vendorUsageError: {
    margin: 0,
    color: 'var(--danger, #dc2626)',
  },
  historyPane: {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    minHeight: 'calc(100vh - 11rem)',
  },
  itemsPage: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.7rem',
    flex: 1,
    minHeight: 'calc(100vh - 11rem)',
  },
  sectionCard: {
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 14,
    padding: '0.65rem 0.85rem',
    display: 'grid',
    gap: '0.4rem',
    boxShadow: 'var(--shadow-soft)',
    flexShrink: 0,
  },
  listSection: {
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 14,
    padding: '0.55rem 0.75rem 0.65rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.45rem',
    flex: 1,
    minHeight: 0,
    boxShadow: 'var(--shadow-soft)',
  },
  addStripHead: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: '0.35rem 0.65rem',
  },
  addTitle: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: '0.92rem',
    fontWeight: 800,
  },
  addHintInline: {
    fontSize: '0.72rem',
    fontWeight: 600,
    color: 'var(--text-muted)',
  },
  addForm: {
    display: 'grid',
    gap: '0.35rem',
    width: '100%',
  },
  addRowPrimary: {
    display: 'grid',
    width: '100%',
    gridTemplateColumns: 'repeat(auto-fit, minmax(9.5rem, 1fr))',
    gap: '0.4rem',
    alignItems: 'end',
  },
  addRowSecondary: {
    display: 'grid',
    width: '100%',
    gridTemplateColumns: 'repeat(auto-fit, minmax(7.5rem, 1fr))',
    gap: '0.4rem',
    alignItems: 'end',
  },
  catFormInline: {
    display: 'grid',
    width: '100%',
    gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 1.1fr) minmax(0, 1.6fr) minmax(120px, auto)',
    gap: '0.4rem',
    alignItems: 'end',
  },
  addCreateWrap: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    minHeight: 42,
  },
  tabs: {
    display: 'inline-flex',
    gap: '0.25rem',
    padding: '0.2rem',
    background: 'var(--bg-muted)',
    borderRadius: 999,
    width: 'fit-content',
  },
  tab: {
    border: 'none',
    background: 'transparent',
    color: 'var(--text-muted)',
    fontWeight: 700,
    fontSize: '0.85rem',
    padding: '0.45rem 0.95rem',
    borderRadius: 999,
    cursor: 'pointer',
  },
  tabActive: {
    border: 'none',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    fontWeight: 800,
    fontSize: '0.85rem',
    padding: '0.45rem 0.95rem',
    borderRadius: 999,
    cursor: 'pointer',
    boxShadow: 'var(--shadow-soft)',
  },
  panel: {
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 14,
    padding: '1rem 1.05rem',
    display: 'grid',
    gap: '0.75rem',
  },
  h2: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: '1.05rem',
    fontWeight: 800,
  },
  h3: {
    margin: 0,
    fontSize: '0.95rem',
    fontWeight: 800,
  },
  meta: { margin: '0.15rem 0 0', color: 'var(--text-muted)', fontSize: '0.82rem' },
  itemCell: { display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 },
  itemText: { display: 'grid', gap: '0.05rem', minWidth: 0 },
  aliasLine: {
    display: 'block',
    maxWidth: 280,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    color: 'var(--text-muted)',
    fontSize: '0.72rem',
    lineHeight: 1.2,
  },
  productId: {
    padding: '0.7rem 0.75rem',
    borderBottom: '1px solid var(--border)',
    color: 'var(--text)',
    fontSize: '0.75rem',
    lineHeight: 1.25,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
    whiteSpace: 'nowrap',
    userSelect: 'text',
    verticalAlign: 'middle',
  },
  thumbBtn: {
    border: 'none',
    background: 'transparent',
    padding: 0,
    cursor: 'pointer',
    borderRadius: 8,
    lineHeight: 0,
    flexShrink: 0,
  },
  thumb: {
    width: 36,
    height: 36,
    borderRadius: 8,
    objectFit: 'cover',
    border: '1px solid var(--border)',
    flexShrink: 0,
    background: 'var(--bg-muted)',
    display: 'block',
  },
  thumbEmpty: {
    width: 36,
    height: 36,
    borderRadius: 8,
    display: 'grid',
    placeItems: 'center',
    background: 'var(--bg-muted)',
    border: '1px solid var(--border)',
    flexShrink: 0,
    fontSize: '0.95rem',
  },
  thumbLarge: {
    width: 88,
    height: 88,
    borderRadius: 12,
    objectFit: 'cover',
    border: '1px solid var(--border)',
    background: 'var(--bg-muted)',
  },
  modalBackdrop: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(15, 23, 20, 0.45)',
    display: 'grid',
    placeItems: 'center',
    padding: '1rem',
    zIndex: 1000,
  },
  editDialog: {
    width: 'min(440px, 100%)',
    background: 'var(--bg-elevated)',
    borderRadius: 16,
    border: '1px solid var(--border)',
    boxShadow: 'var(--shadow-elevated)',
    padding: '1rem 1.1rem',
    display: 'grid',
    gap: '0.65rem',
  },
  editTitle: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontWeight: 800,
    fontSize: '1.12rem',
  },
  editRow: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '0.5rem',
  },
  editActions: { display: 'flex', justifyContent: 'flex-end', gap: '0.45rem' },
  modal: {
    width: 'min(440px, 100%)',
    background: 'var(--bg-elevated)',
    borderRadius: 16,
    border: '1px solid var(--border)',
    boxShadow: 'var(--shadow-elevated)',
    padding: '1.1rem 1.15rem 1.15rem',
    display: 'grid',
    gap: '0.9rem',
  },
  imageModal: {
    width: 'min(36rem, 100%)',
    background: 'var(--bg-elevated)',
    borderRadius: 16,
    border: '1px solid var(--border)',
    boxShadow: 'var(--shadow-elevated)',
    padding: '0.85rem 0.9rem',
    display: 'grid',
    gap: '0.55rem',
  },
  modalHead: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '0.75rem',
  },
  modalClose: {
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    width: 32,
    height: 32,
    borderRadius: 999,
    cursor: 'pointer',
    fontWeight: 700,
    color: 'var(--text-muted)',
    flexShrink: 0,
    marginLeft: 'auto',
  },
  addItemDialog: {
    width: 'min(56rem, 100%)',
    maxHeight: 'min(42rem, calc(100dvh - 1.5rem))',
    overflow: 'auto',
    background: 'var(--bg-elevated)',
    borderRadius: 16,
    border: '1px solid var(--border)',
    boxShadow: 'var(--shadow-elevated)',
    padding: '0.85rem 0.95rem 0.95rem',
    display: 'grid',
    gap: '0.55rem',
  },
  countLink: {
    border: 'none',
    background: 'transparent',
    color: 'var(--accent)',
    fontWeight: 800,
    fontSize: '0.86rem',
    cursor: 'pointer',
    minHeight: 44,
    padding: '0.2rem 0.15rem',
    fontVariantNumeric: 'tabular-nums',
  },
  thumbsRow: { display: 'flex', flexWrap: 'wrap', gap: '0.55rem', alignItems: 'center' },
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
    background: 'var(--bg-muted)',
  },
  slotEmpty: {
    display: 'grid',
    placeItems: 'center',
    height: '100%',
    color: 'var(--text-muted)',
    fontSize: '0.8rem',
    fontWeight: 600,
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
  thumbLargeFill: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    display: 'block',
  },
  uploadTile: {
    width: 88,
    height: 88,
    borderRadius: 12,
    border: '1px dashed var(--border)',
    display: 'grid',
    placeItems: 'center',
    cursor: 'pointer',
    fontWeight: 800,
    color: 'var(--accent)',
    background: 'var(--bg)',
    fontSize: '0.82rem',
  },
  imageActions: { display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', flexWrap: 'wrap' },
  formRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
    gap: '0.65rem',
    alignItems: 'end',
  },
  catForm: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
    gap: '0.65rem',
    alignItems: 'end',
  },
  formAction: { display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' },
  fieldError: { margin: 0, fontSize: '0.76rem', color: 'var(--danger)', fontWeight: 700, gridColumn: '1 / -1' },
  fieldHint: { margin: 0, fontSize: '0.72rem', color: 'var(--text-muted)', gridColumn: '1 / -1' },
  taxHint: { margin: '0 0 0.45rem', fontSize: '0.78rem', color: 'var(--text-muted)', lineHeight: 1.35 },
  fieldMini: {
    display: 'grid',
    gap: '0.3rem',
    fontSize: '0.82rem',
    color: 'var(--text-muted)',
    fontWeight: 600,
    minWidth: 0,
    width: '100%',
  },
  miniSelect: {
    padding: '0.7rem 0.85rem',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--text)',
  },
  miniSelectCompact: {
    width: '100%',
    padding: '0.45rem 0.55rem',
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--text)',
    fontSize: '0.85rem',
    minHeight: 42,
    boxSizing: 'border-box',
  },
  checkMini: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.35rem',
    fontSize: '0.78rem',
    fontWeight: 600,
    minHeight: 42,
  },
  dupHint: { fontSize: '0.8rem', fontWeight: 700, color: 'var(--danger)' },
  label: {
    display: 'grid',
    gap: '0.3rem',
    fontSize: '0.82rem',
    color: 'var(--text-muted)',
    fontWeight: 600,
  },
  labelCompact: {
    display: 'grid',
    gap: '0.2rem',
    fontSize: '0.75rem',
    color: 'var(--text-muted)',
    fontWeight: 600,
  },
  select: {
    padding: '0.7rem 0.85rem',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--text)',
  },
  selectCompact: {
    padding: '0.45rem 0.6rem',
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--text)',
    minWidth: 120,
  },
  toolbar: {
    display: 'grid',
    gap: '0.45rem',
  },
  toolbarTop: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.5rem',
    flexWrap: 'wrap',
  },
  toolbarLead: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.15rem',
    flexWrap: 'wrap',
  },
  countInline: {
    marginLeft: '0.45rem',
    fontFamily: 'var(--font-body)',
    fontSize: '0.82rem',
    fontWeight: 700,
    color: 'var(--text-muted)',
  },
  sortInline: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.35rem',
    fontSize: '0.75rem',
    fontWeight: 700,
    color: 'var(--text-muted)',
    minHeight: 44,
  },
  bulkActions: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.35rem',
    flexWrap: 'wrap',
  },
  sortSelect: {
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--text)',
    borderRadius: 8,
    padding: '0.3rem 0.45rem',
    fontSize: '0.8rem',
    fontWeight: 700,
    minHeight: 32,
  },
  filterBar: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.4rem',
    alignItems: 'stretch',
  },
  gstFilter: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.35rem',
    minHeight: 36,
    padding: '0 0.45rem',
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    flex: '0 1 auto',
  },
  gstFilterLabel: {
    fontSize: '0.72rem',
    fontWeight: 800,
    color: 'var(--text-muted)',
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
  },
  gstFilterSelect: {
    border: 'none',
    background: 'transparent',
    color: 'var(--text)',
    fontSize: '0.82rem',
    fontWeight: 650,
    padding: '0.2rem 0',
    minWidth: '4.5rem',
    cursor: 'pointer',
  },
  searchLead: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.35rem',
    minHeight: 36,
    padding: '0 0.55rem',
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    flex: '2 1 200px',
    minWidth: 180,
  },
  searchGlyph: {
    color: 'var(--text-muted)',
    fontWeight: 700,
    flexShrink: 0,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    border: 'none',
    outline: 'none',
    background: 'transparent',
    color: 'var(--text)',
    padding: '0.45rem 0',
    fontSize: '0.88rem',
  },
  searchRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.45rem',
    alignItems: 'end',
    flex: '1 1 360px',
  },
  search: {
    minWidth: 140,
    width: '100%',
    boxSizing: 'border-box',
    padding: '0.45rem 0.6rem',
    borderRadius: 8,
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--text)',
  },
  tableWrap: {
    overflowX: 'auto',
    border: '1px solid var(--border)',
    borderRadius: 10,
  },
  tableWrapFill: {
    flex: 1,
    minHeight: 0,
    overflow: 'auto',
    border: '1px solid var(--border)',
    borderRadius: 10,
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    minWidth: 480,
  },
  th: {
    textAlign: 'left',
    fontSize: '0.72rem',
    fontWeight: 800,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
    padding: '0.45rem 0.75rem',
    background: 'var(--bg-muted)',
    borderBottom: '1px solid var(--border)',
    position: 'sticky',
    top: 0,
  },
  sortThBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.15rem',
    width: '100%',
    border: 'none',
    background: 'transparent',
    padding: 0,
    margin: 0,
    minHeight: 44,
    cursor: 'pointer',
    font: 'inherit',
    fontWeight: 800,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    color: 'inherit',
  },
  thRight: {
    textAlign: 'right',
    fontSize: '0.72rem',
    fontWeight: 800,
    padding: '0.65rem 0.75rem',
    background: 'var(--bg-muted)',
    borderBottom: '1px solid var(--border)',
    width: 120,
  },
  td: {
    padding: '0.7rem 0.75rem',
    borderBottom: '1px solid var(--border)',
    fontSize: '0.9rem',
    verticalAlign: 'middle',
  },
  tdMuted: {
    padding: '0.7rem 0.75rem',
    borderBottom: '1px solid var(--border)',
    fontSize: '0.88rem',
    color: 'var(--text-muted)',
    verticalAlign: 'middle',
  },
  tdRight: {
    padding: '0.35rem 0.55rem',
    borderBottom: '1px solid var(--border)',
    textAlign: 'right',
    verticalAlign: 'middle',
    width: 220,
  },
  rowActions: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.1rem',
    justifyContent: 'flex-end',
  },
  editLink: {
    border: 'none',
    background: 'transparent',
    color: 'var(--accent)',
    fontWeight: 800,
    fontSize: '0.8rem',
    cursor: 'pointer',
    minHeight: 44,
    padding: '0.35rem 0.45rem',
  },
  pauseLink: {
    border: 'none',
    background: 'transparent',
    color: 'var(--text)',
    fontWeight: 800,
    fontSize: '0.8rem',
    cursor: 'pointer',
    minHeight: 44,
    padding: '0.35rem 0.45rem',
  },
  deleteLink: {
    border: 'none',
    background: 'transparent',
    color: 'var(--danger)',
    fontWeight: 800,
    fontSize: '0.8rem',
    cursor: 'pointer',
    minHeight: 44,
    padding: '0.35rem 0.45rem',
  },
  empty: {
    padding: '1.25rem 0.75rem',
    textAlign: 'center',
    color: 'var(--text-muted)',
  },
  pager: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.55rem',
    flexWrap: 'wrap',
  },
  pagerPages: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.3rem',
    flexWrap: 'wrap',
  },
  pagerMeta: { fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 600 },
  pagerGap: { color: 'var(--text-muted)', fontWeight: 700, padding: '0 0.15rem' },
  pagerBtn: {
    border: '1px solid var(--border)',
    background: 'var(--bg)',
    color: 'var(--text)',
    borderRadius: 8,
    padding: '0.35rem 0.6rem',
    minWidth: 36,
    fontWeight: 700,
    cursor: 'pointer',
  },
  pagerBtnActive: {
    border: '1px solid var(--text)',
    background: 'var(--text)',
    color: 'var(--bg)',
    borderRadius: 8,
    padding: '0.35rem 0.6rem',
    minWidth: 36,
    fontWeight: 700,
    cursor: 'default',
  },
  pagerBtnDisabled: {
    border: '1px solid var(--border)',
    background: 'var(--bg-muted)',
    color: 'var(--text-muted)',
    borderRadius: 8,
    padding: '0.4rem 0.75rem',
    fontWeight: 700,
    cursor: 'not-allowed',
    opacity: 0.6,
  },
};
