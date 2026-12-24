import { resolveApiBaseUrl } from '@hlm-native';
import { apiRequest, type PageData } from '@/shared/api/http';

const API_BASE = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

export type ListingDto = {
  listingId: string;
  masterItemId: string;
  productCode?: string | null;
  categoryId?: string;
  parentCategoryId?: string;
  category?: string;
  parentCategory?: string;
  name: string;
  unit: string;
  townId: string;
  vendorId: string;
  shopId: string;
  shopName?: string;
  masterMrp?: number | null;
  vendorMrp?: number | null;
  mrp?: number | null;
  price: number;
  discountPrice?: number | null;
  specialDiscountPrice?: number | null;
  effectivePrice?: number;
  vendorNote?: string | null;
  searchNames?: string | null;
  active: boolean;
  buyerOutOfStock?: boolean;
  imageUrls?: string[] | null;
  listingImageUrls?: string[] | null;
  masterImageUrls?: string[] | null;
  customImages?: boolean;
};

export type MasterItemDto = {
  masterItemId: string;
  productCode?: string | null;
  categoryId?: string;
  parentCategoryId?: string;
  name: string;
  searchNames?: string | null;
  unit: string;
  category?: string;
  parentCategory?: string;
  mrp?: number | null;
  barcode?: string | null;
  imageUrls?: string[] | null;
};

export type CategoryDto = {
  id: string;
  name: string;
  description?: string | null;
  parentId?: string | null;
  parentName?: string | null;
};

export type ListingView = {
  id: string;
  masterItemId: string;
  productCode: string;
  categoryId: string;
  parentCategoryId: string;
  category: string;
  parentCategory: string;
  name: string;
  unit: string;
  mrpLabel: string | null;
  priceLabel: string;
  discountLabel: string | null;
  effectiveLabel: string;
  note: string;
  searchNames: string;
  active: boolean;
  buyerOutOfStock: boolean;
  vendorMrp: string;
  price: string;
  discountPrice: string;
  imageUrls: string[];
  listingImageUrls: string[];
  masterImageUrls: string[];
  customImages: boolean;
};

export type MasterItemView = {
  id: string;
  productCode: string;
  categoryId: string;
  parentCategoryId: string;
  category: string;
  parentCategory: string;
  name: string;
  searchNames: string;
  unit: string;
  mrp: number | null;
  mrpLabel: string | null;
  barcode: string;
  imageUrl: string | null;
};

export type CategoryView = {
  id: string;
  name: string;
  parentId?: string | null;
  parentName?: string | null;
};

export type DraftPricing = {
  vendorMrp: string;
  price: string;
  discountPrice: string;
  vendorNote: string;
  searchNames: string;
};

function money(value: number | null | undefined): string {
  return `₹${Number(value ?? 0).toFixed(2)}`;
}

export function emptyDraft(mrp?: number | null): DraftPricing {
  return {
    vendorMrp: mrp != null ? String(mrp) : '',
    price: mrp != null ? String(mrp) : '',
    discountPrice: '',
    vendorNote: '',
    searchNames: '',
  };
}

export function toListingView(dto: ListingDto): ListingView {
  const vendorMrp =
    dto.vendorMrp != null ? dto.vendorMrp : dto.masterMrp != null ? dto.masterMrp : null;
  const mrp = dto.mrp != null ? dto.mrp : vendorMrp;
  const listingImageUrls = Array.isArray(dto.listingImageUrls) ? dto.listingImageUrls : [];
  const masterImageUrls = Array.isArray(dto.masterImageUrls) ? dto.masterImageUrls : [];
  const imageUrls = Array.isArray(dto.imageUrls) && dto.imageUrls.length > 0
      ? dto.imageUrls
      : listingImageUrls.length > 0
        ? listingImageUrls
        : masterImageUrls;
  return {
    id: dto.listingId,
    masterItemId: dto.masterItemId,
    productCode: dto.productCode?.trim() || '',
    categoryId: dto.categoryId ?? '',
    parentCategoryId: dto.parentCategoryId ?? '',
    category: dto.category ?? '',
    parentCategory: dto.parentCategory ?? '',
    name: dto.name,
    unit: dto.unit,
    mrpLabel: mrp != null ? money(mrp) : null,
    priceLabel: money(dto.price),
    discountLabel: dto.discountPrice != null ? money(dto.discountPrice) : null,
    // Prefer regular sell price for vendor list; effective may be an old discount.
    effectiveLabel: money(dto.price),
    note: dto.vendorNote?.trim() || '',
    searchNames: dto.searchNames?.trim() || '',
    active: dto.active,
    buyerOutOfStock: Boolean(dto.buyerOutOfStock),
    vendorMrp: vendorMrp != null ? String(vendorMrp) : '',
    price: String(dto.price ?? ''),
    discountPrice: dto.discountPrice != null ? String(dto.discountPrice) : '',
    imageUrls,
    listingImageUrls,
    masterImageUrls,
    customImages: Boolean(dto.customImages) || listingImageUrls.length > 0,
  };
}

