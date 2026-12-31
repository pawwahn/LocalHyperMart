import { apiRequest } from '@/shared/api/http';

export type PlatformSettingsVm = {
  mapsEnabled: boolean;
  /** OSM or GOOGLE. Delivery cards draw only this one. */
  mapProvider: 'OSM' | 'GOOGLE';
  /** Browser key for the Google embed. Empty while OpenStreetMap is enough. */
  googleMapsApiKey: string;
  maintenanceMode: boolean;
  termsUrl: string;
  privacyUrl: string;
  refundUrl: string;
  termsText: string;
  privacyText: string;
  refundText: string;
  legalVersion: number;
  legalUpdatedAt: string;
  grievanceOfficer: string;
  supportPhone: string;
  /** Platform-wide buyer delivery fee in ₹ (not town-specific). */
  deliveryFee: number;
  /** Spoken and displayed for every vendor's new-order alert. */
  vendorOrderAlertMessage: string;
  /** Estimated vendor TDS percent. Changed on Platform settings. */
  vendorTdsRatePercent?: number;
  /** Financial-year vendor gross below this amount has no estimated TDS. */
  vendorTdsExemptUpto?: number;
  /** Legal name printed on vendor service-fee invoices. */
  supplierLegalName: string;
  supplierGstin: string;
  supplierAddress: string;
  supplierState: string;
  supplierGstStateCode: string;
  brandLogoUrl?: string;
  brandLogoMediaId?: string;
  membershipEnabled?: boolean;
  membershipQuarterlyPrice?: number;
  membershipQuarterlyCredits?: number;
  membershipHalfYearPrice?: number;
  membershipHalfYearCredits?: number;
  membershipAnnualPrice?: number;
  membershipAnnualCredits?: number;
  referralsEnabled?: boolean;
  mealPlannerEnabled?: boolean;
  mealPlannerIconUrl?: string;
  mealPlannerIconMediaId?: string;
  hubAdminCanSeeAgentRatings?: boolean;
  /** Platform-wide: buyers can cancel entire orders (town must also allow). */
  buyerCancelOrderEnabled?: boolean;
  /** Platform-wide: buyers can cancel individual items (town must also allow). */
  buyerCancelItemsEnabled?: boolean;
  /** Platform-wide: buyers can add money to wallet from the Wallet tab. */
  buyerWalletTopUpEnabled?: boolean;
  referralReferrerRewardAmount?: number;
  referralRefereeRewardAmount?: number;
  referralShareBaseUrl?: string;
  referralShareMessageTemplate?: string;
};

type SettingsDto = Record<string, unknown>;

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function asBool(v: unknown, fallback = false): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

