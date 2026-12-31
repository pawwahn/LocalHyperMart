import { apiRequest } from '@/shared/api/http';
import type { DriverHireAcceptRechargePlan } from '@/features/driver-hire/api/hireDriversApi';

export type TownVm = {
  id: string;
  displayName: string;
  townCode: string;
  state?: string;
  stateCode: string;
  country?: string;
  countryCode?: string;
  status: string;
  acceptingOrders: boolean;
};

type TownListResponse = { items: TownVm[]; total?: number; hasMore?: boolean };

export type TownDetailDto = {
  id: string;
  name: string;
  country: string;
  countryCode: string;
  state: string;
  displayName: string;
  townCode: string;
  stateCode: string;
  coverageRadiusKm: number;
  latitude?: number | null;
  longitude?: number | null;
  status: string;
  acceptingOrders: boolean;
  pincodes: string[];
};

export type CreateTownInput = {
  name: string;
  countryCode: string;
  stateCode: string;
  townCode: string;
  pincodes: string[];
  coverageRadiusKm: number;
  latitude?: number | null;
  longitude?: number | null;
};

export type TownCoverageInput = {
  coverageRadiusKm: number;
  pincodes: string[];
  latitude?: number | null;
  longitude?: number | null;
};

export type GeoStateVm = {
  code: string;
  name: string;
};

export type GeoCountryVm = {
  code: string;
  name: string;
  states: GeoStateVm[];
};

export async function listTowns(token: string): Promise<TownVm[]> {
  const data = await apiRequest<TownListResponse>('/api/v1/towns?includeDisabled=true', { token });
  return data.items ?? [];
}

export async function searchTowns(
  token: string,
  opts: { q?: string; page?: number; size?: number } = {},
): Promise<{ items: TownVm[]; total: number; hasMore: boolean }> {
  const params = new URLSearchParams({ includeDisabled: 'true', size: String(opts.size ?? 80) });
  if (opts.q?.trim()) params.set('q', opts.q.trim());
  if (opts.page != null) params.set('page', String(opts.page));
  const data = await apiRequest<TownListResponse>(`/api/v1/towns?${params}`, { token });
  return {
    items: data.items ?? [],
    total: data.total ?? data.items?.length ?? 0,
    hasMore: Boolean(data.hasMore),
  };
}

export async function listTownsByIds(token: string, ids: string[]): Promise<TownVm[]> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return [];
  const out: TownVm[] = [];
  for (let i = 0; i < unique.length; i += 200) {
    const chunk = unique.slice(i, i + 200);
    const params = new URLSearchParams({ includeDisabled: 'true' });
    chunk.forEach((id) => params.append('ids', id));
    const data = await apiRequest<TownListResponse>(`/api/v1/towns?${params}`, { token });
    out.push(...(data.items ?? []));
  }
  return out;
}

export async function listCountries(token?: string | null): Promise<GeoCountryVm[]> {
  const data = await apiRequest<{ items: GeoCountryVm[] }>('/api/v1/geo/countries', {
    token: token ?? undefined,
  });
  return data.items ?? [];
}

export async function createTown(token: string, input: CreateTownInput): Promise<TownDetailDto> {
  return apiRequest<TownDetailDto>('/api/v1/towns', {
    method: 'POST',
    token,
    body: input,
  });
}

export async function getTown(token: string, townId: string): Promise<TownDetailDto> {
  return apiRequest<TownDetailDto>(`/api/v1/towns/${townId}`, { token });
}

export async function updateTownCoverage(
  token: string,
  townId: string,
  input: TownCoverageInput,
): Promise<TownDetailDto> {
  return apiRequest<TownDetailDto>(`/api/v1/towns/${townId}/coverage`, {
    method: 'PATCH',
    token,
    body: input,
  });
}

export async function updateTownName(
  token: string,
  townId: string,
  name: string,
): Promise<TownDetailDto> {
  return apiRequest<TownDetailDto>(`/api/v1/towns/${townId}/name`, {
    method: 'PATCH',
    token,
    body: { name: name.trim() },
  });
}

export async function updateTownStatus(
  token: string,
  townId: string,
  status: 'ENABLED' | 'DISABLED',
  reason?: string,
): Promise<TownDetailDto> {
  return apiRequest<TownDetailDto>(`/api/v1/towns/${townId}/status`, {
    method: 'PATCH',
    token,
    body: { status, reason },
  });
}

export type DeliverySlabVm = {
  minOrderValue: number;
  maxOrderValue: number | null;
  deliveryFee: number;
};

export type ScratchServiceKey = 'GROCERY' | 'LAUNDRY' | 'BEAUTY';

export type ScratchPrepayModeFilter = 'BOTH' | 'FULL' | 'PARTIAL';