/** Fill category from master catalog when listing API omits it (older backend). */
export function enrichListingsWithCategory(
  listings: ListingView[],
  masters: MasterItemView[],
): ListingView[] {
  const byMaster = new Map(masters.map((m) => [m.id, m]));
  return listings.map((listing) => {
    const master = byMaster.get(listing.masterItemId);
    if (!master) return listing;
    return {
      ...listing,
      categoryId: listing.categoryId || master.categoryId,
      parentCategoryId: listing.parentCategoryId || master.parentCategoryId,
      category: listing.category || master.category,
      parentCategory: listing.parentCategory || master.parentCategory,
      productCode: listing.productCode || master.productCode,
    };
  });
}

export function toMasterItemView(dto: MasterItemDto): MasterItemView {
  return {
    id: dto.masterItemId,
    productCode: dto.productCode?.trim() || '',
    categoryId: dto.categoryId ?? '',
    parentCategoryId: dto.parentCategoryId ?? '',
    category: dto.category ?? 'Other',
    parentCategory: dto.parentCategory ?? '',
    name: dto.name,
    searchNames: dto.searchNames?.trim() || '',
    unit: dto.unit,
    mrp: dto.mrp ?? null,
    mrpLabel: dto.mrp != null ? money(dto.mrp) : null,
    barcode: dto.barcode?.trim() ?? '',
    imageUrl: dto.imageUrls?.[0] ?? null,
  };
}

export type BulkSyncRow = {
  masterItemId: string;
  listed: boolean;
  buyerVisibility?: string;
  vendorMrp?: number | null;
  price?: number;
  discountPrice?: number | null;
  vendorNote?: string | null;
  searchNames?: string | null;
};

export type BulkSyncResult = {
  created: number;
  updated: number;
  hidden: number;
  failed: number;
  errors: Array<{ masterItemId: string; productName: string; message: string }>;
};

export async function bulkSyncListings(
  token: string,
  vendorId: string,
  items: BulkSyncRow[],
): Promise<BulkSyncResult> {
  return apiRequest<BulkSyncResult>('/api/v1/catalog/vendors/me/listings/bulk-sync', {
    method: 'POST',
    token,
    vendorId,
    body: { items },
  });
}

function parseOptionalPrice(raw: string): number | null {
  if (!raw.trim()) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function parseDraftPricing(draft: DraftPricing, productName = 'This product'): {
  vendorMrp: number | null;
  price: number;
  discountPrice: number | null;
  vendorNote: string | null;
  searchNames: string | null;
} {
  const price = Number(draft.price);
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error(`${productName}: enter a valid selling price`);
  }
  const vendorMrp = parseOptionalPrice(draft.vendorMrp);
  if (draft.vendorMrp.trim() && vendorMrp == null) {
    throw new Error(`${productName}: enter a valid MRP or leave blank`);
  }
  if (vendorMrp != null && vendorMrp < price) {
    throw new Error(
      `${productName}: MRP (₹${vendorMrp}) cannot be less than selling price (₹${price}). Set MRP ≥ ₹${price}.`,
    );
  }
  const discountPrice = parseOptionalPrice(draft.discountPrice);
  if (draft.discountPrice.trim() && discountPrice == null) {
    throw new Error(`${productName}: enter a valid discount price or leave blank`);
  }
  if (discountPrice != null && discountPrice > price) {
    throw new Error(
      `${productName}: discount price (₹${discountPrice}) cannot exceed selling price (₹${price}).`,
    );
  }
  const searchNames = draft.searchNames.trim();
  if (searchNames.length > 500) {
    throw new Error(`${productName}: other names must be 500 characters or less`);
  }
  return {
    vendorMrp,
    price,
    discountPrice,
    vendorNote: draft.vendorNote.trim() || null,
    searchNames: searchNames || null,
  };
}