function asNumber(v: unknown, fallback: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function mapSettings(data: SettingsDto): PlatformSettingsVm {
  return {
    mapsEnabled: asBool(data.mapsEnabled, false),
    mapProvider: String(data.mapProvider ?? '').toUpperCase() === 'GOOGLE' ? 'GOOGLE' : 'OSM',
    googleMapsApiKey: asString(data.googleMapsApiKey),
    maintenanceMode: asBool(data.maintenanceMode, false),
    termsUrl: asString(data.termsUrl),
    privacyUrl: asString(data.privacyUrl),
    refundUrl: asString(data.refundUrl),
    termsText: asString(data.termsText),
    privacyText: asString(data.privacyText),
    refundText: asString(data.refundText),
    legalVersion: asNumber(data.legalVersion, 1),
    legalUpdatedAt: asString(data.legalUpdatedAt),
    grievanceOfficer: asString(data.grievanceOfficer),
    supportPhone: asString(data.supportPhone),
    deliveryFee: asNumber(data.deliveryFee, 40),
    vendorOrderAlertMessage: asString(data.vendorOrderAlertMessage, 'Order received'),
    vendorTdsRatePercent: asNumber(data.vendorTdsRatePercent, 0.1),
    vendorTdsExemptUpto: asNumber(data.vendorTdsExemptUpto, 500000),
    supplierLegalName: asString(data.supplierLegalName, 'KoyaKart') || 'KoyaKart',
    supplierGstin: asString(data.supplierGstin).toUpperCase(),
    supplierAddress: asString(data.supplierAddress),
    supplierState: asString(data.supplierState),
    supplierGstStateCode: asString(data.supplierGstStateCode),
    brandLogoUrl: asString(data.brandLogoUrl),
    brandLogoMediaId: asString(data.brandLogoMediaId),
    membershipEnabled: asBool(data.membershipEnabled, false),
    membershipQuarterlyPrice: asNumber(data.membershipQuarterlyPrice, 0),
    membershipQuarterlyCredits: asNumber(data.membershipQuarterlyCredits, 0),
    membershipHalfYearPrice: asNumber(data.membershipHalfYearPrice, 0),
    membershipHalfYearCredits: asNumber(data.membershipHalfYearCredits, 0),
    membershipAnnualPrice: asNumber(data.membershipAnnualPrice, 0),
    membershipAnnualCredits: asNumber(data.membershipAnnualCredits, 0),
    referralsEnabled: asBool(data.referralsEnabled, false),
    mealPlannerEnabled: asBool(data.mealPlannerEnabled, false),
    mealPlannerIconUrl: asString(data.mealPlannerIconUrl),
    mealPlannerIconMediaId: asString(data.mealPlannerIconMediaId),
    hubAdminCanSeeAgentRatings: asBool(data.hubAdminCanSeeAgentRatings, true),
    buyerCancelOrderEnabled: asBool(data.buyerCancelOrderEnabled, true),
    buyerCancelItemsEnabled: asBool(data.buyerCancelItemsEnabled, true),
    buyerWalletTopUpEnabled: asBool(data.buyerWalletTopUpEnabled, true),
    referralReferrerRewardAmount: asNumber(data.referralReferrerRewardAmount, 0),
    referralRefereeRewardAmount: asNumber(data.referralRefereeRewardAmount, 0),
    referralShareBaseUrl: asString(data.referralShareBaseUrl),
    referralShareMessageTemplate: asString(
      data.referralShareMessageTemplate,
      'Order groceries from local shops on KoyaKart. Use my code {code}: {link}',
    ),
  };
}

export async function getPlatformSettings(token: string): Promise<PlatformSettingsVm> {
  const data = await apiRequest<SettingsDto>('/api/v1/platform/settings', { token });
  return mapSettings(data ?? {});
}

export async function patchPlatformSettings(
  token: string,
  patch: Partial<PlatformSettingsVm>,
): Promise<PlatformSettingsVm> {
  const data = await apiRequest<SettingsDto>('/api/v1/platform/settings', {
    method: 'PATCH',
    token,
    body: patch,
  });
  return mapSettings(data ?? {});
}

export type UploadedBrandLogo = {
  mediaId: string;
  url: string;
};

export async function uploadPlatformBrandLogo(token: string, file: File): Promise<UploadedBrandLogo> {
  const form = new FormData();
  form.append('file', file);
  form.append('context', 'PLATFORM_BRAND');
  let response: Response;
  try {
    response = await fetch('/api/v1/media/upload', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      body: form,
    });
  } catch {
    throw new Error('Cannot reach media service. Is it running?');
  }
  let payload: { success?: boolean; message?: string; data?: UploadedBrandLogo } = {};
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    /* ignore */
  }
  if (!response.ok || !payload.data?.mediaId || !payload.data?.url) {
    throw new Error(payload.message || 'Logo upload failed');
  }
  return payload.data;
}

export async function resetLegalDefaults(token: string): Promise<PlatformSettingsVm> {
  const data = await apiRequest<SettingsDto>('/api/v1/platform/settings', {
    method: 'PATCH',
    token,
    body: { resetLegalDefaults: true },
  });
  return mapSettings(data ?? {});
}