export type ScratchServiceRuleVm = {
  enabled: boolean;
  rewardMin: number;
  rewardMax: number;
  minOrderAmount: number;
  prepayModeFilter?: ScratchPrepayModeFilter;
  issueAfterRating?: boolean;
  /** Glam: offer scratch when buyer pays full at booking. */
  fullPayScratchEnabled?: boolean;
  partialPrepayEnabled?: boolean;
  partialRewardMin?: number;
  partialRewardMax?: number;
  partialMinPrepayAmount?: number;
  /** Buyer promo only; payout still uses rewardMax. 0 = show rewardMax. */
  rewardDisplayMax?: number;
  partialRewardDisplayMax?: number;
};

export function scratchPromoDisplayMax(display: number | undefined, payoutMax: number): number {
  const d = Math.round(Number(display));
  if (Number.isFinite(d) && d >= 1) return d;
  return Math.round(Number(payoutMax) || 0);
}

export const SCRATCH_SERVICE_KEYS: ScratchServiceKey[] = ['GROCERY', 'LAUNDRY', 'BEAUTY'];

export function defaultScratchByService(): Record<ScratchServiceKey, ScratchServiceRuleVm> {
  return {
    GROCERY: { enabled: false, rewardMin: 10, rewardMax: 50, minOrderAmount: 499 },
    LAUNDRY: { enabled: false, rewardMin: 10, rewardMax: 50, minOrderAmount: 499 },
    BEAUTY: {
      enabled: false,
      rewardMin: 10,
      rewardMax: 50,
      minOrderAmount: 499,
      prepayModeFilter: 'BOTH',
      issueAfterRating: true,
      fullPayScratchEnabled: true,
      partialPrepayEnabled: false,
      partialRewardMin: 10,
      partialRewardMax: 50,
      partialMinPrepayAmount: 499,
      rewardDisplayMax: 0,
      partialRewardDisplayMax: 0,
    },
  };
}

export function deriveBeautyPrepayFilter(
  fullPayScratchEnabled: boolean,
  partialPrepayEnabled: boolean,
): ScratchPrepayModeFilter {
  if (fullPayScratchEnabled && partialPrepayEnabled) return 'BOTH';
  if (fullPayScratchEnabled) return 'FULL';
  if (partialPrepayEnabled) return 'PARTIAL';
  return 'FULL';
}

function asBoolFlag(v: unknown, fallback = false): boolean {
  if (v === true || v === 1 || v === '1') return true;
  if (v === false || v === 0 || v === '0') return false;
  if (typeof v === 'string' && v.trim().toLowerCase() === 'true') return true;
  if (typeof v === 'string' && v.trim().toLowerCase() === 'false') return false;
  return fallback;
}

function asPrepayFilter(v: unknown, fallback: ScratchPrepayModeFilter): ScratchPrepayModeFilter {
  const raw = String(v ?? '').trim().toUpperCase();
  if (raw === 'FULL' || raw === 'PARTIAL' || raw === 'BOTH') return raw;
  return fallback;
}

function asScratchRule(row: unknown, fallback: ScratchServiceRuleVm): ScratchServiceRuleVm {
  const r = (row ?? {}) as Record<string, unknown>;
  const prepayModeFilter = asPrepayFilter(r.prepayModeFilter, fallback.prepayModeFilter ?? 'BOTH');
  const partialPrepayEnabled =
    prepayModeFilter === 'PARTIAL' || prepayModeFilter === 'BOTH'
      ? true
      : asBoolFlag(r.partialPrepayEnabled, false);
  const fullPayScratchEnabled =
    asBoolFlag(r.fullPayScratchEnabled, prepayModeFilter !== 'PARTIAL');
  return {
    enabled: asBoolFlag(r.enabled, fallback.enabled),
    rewardMin: Math.max(0, asNum(r.rewardMin, fallback.rewardMin)),
    rewardMax: Math.max(0, asNum(r.rewardMax, fallback.rewardMax)),
    minOrderAmount: Math.max(0, asNum(r.minOrderAmount, fallback.minOrderAmount)),
    prepayModeFilter,
    issueAfterRating: r.issueAfterRating === true || (r.issueAfterRating == null && fallback.issueAfterRating === true),
    fullPayScratchEnabled,
    partialPrepayEnabled,
    partialRewardMin: Math.max(0, asNum(r.partialRewardMin, fallback.partialRewardMin ?? 10)),
    partialRewardMax: Math.max(0, asNum(r.partialRewardMax, fallback.partialRewardMax ?? 50)),
    partialMinPrepayAmount: Math.max(0, asNum(r.partialMinPrepayAmount, fallback.partialMinPrepayAmount ?? 499)),
    rewardDisplayMax: Math.max(0, asNum(r.rewardDisplayMax, fallback.rewardDisplayMax ?? 0)),
    partialRewardDisplayMax: Math.max(0, asNum(r.partialRewardDisplayMax, fallback.partialRewardDisplayMax ?? 0)),
  };
}