export async function fetchCategories(token: string): Promise<CategoryView[]> {
  const data = await apiRequest<{ items: CategoryDto[] }>('/api/v1/catalog/categories', { token });
  return (data.items ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    parentId: c.parentId ?? null,
    parentName: c.parentName ?? null,
  }));
}

export type MasterItemPageQuery = {
  page: number;
  size: number;
  sort?: string;
  dir?: 'asc' | 'desc';
  categoryId?: string;
  q?: string;
  hasImages?: boolean;
};

export type MasterItemPage = {
  items: MasterItemView[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
};

export function listingToMasterItemView(listing: ListingView): MasterItemView {
  const parsedMrp = listing.vendorMrp.trim() ? Number(listing.vendorMrp) : Number.NaN;
  const mrp = Number.isFinite(parsedMrp) ? parsedMrp : null;
  return {
    id: listing.masterItemId,
    productCode: listing.productCode,
    categoryId: listing.categoryId,
    parentCategoryId: listing.parentCategoryId,
    category: listing.category,
    parentCategory: listing.parentCategory,
    name: listing.name,
    searchNames: listing.searchNames,
    unit: listing.unit,
    mrp,
    mrpLabel: listing.mrpLabel,
    barcode: '',
    imageUrl: listing.imageUrls[0] ?? listing.masterImageUrls[0] ?? null,
  };
}

export async function fetchMasterItemsPage(
  token: string,
  query: MasterItemPageQuery,
): Promise<MasterItemPage> {
  const params = new URLSearchParams({
    page: String(query.page),
    size: String(query.size),
    sort: query.sort ?? 'name',
    dir: query.dir ?? 'asc',
  });
  if (query.categoryId) params.set('categoryId', query.categoryId);
  if (query.q?.trim()) params.set('q', query.q.trim());
  if (query.hasImages != null) params.set('hasImages', String(query.hasImages));
  const data = await apiRequest<PageData<MasterItemDto>>(
    `/api/v1/catalog/master-items?${params}`,
    { token },
  );
  return {
    items: (data.items ?? []).map(toMasterItemView),
    page: data.page ?? query.page,
    size: data.size ?? query.size,
    totalElements: data.totalElements ?? 0,
    totalPages: Math.max(1, data.totalPages ?? 1),
  };
}

export async function fetchMasterItems(token: string, categoryId?: string): Promise<MasterItemView[]> {
  const pageSize = 200;
  const all: MasterItemView[] = [];
  let page = 0;
  let totalPages = 1;
  while (page < totalPages) {
    const data = await fetchMasterItemsPage(token, {
      page,
      size: pageSize,
      sort: 'name',
      dir: 'asc',
      categoryId,
    });
    all.push(...data.items);
    totalPages = data.totalPages;
    page += 1;
    if (data.items.length === 0) break;
  }
  return all;
}

export async function fetchMyListings(token: string, vendorId: string): Promise<ListingView[]> {
  const pageSize = 200;
  const all: ListingView[] = [];
  let page = 0;
  let totalPages = 1;
  while (page < totalPages) {
    const data = await apiRequest<PageData<ListingDto>>(
      `/api/v1/catalog/vendors/me/listings?page=${page}&size=${pageSize}`,
      { token, vendorId },
    );
    all.push(...(data.items ?? []).map(toListingView));
    totalPages = Math.max(1, data.totalPages ?? 1);
    page += 1;
    if ((data.items ?? []).length === 0) break;
  }
  return all;
}

export async function bulkPublishListings(
  token: string,
  vendorId: string,
  items: Array<{
    masterItemId: string;
    vendorMrp?: number | null;
    price: number;
    discountPrice?: number | null;
    vendorNote?: string | null;
    searchNames?: string | null;
  }>,
): Promise<ListingView[]> {
  const data = await apiRequest<ListingDto[]>('/api/v1/catalog/vendors/me/listings/bulk', {
    method: 'POST',
    token,
    vendorId,
    body: {
      items: items.map((item) => ({
        masterItemId: item.masterItemId,
        vendorMrp: item.vendorMrp ?? null,
        price: item.price,
        discountPrice: item.discountPrice ?? null,
        vendorNote: item.vendorNote ?? null,
        searchNames: item.searchNames ?? null,
        active: true,
      })),
    },
  });
  return (data ?? []).map(toListingView);
}

export async function deleteListing(
  token: string,
  vendorId: string,
  listingId: string,
): Promise<void> {
  await apiRequest<{ deleted: boolean }>(`/api/v1/catalog/vendors/me/listings/${listingId}`, {
    method: 'DELETE',
    token,
    vendorId,
  });
}

export async function updateListingActive(
  token: string,
  vendorId: string,
  listingId: string,
  active: boolean,
): Promise<ListingView> {
  const data = await apiRequest<ListingDto>(`/api/v1/catalog/vendors/me/listings/${listingId}`, {
    method: 'PATCH',
    token,
    vendorId,
    body: { active },
  });
  return toListingView(data);
}

export async function updateListingBuyerOutOfStock(
  token: string,
  vendorId: string,
  listingId: string,
  buyerOutOfStock: boolean,
): Promise<ListingView> {
  const data = await apiRequest<ListingDto>(`/api/v1/catalog/vendors/me/listings/${listingId}`, {
    method: 'PATCH',
    token,
    vendorId,
    body: { buyerOutOfStock },
  });
  return toListingView(data);
}

export async function updateListingPricing(
  token: string,
  vendorId: string,
  listingId: string,
  pricing: {
    vendorMrp: number | null;
    price: number;
    discountPrice: number | null;
    vendorNote: string | null;
    searchNames: string | null;
  },
): Promise<ListingView> {
  const data = await apiRequest<ListingDto>(`/api/v1/catalog/vendors/me/listings/${listingId}`, {
    method: 'PATCH',
    token,
    vendorId,
    body: {
      vendorMrp: pricing.vendorMrp,
      price: pricing.price,
      // Simple edit form has no discount field — clear any stale discount so Sell
      // (effective price) matches the price the vendor just saved.
      discountPrice: pricing.discountPrice,
      vendorNote: pricing.vendorNote,
      searchNames: pricing.searchNames ?? '',
      replacePricing: true,
    },
  });
  return toListingView(data);
}

export type UploadedMedia = {
  mediaId: string;
  url: string;
};

const MEDIA_UUID_IN_URL =
  /\/media\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\/content\/?$/i;

/** Parse media id from stored `/api/v1/media/{id}/content` URLs. */
export function mediaFromPublicUrl(url: string): UploadedMedia | null {
  const trimmed = url.trim();
  if (!trimmed) return null;
  const matched = trimmed.match(MEDIA_UUID_IN_URL);
  if (matched?.[1]) {
    return { mediaId: matched[1], url: trimmed };
  }
  const mediaId = trimmed.split('/').filter(Boolean).at(-2) ?? '';
  if (!mediaId || mediaId === 'content' || mediaId === 'media') return null;
  if (!/^[0-9a-fA-F-]{36}$/i.test(mediaId)) return null;
  return { mediaId, url: trimmed };
}

export async function listListingImages(
  token: string,
  vendorId: string,
  listingId: string,
): Promise<string[]> {
  const data = await apiRequest<{ items: string[] }>(
    `/api/v1/catalog/vendors/me/listings/${listingId}/images`,
    { token, vendorId },
  );
  return data.items ?? [];
}

/** Prefix gateway host for native builds so thumbnails and uploads reach the API. */
export function resolveMediaContentUrl(url: string): string {
  if (!url) return url;
  if (/^https?:\/\//i.test(url)) return url;
  return `${API_BASE}${url.startsWith('/') ? url : `/${url}`}`;
}

export async function uploadListingImage(token: string, file: File): Promise<UploadedMedia> {
  const form = new FormData();
  form.append('file', file);
  form.append('context', 'VENDOR_LISTING');
  const response = await fetch(`${API_BASE}/api/v1/media/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    body: form,
  });
  const payload = (await response.json()) as {
    success?: boolean;
    message?: string;
    data?: Record<string, unknown>;
  };
  const row = payload.data;
  const mediaId = String(row?.mediaId ?? row?.media_id ?? '').trim();
  const url = String(row?.url ?? row?.publicUrl ?? row?.public_url ?? '').trim();
  if (!response.ok || !mediaId || !url) {
    throw new Error(payload.message || 'Image upload failed');
  }
  return { mediaId, url };
}

export async function setListingImages(
  token: string,
  vendorId: string,
  listingId: string,
  images: Array<{ mediaId: string; url: string }>,
): Promise<string[]> {
  const data = await apiRequest<{ items: string[] }>(
    `/api/v1/catalog/vendors/me/listings/${listingId}/images`,
    {
      method: 'PUT',
      token,
      vendorId,
      body: {
        images: images
          .filter((m) => Boolean(m.mediaId && m.url))
          .map((m) => ({ mediaId: m.mediaId, url: m.url })),
      },
    },
  );
  return data.items ?? [];
}
