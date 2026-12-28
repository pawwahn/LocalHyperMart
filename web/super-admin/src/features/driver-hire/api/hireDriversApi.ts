import { apiRequest } from '@/shared/api/http';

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
};

export type DriverHireAcceptRechargePlan = {
  id: string;
  label?: string;
  amountInr: number;
  acceptCredits: number;
  sortOrder: number;
  active: boolean;
};

export type PlatformDriverHireSettings = {
  monthlySubscriptionAmount: number;
  yearlySubscriptionAmount: number;
  perRidePlatformFee: number;
  acceptRechargePlans?: DriverHireAcceptRechargePlan[];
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

export async function listHireDrivers(token: string, townId?: string, approvalStatus?: string) {
  const q = new URLSearchParams();
  if (townId) q.set('townId', townId);
  if (approvalStatus) q.set('approvalStatus', approvalStatus);
  const suffix = q.toString() ? `?${q}` : '';
  return apiRequest<HireDriverProfile[]>(`/api/v1/admin/hire-drivers${suffix}`, { token });
}

export async function moderateHireDriver(token: string, profileId: string, approve: boolean, rejectionReason?: string) {
  return apiRequest<HireDriverProfile>(`/api/v1/admin/hire-drivers/${profileId}/moderate`, {
    method: 'POST',
    token,
    body: { approve, rejectionReason: rejectionReason ?? '' },
  });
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