export function parseScratchByService(data: Record<string, unknown> | null | undefined): Record<ScratchServiceKey, ScratchServiceRuleVm> {
  const base = defaultScratchByService();
  const raw = data?.scratchByService;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const map = raw as Record<string, unknown>;
    for (const key of SCRATCH_SERVICE_KEYS) {
      base[key] = asScratchRule(map[key], base[key]);
    }
    return base;
  }
  base.GROCERY = {
    enabled: data?.scratchCardEnabled === true,
    rewardMin: Math.max(0, asNum(data?.scratchRewardMin, 10)),
    rewardMax: Math.max(0, asNum(data?.scratchRewardMax, 50)),
    minOrderAmount: Math.max(0, asNum(data?.scratchMinGoodsAmount, 499)),
  };
  return base;
}

export type TownConfigVm = {
  minOrderValue: number;
  deliveryMode: 'DEFAULT' | 'SLAB';
  deliverySlabs: DeliverySlabVm[];
  themeColor: string;
  bestDealsEnabled: boolean;
  dealPrices: number[];
  platformFee: number;
  scratchCardEnabled: boolean;
  scratchRewardMin: number;
  scratchRewardMax: number;
  scratchMinGoodsAmount: number;
  scratchByService: Record<ScratchServiceKey, ScratchServiceRuleVm>;
  buyerMembershipEnabled: boolean;
  codEnabled: boolean;
  upiEnabled: boolean;
  codCharge: number;
  deliveryWindowStart: string;
  deliveryWindowEnd: string;
  laundryEnabled: boolean;
  beautyEnabled: boolean;
  beautyMinPrepayAmount: number;
  beautyParlourPaymentFee: number;
  buyerCancelOrderEnabled: boolean;
  buyerCancelItemsEnabled: boolean;
  diagnosticsEnabled: boolean;
  foodDeliveryEnabled: boolean;
  driverHireEnabled: boolean;
  driverHireBookingFee: number;
  driverHireDriverBookingFee: number;
  driverHireMonthlySubscriptionAmount: number;
  driverHireYearlySubscriptionAmount: number;
  driverHireAcceptRechargePlansUsePlatformDefault?: boolean;
  driverHireAcceptRechargePlans?: DriverHireAcceptRechargePlan[];
  driverHireEffectiveAcceptRechargePlans?: DriverHireAcceptRechargePlan[];
  driverHireSubscriptionModeUsePlatformDefault?: boolean;
  driverHireSubscriptionModeEnabled?: boolean | null;
  driverHireSubscriptionModeEnabledResolved?: boolean;
  driverHireSearchRingKm: number;
  driverHireSearchMaxRadiusKm: number;
  groceryEnabled: boolean;
  diagnosticsPlatformFeeFlat: number;
  diagnosticsCodEnabled: boolean;
  diagnosticsCodSurchargeAmount: number;
  hubHeavyBagItemWarningThreshold: number;
  /** Town override; omitted/null from API = inherit platform. */
  homeServicesEnabled?: boolean | null;
  homeServicesCodEnabled?: boolean | null;
  homeServicesUpiEnabled?: boolean | null;
  homeServicesPlatformFeeFlat?: number | null;
  homeServicesBookingFeeFlat?: number | null;
  homeServicesLabourCommissionPercent?: number | null;
  homeServicesCodSurchargeAmount?: number | null;
  servicesFreeCancelBeforeTravel?: boolean | null;
  homeServicesHubWalkInEnabled?: boolean | null;
  homeServicesFemaleHelperEnabled?: boolean | null;
  hubTechnicianRosterEnabled?: boolean | null;
  instaAssistBuyerCommissionPercent?: number | null;
  instaAssistLabourCommissionPercent?: number | null;
};

export type UpdateTownConfigInput = {
  minOrderValue?: number;
  deliveryMode: 'DEFAULT' | 'SLAB';
  deliverySlabs: DeliverySlabVm[];
  themeColor: string;
  bestDealsEnabled: boolean;
  dealPrices: number[];
  platformFee: number;
  scratchCardEnabled: boolean;
  scratchRewardMin: number;
  scratchRewardMax: number;
  scratchMinGoodsAmount: number;
  scratchByService: Record<ScratchServiceKey, ScratchServiceRuleVm>;
  buyerMembershipEnabled: boolean;
  codEnabled: boolean;
  upiEnabled: boolean;
  codCharge: number;
  deliveryWindowStart: string;
  deliveryWindowEnd: string;
  laundryEnabled: boolean;
  beautyEnabled: boolean;
  beautyMinPrepayAmount?: number;
  beautyParlourPaymentFee?: number;
  buyerCancelOrderEnabled: boolean;
  buyerCancelItemsEnabled: boolean;
  diagnosticsEnabled?: boolean;
  foodDeliveryEnabled?: boolean;
  driverHireEnabled?: boolean;
  driverHireBookingFee?: number;
  driverHireDriverBookingFee?: number;
  driverHireMonthlySubscriptionAmount?: number;
  driverHireYearlySubscriptionAmount?: number;
  groceryEnabled?: boolean;
  diagnosticsPlatformFeeFlat?: number;
  diagnosticsCodEnabled?: boolean;
  diagnosticsCodSurchargeAmount?: number;
  hubHeavyBagItemWarningThreshold?: number;
  homeServicesEnabled?: boolean | null;
  homeServicesCodEnabled?: boolean | null;
  homeServicesUpiEnabled?: boolean | null;
  homeServicesPlatformFeeFlat?: number | null;
  homeServicesBookingFeeFlat?: number | null;
  homeServicesLabourCommissionPercent?: number | null;
  homeServicesCodSurchargeAmount?: number | null;
  servicesFreeCancelBeforeTravel?: boolean | null;
  homeServicesHubWalkInEnabled?: boolean | null;
  homeServicesFemaleHelperEnabled?: boolean | null;
  hubTechnicianRosterEnabled?: boolean | null;
  instaAssistBuyerCommissionPercent?: number | null;
  instaAssistLabourCommissionPercent?: number | null;
};

