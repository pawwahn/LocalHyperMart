import { apiRequest } from '@/shared/api/http';
import { parseDriverHireActivityStats, type DriverHireActivityStats } from '../lib/driverHireActivityStats';

export type { DriverHireActivityStats };

export type HireDriverProfile = {
  id: string;
  userId: string;
  townId: string;
  phone?: string;
  displayName: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  aadhaarMasked: string;
  drivingLicenseNumber: string;
  drivingLicenseValidUntil?: string | null;
  aadhaarMediaId?: string | null;
  drivingLicenseMediaId?: string | null;
  subscriptionPlan: string;
  subscriptionStatus: string;
  subscriptionValidUntil?: string | null;
  perRideFeeAcknowledgedAt?: string | null;
  perRideFeeAckPlan?: string | null;
  approvalStatus: string;
  rejectionReason?: string | null;
  /** Last profile change. KYC upload and approve/reject both move this. */
  updatedAt?: string | null;
  onlineStatus: boolean;
  acceptCreditsBalance?: number;
  securityDepositBalance?: number;
  subscriptionModeEnabled?: boolean;
  displayRating?: number | null;
  accountStatus?: string;
};

export type DriverHireAcceptRechargePlan = {
  id: string;
  label?: string;
  amountInr: number;
  acceptCredits: number;
  sortOrder: number;
  active: boolean;
};

/** Parse accept top-up plans from platform or town config API payloads. */
export function parseDriverHireAcceptRechargePlans(raw: unknown): DriverHireAcceptRechargePlan[] {
  if (!Array.isArray(raw)) return [];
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

export type PlatformDriverHireSettings = {
  monthlySubscriptionAmount: number;
  yearlySubscriptionAmount: number;
  perRidePlatformFee: number;
  acceptRechargePlans?: DriverHireAcceptRechargePlan[];
  /** When true, drivers pay monthly/yearly subscription to go online. */
  subscriptionModeEnabled?: boolean;
  /** Trip start/end OTP SMS (push + buyer booking page always on). */
  tripOtpSmsEnabled?: boolean;
  /** Default driver search ring step (km). */
  searchRingKm?: number;
  /** Default max driver search radius (km). */
  searchMaxRadiusKm?: number;
  securityDepositAmount?: number;
  noShowPenaltyAmount?: number;
  noShowGraceMinutes?: number;
  dutyReminderMinutesBefore?: number;
  routeAvgSpeedKmh?: number;
  routeFeasibilityBufferHours?: number;
};

export type HireDriverTownRequest = {
  id: string;
  requestedTownName: string;
  phone: string;
  displayName: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  aadhaarMasked: string;
  drivingLicenseNumber: string;
  drivingLicenseValidUntil?: string | null;
  subscriptionPlan: string;
  status: string;
  createdAt: string;
};

export async function listDriverTownRequests(token: string, status?: string) {
  const q = status ? `?status=${encodeURIComponent(status)}` : '';
  return apiRequest<HireDriverTownRequest[]>(`/api/v1/admin/hire-drivers/town-requests${q}`, { token });
}

export type DriverHireFulfillmentMetrics = {
  from: string;
  to: string;
  summary: {
    completedInRange: number;
    driversWithTripsInRange: number;
  };
  rows: Array<{
    driverUserId: string;
    completedInRange: number;
    lifetimeCompleted: number;
  }>;
};

export async function fetchDriverHireFulfillmentMetrics(
  token: string,
  query: { townId: string; from: string; to: string },
) {
  const q = new URLSearchParams({
    townId: query.townId,
    from: query.from,
    to: query.to,
  });
  return apiRequest<DriverHireFulfillmentMetrics>(
    `/api/v1/orders/admin/driver-hire/fulfillment-metrics?${q}`,
    { token },
  );
}

function numField(v: unknown): number | undefined {
  if (v == null) return undefined;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function normalizeHireDriverProfile(raw: HireDriverProfile): HireDriverProfile {
  const bag = raw as HireDriverProfile & Record<string, unknown>;
  return {
    ...raw,
    acceptCreditsBalance: numField(bag.acceptCreditsBalance ?? bag.accept_credits_balance),
    securityDepositBalance: numField(bag.securityDepositBalance ?? bag.security_deposit_balance),
    subscriptionModeEnabled:
      bag.subscriptionModeEnabled === true || bag.subscription_mode_enabled === true,
    displayRating: numField(bag.displayRating ?? bag.display_rating) ?? null,
    accountStatus:
      bag.accountStatus != null
        ? String(bag.accountStatus)
        : bag.account_status != null
          ? String(bag.account_status)
          : 'ACTIVE',
  };
}

export async function deactivateHireDriver(token: string, profileId: string) {
  const profile = await apiRequest<HireDriverProfile>(`/api/v1/admin/hire-drivers/${profileId}/deactivate`, {
    method: 'POST',
    token,
  });
  return normalizeHireDriverProfile(profile);
}

export async function activateHireDriver(token: string, profileId: string) {
  const profile = await apiRequest<HireDriverProfile>(`/api/v1/admin/hire-drivers/${profileId}/activate`, {
    method: 'POST',
    token,
  });
  return normalizeHireDriverProfile(profile);
}

export async function deleteHireDriver(token: string, profileId: string) {
  await apiRequest<null>(`/api/v1/admin/hire-drivers/${profileId}`, { method: 'DELETE', token });
}

export async function fetchAdminDriverHireActivityStats(
  token: string,
  driverUserId: string,
): Promise<DriverHireActivityStats> {
  const data = await apiRequest<Record<string, unknown>>(
    `/api/v1/orders/admin/driver-hire/drivers/${encodeURIComponent(driverUserId)}/activity-stats`,
    { token },
  );
  return parseDriverHireActivityStats(data);
}

export async function listHireDrivers(token: string, townId?: string, approvalStatus?: string) {
  const q = new URLSearchParams();
  if (townId) q.set('townId', townId);
  if (approvalStatus) q.set('approvalStatus', approvalStatus);
  const suffix = q.toString() ? `?${q}` : '';
  const rows = await apiRequest<HireDriverProfile[]>(`/api/v1/admin/hire-drivers${suffix}`, { token });
  return (rows ?? []).map(normalizeHireDriverProfile);
}

export async function moderateHireDriver(token: string, profileId: string, approve: boolean, rejectionReason?: string) {
  const profile = await apiRequest<HireDriverProfile>(`/api/v1/admin/hire-drivers/${profileId}/moderate`, {
    method: 'POST',
    token,
    body: { approve, rejectionReason: rejectionReason ?? '' },
  });
  return normalizeHireDriverProfile(profile);
}

export async function getPlatformDriverHireSettings(token: string) {
  return apiRequest<PlatformDriverHireSettings | null>('/api/v1/admin/driver-hire/settings', { token });
}

export async function savePlatformDriverHireSettings(
  token: string,
  body: PlatformDriverHireSettings,
): Promise<PlatformDriverHireSettings> {
  return apiRequest<PlatformDriverHireSettings>('/api/v1/admin/driver-hire/settings', {
    method: 'PUT',
    token,
    body,
  });
}