function parseAcceptRechargePlans(raw: unknown): DriverHireAcceptRechargePlan[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: DriverHireAcceptRechargePlan[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const amountInr = Number(row.amountInr);
    const acceptCredits = Number(row.acceptCredits);
    if (!Number.isFinite(amountInr) || !Number.isFinite(acceptCredits)) continue;
    out.push({
      id: String(row.id ?? crypto.randomUUID()),
      label: row.label != null ? String(row.label) : undefined,
      amountInr,
      acceptCredits,
      sortOrder: Number(row.sortOrder ?? 0) || 0,
      active: row.active !== false,
    });
  }
  return out;
}

function asWindow(v: unknown, fallback: string): string {
  const raw = String(v ?? '').trim().slice(0, 5);
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(raw) ? raw : fallback;
}

function asDealPrices(v: unknown): number[] {
  const fallback = [19, 29, 49, 99];
  if (!Array.isArray(v) || v.length !== 4) return fallback;
  const nums = v.map((item) => {
    const n = typeof item === 'number' ? item : Number(item);
    return Number.isFinite(n) ? Math.max(1, Math.round(n)) : 0;
  });
  return nums.every((n) => n >= 1) ? nums : fallback;
}

function asHex(v: unknown, fallback: string): string {
  const raw = String(v ?? '').trim();
  const hex = raw.startsWith('#') ? raw : raw ? `#${raw}` : '';
  return /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex.toUpperCase() : fallback;
}

function asNum(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

export function parseTownConfigVm(data: Record<string, unknown>): TownConfigVm {
  const mode = String(data?.deliveryMode ?? 'DEFAULT').toUpperCase() === 'SLAB' ? 'SLAB' : 'DEFAULT';
  const rawSlabs = Array.isArray(data?.deliverySlabs) ? data.deliverySlabs : [];
  return {
    minOrderValue: asNum(data?.minOrderValue, 199),
    deliveryMode: mode,
    deliverySlabs: rawSlabs.map((s) => {
      const row = (s ?? {}) as Record<string, unknown>;
      return {
        minOrderValue: asNum(row.minOrderValue, 0),
        maxOrderValue: row.maxOrderValue == null || row.maxOrderValue === '' ? null : asNum(row.maxOrderValue),
        deliveryFee: asNum(row.deliveryFee, 0),
      };
    }),
    themeColor: asHex(data?.themeColor, '#009111'),
    bestDealsEnabled: data?.bestDealsEnabled !== false,
    dealPrices: asDealPrices(data?.dealPrices),
    platformFee: Math.max(0, asNum(data?.platformFee, 0)),
    scratchCardEnabled: data?.scratchCardEnabled === true,
    scratchRewardMin: Math.max(0, asNum(data?.scratchRewardMin, 10)),
    scratchRewardMax: Math.max(0, asNum(data?.scratchRewardMax, 50)),
    scratchMinGoodsAmount: Math.max(0, asNum(data?.scratchMinGoodsAmount, 499)),
    scratchByService: parseScratchByService(data),
    buyerMembershipEnabled: data?.buyerMembershipEnabled !== false,
    codEnabled: data?.codEnabled !== false,
    upiEnabled: data?.upiEnabled !== false,
    codCharge: Math.max(0, asNum(data?.codCharge, 0)),
    deliveryWindowStart: asWindow(data?.deliveryWindowStart, '17:00'),
    deliveryWindowEnd: asWindow(data?.deliveryWindowEnd, '19:00'),
    laundryEnabled: data?.laundryEnabled === true,
    beautyEnabled: data?.beautyEnabled === true,
    beautyMinPrepayAmount: Math.max(0, asNum(data?.beautyMinPrepayAmount, 0)),
    beautyParlourPaymentFee: Math.max(0, asNum(data?.beautyParlourPaymentFee, 0)),
    buyerCancelOrderEnabled: data?.buyerCancelOrderEnabled !== false,
    buyerCancelItemsEnabled: data?.buyerCancelItemsEnabled !== false,
    diagnosticsEnabled: data?.diagnosticsEnabled === true,
    foodDeliveryEnabled: data?.foodDeliveryEnabled === true,
    driverHireEnabled: data?.driverHireEnabled === true,
    driverHireBookingFee: Math.max(0, asNum(data?.driverHireBookingFee, 0)),
    driverHireDriverBookingFee: Math.max(0, asNum(data?.driverHireDriverBookingFee, 0)),
    driverHireMonthlySubscriptionAmount: Math.max(0, asNum(data?.driverHireMonthlySubscriptionAmount, 0)),
    driverHireYearlySubscriptionAmount: Math.max(0, asNum(data?.driverHireYearlySubscriptionAmount, 0)),
    driverHireAcceptRechargePlansUsePlatformDefault:
      data?.driverHireAcceptRechargePlansUsePlatformDefault !== false,
    driverHireAcceptRechargePlans: parseAcceptRechargePlans(data?.driverHireAcceptRechargePlans),
    driverHireEffectiveAcceptRechargePlans: parseAcceptRechargePlans(
      data?.driverHireEffectiveAcceptRechargePlans,
    ),
    driverHireSubscriptionModeUsePlatformDefault:
      data?.driverHireSubscriptionModeUsePlatformDefault !== false,
    driverHireSubscriptionModeEnabled:
      data?.driverHireSubscriptionModeEnabled == null
        ? null
        : data?.driverHireSubscriptionModeEnabled === true,
    driverHireSubscriptionModeEnabledResolved: data?.driverHireSubscriptionModeEnabledResolved === true,
    driverHireSearchRingKm: Math.max(0, asNum(data?.driverHireSearchRingKm, 5)),
    driverHireSearchMaxRadiusKm: Math.max(0, asNum(data?.driverHireSearchMaxRadiusKm, 50)),
    groceryEnabled: data?.groceryEnabled !== false,
    diagnosticsPlatformFeeFlat: Math.max(0, asNum(data?.diagnosticsPlatformFeeFlat, 0)),
    diagnosticsCodEnabled: data?.diagnosticsCodEnabled !== false,
    diagnosticsCodSurchargeAmount: Math.max(0, asNum(data?.diagnosticsCodSurchargeAmount, 0)),
    hubHeavyBagItemWarningThreshold: Math.min(
      99,
      Math.max(1, Math.round(asNum(data?.hubHeavyBagItemWarningThreshold, 8))),
    ),
    homeServicesEnabled: parseNullableBool(data?.homeServicesEnabled),
    homeServicesCodEnabled: parseNullableBool(data?.homeServicesCodEnabled),
    homeServicesUpiEnabled: parseNullableBool(data?.homeServicesUpiEnabled),
    homeServicesPlatformFeeFlat: parseNullableMoney(data?.homeServicesPlatformFeeFlat),
    homeServicesBookingFeeFlat: parseNullableMoney(data?.homeServicesBookingFeeFlat),
    homeServicesLabourCommissionPercent: parseNullablePercent(data?.homeServicesLabourCommissionPercent),
    homeServicesCodSurchargeAmount: parseNullableMoney(data?.homeServicesCodSurchargeAmount),
    servicesFreeCancelBeforeTravel: parseNullableBool(data?.servicesFreeCancelBeforeTravel),
    homeServicesHubWalkInEnabled: parseNullableBool(data?.homeServicesHubWalkInEnabled),
    homeServicesFemaleHelperEnabled: parseNullableBool(data?.homeServicesFemaleHelperEnabled),
    hubTechnicianRosterEnabled: parseNullableBool(data?.hubTechnicianRosterEnabled),
    instaAssistBuyerCommissionPercent: parseNullableMoney(data?.instaAssistBuyerCommissionPercent),
    instaAssistLabourCommissionPercent: parseNullableMoney(data?.instaAssistLabourCommissionPercent),
  };
}

function parseNullableBool(v: unknown): boolean | null | undefined {
  if (v === undefined) return undefined;
  if (v === null) return null;
  return v === true;
}

function parseNullableMoney(v: unknown): number | null | undefined {
  if (v === undefined) return undefined;
  if (v === null) return null;
  return Math.max(0, asNum(v, 0));
}

function parseNullablePercent(v: unknown): number | null | undefined {
  if (v === undefined) return undefined;
  if (v === null) return null;
  return Math.max(0, Math.min(100, asNum(v, 0)));
}

export async function getTownConfig(token: string, townId: string): Promise<TownConfigVm> {
  const data = await apiRequest<Record<string, unknown>>(`/api/v1/towns/${townId}/config`, { token });
  return parseTownConfigVm(data);
}

export async function updateTownConfig(
  token: string,
  townId: string,
  input: UpdateTownConfigInput,
): Promise<TownConfigVm> {
  await apiRequest(`/api/v1/towns/${townId}/config`, {
    method: 'PUT',
    token,
    body: input,
  });
  return getTownConfig(token, townId);
}

/** Merge-update one town flag without dropping other settings. */
export async function setTownBeautyEnabled(
  token: string,
  townId: string,
  beautyEnabled: boolean,
): Promise<TownConfigVm> {
  await apiRequest(`/api/v1/towns/${townId}/config/features`, {
    method: 'PATCH',
    token,
    body: { beautyEnabled },
  });
  return getTownConfig(token, townId);
}

export function townConfigToUpdateInput(cfg: TownConfigVm): UpdateTownConfigInput {
  return {
    minOrderValue: cfg.minOrderValue,
    deliveryMode: cfg.deliveryMode,
    deliverySlabs: cfg.deliverySlabs,
    themeColor: cfg.themeColor,
    bestDealsEnabled: cfg.bestDealsEnabled,
    dealPrices: cfg.dealPrices,
    platformFee: cfg.platformFee,
    scratchCardEnabled: cfg.scratchCardEnabled,
    scratchRewardMin: cfg.scratchRewardMin,
    scratchRewardMax: cfg.scratchRewardMax,
    scratchMinGoodsAmount: cfg.scratchMinGoodsAmount,
    scratchByService: cfg.scratchByService,
    buyerMembershipEnabled: cfg.buyerMembershipEnabled,
    codEnabled: cfg.codEnabled,
    upiEnabled: cfg.upiEnabled,
    codCharge: cfg.codCharge,
    deliveryWindowStart: cfg.deliveryWindowStart,
    deliveryWindowEnd: cfg.deliveryWindowEnd,
    laundryEnabled: cfg.laundryEnabled,
    beautyEnabled: cfg.beautyEnabled,
    beautyMinPrepayAmount: cfg.beautyMinPrepayAmount,
    beautyParlourPaymentFee: cfg.beautyParlourPaymentFee,
    buyerCancelOrderEnabled: cfg.buyerCancelOrderEnabled,
    buyerCancelItemsEnabled: cfg.buyerCancelItemsEnabled,
    diagnosticsEnabled: cfg.diagnosticsEnabled,
    foodDeliveryEnabled: cfg.foodDeliveryEnabled,
    driverHireEnabled: cfg.driverHireEnabled,
    driverHireBookingFee: cfg.driverHireBookingFee,
    driverHireDriverBookingFee: cfg.driverHireDriverBookingFee,
    driverHireMonthlySubscriptionAmount: cfg.driverHireMonthlySubscriptionAmount,
    driverHireYearlySubscriptionAmount: cfg.driverHireYearlySubscriptionAmount,
    groceryEnabled: cfg.groceryEnabled,
    diagnosticsPlatformFeeFlat: cfg.diagnosticsPlatformFeeFlat,
    diagnosticsCodEnabled: cfg.diagnosticsCodEnabled,
    diagnosticsCodSurchargeAmount: cfg.diagnosticsCodSurchargeAmount,
    hubHeavyBagItemWarningThreshold: cfg.hubHeavyBagItemWarningThreshold,
    homeServicesEnabled: cfg.homeServicesEnabled ?? null,
    homeServicesCodEnabled: cfg.homeServicesCodEnabled ?? null,
    homeServicesUpiEnabled: cfg.homeServicesUpiEnabled ?? null,
    homeServicesPlatformFeeFlat: cfg.homeServicesPlatformFeeFlat ?? null,
    homeServicesBookingFeeFlat: cfg.homeServicesBookingFeeFlat ?? null,
    homeServicesLabourCommissionPercent: cfg.homeServicesLabourCommissionPercent ?? null,
    homeServicesCodSurchargeAmount: cfg.homeServicesCodSurchargeAmount ?? null,
    servicesFreeCancelBeforeTravel: cfg.servicesFreeCancelBeforeTravel ?? null,
    homeServicesHubWalkInEnabled: cfg.homeServicesHubWalkInEnabled ?? null,
    homeServicesFemaleHelperEnabled: cfg.homeServicesFemaleHelperEnabled ?? null,
    hubTechnicianRosterEnabled: cfg.hubTechnicianRosterEnabled ?? null,
    instaAssistBuyerCommissionPercent: cfg.instaAssistBuyerCommissionPercent ?? null,
    instaAssistLabourCommissionPercent: cfg.instaAssistLabourCommissionPercent ?? null,
  };
}

export async function saveTownBeautyPaymentRules(
  token: string,
  townId: string,
  rules: { beautyMinPrepayAmount: number; beautyParlourPaymentFee: number },
): Promise<TownConfigVm> {
  const current = await getTownConfig(token, townId);
  return updateTownConfig(token, townId, {
    ...townConfigToUpdateInput(current),
    beautyMinPrepayAmount: Math.max(0, rules.beautyMinPrepayAmount),
    beautyParlourPaymentFee: Math.max(0, rules.beautyParlourPaymentFee),
  });
}

export async function patchTownServiceFlags(
  token: string,
  townId: string,
  flags: {
    groceryEnabled: boolean;
    laundryEnabled: boolean;
    beautyEnabled: boolean;
    diagnosticsEnabled: boolean;
    foodDeliveryEnabled: boolean;
    homeServicesEnabled: boolean;
    driverHireEnabled: boolean;
  },
): Promise<TownConfigVm> {
  await apiRequest(`/api/v1/towns/${townId}/config/features`, {
    method: 'PATCH',
    token,
    body: flags,
  });
  return getTownConfig(token, townId);
}

export async function setTownLaundryEnabled(
  token: string,
  townId: string,
  laundryEnabled: boolean,
): Promise<TownConfigVm> {
  await apiRequest(`/api/v1/towns/${townId}/config/features`, {
    method: 'PATCH',
    token,
    body: { laundryEnabled },
  });
  return getTownConfig(token, townId);
}

export async function setTownDriverHireEnabled(
  token: string,
  townId: string,
  driverHireEnabled: boolean,
): Promise<TownConfigVm> {
  await apiRequest(`/api/v1/towns/${townId}/config/features`, {
    method: 'PATCH',
    token,
    body: { driverHireEnabled },
  });
  return getTownConfig(token, townId);
}

function parseDriverHireAmount(raw: string): number {
  const n = Number(String(raw).trim());
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

export async function saveTownDriverHireBookingFee(
  token: string,
  townId: string,
  fees: { buyer: number; driver: number },
): Promise<TownConfigVm> {
  const data = await apiRequest<Record<string, unknown>>(`/api/v1/towns/${townId}/config/driver-hire`, {
    method: 'PATCH',
    token,
    body: {
      driverHireBookingFee: Math.max(0, fees.buyer),
      driverHireDriverBookingFee: Math.max(0, fees.driver),
    },
  });
  return parseTownConfigVm(data);
}

export async function saveTownDriverHireSearchRadius(
  token: string,
  townId: string,
  radii: { ringKm: number; maxRadiusKm: number },
): Promise<TownConfigVm> {
  const data = await apiRequest<Record<string, unknown>>(`/api/v1/towns/${townId}/config/driver-hire`, {
    method: 'PATCH',
    token,
    body: {
      driverHireSearchRingKm: Math.max(0, radii.ringKm),
      driverHireSearchMaxRadiusKm: Math.max(0, radii.maxRadiusKm),
    },
  });
  return parseTownConfigVm(data);
}

export async function saveTownDriverHireSubscriptionMode(
  token: string,
  townId: string,
  payload: { usePlatformDefault: boolean; enabled: boolean },
): Promise<TownConfigVm> {
  const data = await apiRequest<Record<string, unknown>>(`/api/v1/towns/${townId}/config/driver-hire`, {
    method: 'PATCH',
    token,
    body: {
      driverHireSubscriptionModeUsePlatformDefault: payload.usePlatformDefault,
      driverHireSubscriptionModeEnabled: payload.enabled,
    },
  });
  return parseTownConfigVm(data);
}

export async function saveTownDriverHireAcceptRechargePlans(
  token: string,
  townId: string,
  payload: {
    usePlatformDefault: boolean;
    plans: DriverHireAcceptRechargePlan[];
  },
): Promise<TownConfigVm> {
  const data = await apiRequest<Record<string, unknown>>(`/api/v1/towns/${townId}/config/driver-hire`, {
    method: 'PATCH',
    token,
    body: {
      driverHireAcceptRechargePlansUsePlatformDefault: payload.usePlatformDefault,
      driverHireAcceptRechargePlans: payload.plans,
    },
  });
  return parseTownConfigVm(data);
}

export async function saveTownDriverHireSubscriptionAmounts(
  token: string,
  townId: string,
  amounts: { monthly: number; yearly: number },
): Promise<TownConfigVm> {
  const data = await apiRequest<Record<string, unknown>>(`/api/v1/towns/${townId}/config/driver-hire`, {
    method: 'PATCH',
    token,
    body: {
      driverHireMonthlySubscriptionAmount: Math.max(0, amounts.monthly),
      driverHireYearlySubscriptionAmount: Math.max(0, amounts.yearly),
    },
  });
  return parseTownConfigVm(data);
}

export { parseDriverHireAmount };

export async function setTownDiagnosticsEnabled(
  token: string,
  townId: string,
  diagnosticsEnabled: boolean,
): Promise<TownConfigVm> {
  await apiRequest(`/api/v1/towns/${townId}/config/features`, {
    method: 'PATCH',
    token,
    body: { diagnosticsEnabled },
  });
  return getTownConfig(token, townId);
}

export async function setTownHomeServicesEnabled(
  token: string,
  townId: string,
  homeServicesEnabled: boolean,
): Promise<TownConfigVm> {
  await apiRequest(`/api/v1/towns/${townId}/config/features`, {
    method: 'PATCH',
    token,
    body: { homeServicesEnabled },
  });
  return getTownConfig(token, townId);
}

export async function saveTownHomeServicesBookingFee(
  token: string,
  townId: string,
  bookingFeeFlat: number,
): Promise<TownConfigVm> {
  const current = await getTownConfig(token, townId);
  return updateTownConfig(token, townId, {
    ...townConfigToUpdateInput(current),
    homeServicesBookingFeeFlat: Math.max(0, bookingFeeFlat),
  });
}

export async function saveTownInstaAssistCommissions(
  token: string,
  townId: string,
  percents: { booker: number; helper: number },
): Promise<TownConfigVm> {
  const current = await getTownConfig(token, townId);
  return updateTownConfig(token, townId, {
    ...townConfigToUpdateInput(current),
    instaAssistBuyerCommissionPercent: Math.max(0, Math.min(100, percents.booker)),
    instaAssistLabourCommissionPercent: Math.max(0, Math.min(100, percents.helper)),
  });
}

export async function saveTownCatalogFeesAndCommissions(
  token: string,
  townId: string,
  fees: {
    bookingFeeFlat: number;
    labourCommissionPercent: number;
    instaBookerPercent: number;
    instaHelperPercent: number;
  },
): Promise<TownConfigVm> {
  const current = await getTownConfig(token, townId);
  return updateTownConfig(token, townId, {
    ...townConfigToUpdateInput(current),
    homeServicesBookingFeeFlat: Math.max(0, fees.bookingFeeFlat),
    homeServicesLabourCommissionPercent: Math.max(0, Math.min(100, fees.labourCommissionPercent)),
    instaAssistBuyerCommissionPercent: Math.max(0, Math.min(100, fees.instaBookerPercent)),
    instaAssistLabourCommissionPercent: Math.max(0, Math.min(100, fees.instaHelperPercent)),
  });
}

export async function saveTownHomeServicesFees(
  token: string,
  townId: string,
  fees: {
    homeServicesPlatformFeeFlat: number;
    homeServicesBookingFeeFlat?: number;
    homeServicesCodEnabled: boolean;
    homeServicesCodSurchargeAmount: number;
    homeServicesUpiEnabled?: boolean;
    servicesFreeCancelBeforeTravel?: boolean;
    instaAssistBuyerCommissionPercent?: number;
    instaAssistLabourCommissionPercent?: number;
  },
): Promise<TownConfigVm> {
  const current = await getTownConfig(token, townId);
  return updateTownConfig(token, townId, {
    ...townConfigToUpdateInput(current),
    homeServicesPlatformFeeFlat: Math.max(0, fees.homeServicesPlatformFeeFlat),
    homeServicesBookingFeeFlat:
      fees.homeServicesBookingFeeFlat == null
        ? current.homeServicesBookingFeeFlat ?? null
        : Math.max(0, fees.homeServicesBookingFeeFlat),
    homeServicesCodEnabled: fees.homeServicesCodEnabled,
    homeServicesCodSurchargeAmount: Math.max(0, fees.homeServicesCodSurchargeAmount),
    homeServicesUpiEnabled: fees.homeServicesUpiEnabled ?? current.homeServicesUpiEnabled ?? null,
    servicesFreeCancelBeforeTravel:
      fees.servicesFreeCancelBeforeTravel ?? current.servicesFreeCancelBeforeTravel ?? null,
    instaAssistBuyerCommissionPercent:
      fees.instaAssistBuyerCommissionPercent == null
        ? current.instaAssistBuyerCommissionPercent ?? null
        : Math.max(0, Math.min(100, fees.instaAssistBuyerCommissionPercent)),
    instaAssistLabourCommissionPercent:
      fees.instaAssistLabourCommissionPercent == null
        ? current.instaAssistLabourCommissionPercent ?? null
        : Math.max(0, Math.min(100, fees.instaAssistLabourCommissionPercent)),
  });
}

export async function saveTownDiagnosticsFees(
  token: string,
  townId: string,
  fees: {
    diagnosticsPlatformFeeFlat: number;
    diagnosticsCodEnabled: boolean;
    diagnosticsCodSurchargeAmount: number;
  },
): Promise<TownConfigVm> {
  const current = await getTownConfig(token, townId);
  return updateTownConfig(token, townId, {
    ...townConfigToUpdateInput(current),
    diagnosticsEnabled: current.diagnosticsEnabled,
    diagnosticsPlatformFeeFlat: Math.max(0, fees.diagnosticsPlatformFeeFlat),
    diagnosticsCodEnabled: fees.diagnosticsCodEnabled,
    diagnosticsCodSurchargeAmount: Math.max(0, fees.diagnosticsCodSurchargeAmount),
  });
}
