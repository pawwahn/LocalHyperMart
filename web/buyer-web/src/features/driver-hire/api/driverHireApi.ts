import { apiRequest } from '@/shared/api/http';
import type { GatewayCheckout } from '@/features/shop/lib/razorpayCheckout';
import { normalizeDriverCard } from '@/features/driver-hire/lib/driverHireRateDisplay';

export type DriverCard = {
  userId: string;
  displayName: string;
  displayRating: number;
  ratePerDay: number;
  ratePerHour: number;
  ratePer6Hours: number;
  ratePer12Hours: number;
  rateNightStayPerDay: number;
  rateNightPerHour: number;
  serviceCharge: number;
  experienceYears: number;
  experienceNotes?: string | null;
  online: boolean;
  haltingAvailable: boolean;
  phone?: string | null;
  aadhaarLast4?: string | null;
  drivingLicenseLast4?: string | null;
  homeTownId?: string | null;
  homeTownDisplayName?: string | null;
  distanceKm?: number | null;
};

export type DriverHireDriversResult = {
  drivers: DriverCard[];
  searchRadiusKm: number;
  ringStepKm: number;
  maxSearchRadiusKm: number;
  canExpandSearch: boolean;
  anchorLatitude?: number | null;
  anchorLongitude?: number | null;
};

export type DriverHireOrder = {
  id: string;
  orderNumber: string;
  townId: string;
  status: string;
  statusLabel: string;
  paymentStatus: string;
  platformFeeAmount: number;
  walletAppliedAmount?: number;
  onlineAmountDue?: number;
  assignedDriverUserId?: string | null;
  assignedDriver?: DriverCard | null;
  pickupText: string;
  dropText: string;
  tripType?: string;
  tripTypeLabel?: string;
  routeDisplay?: string;
  tripStartAt: string;
  tripEndAt?: string | null;
  returnAt?: string | null;
  acceptanceRound: number;
  acceptanceRoundLimit: number;
  acceptanceDeadlineAt?: string | null;
  acceptanceExhausted: boolean;
  canInviteMoreDrivers: boolean;
  acceptanceSecondsRemaining: number;
  refundCredited: boolean;
  placedAt: string;
  tripStartedAt?: string | null;
  completedAt?: string | null;
  estimatedFareAmount?: number | null;
  invitedDriverUserIds: string[];
  searchRadiusKm?: number | null;
  driverHireSearchRingKm?: number | null;
  driverHireSearchMaxRadiusKm?: number | null;
  searchLatitude?: number | null;
  searchLongitude?: number | null;
  routeOneWayKm?: number | null;
  scheduleRiskWarning?: boolean;
  scheduleRiskMessage?: string | null;
  suggestedMinHireHours?: number | null;
  myRatingStars?: number | null;
  myRatingComment?: string | null;
  canRateDriver?: boolean;
  payment?: {
    checkout?: {
      gatewayOrderId?: string | null;
      keyId?: string | null;
      amountPaise?: number | null;
      currency?: string | null;
      name?: string | null;
      description?: string | null;
    } | null;
  } | null;
};

function normalizeDriversResult(raw: Record<string, unknown> | DriverHireDriversResult | DriverCard[]): DriverHireDriversResult {
  if (Array.isArray(raw)) {
    return {
      drivers: raw.map((d) => normalizeDriverCard(d as DriverCard)),
      searchRadiusKm: 5,
      ringStepKm: 5,
      maxSearchRadiusKm: 50,
      canExpandSearch: false,
    };
  }
  const bag = raw as Record<string, unknown>;
  const driversRaw = (bag.drivers ?? bag.data) as DriverCard[] | undefined;
  const drivers = (driversRaw ?? []).map((d) => normalizeDriverCard(d));
  const num = (k: string, fallback: number) => {
    const v = Number(bag[k]);
    return Number.isFinite(v) && v > 0 ? v : fallback;
  };
  return {
    drivers,
    searchRadiusKm: num('searchRadiusKm', 5),
    ringStepKm: num('ringStepKm', 5),
    maxSearchRadiusKm: num('maxSearchRadiusKm', 50),
    canExpandSearch: bag.canExpandSearch === true,
    anchorLatitude: bag.anchorLatitude != null ? Number(bag.anchorLatitude) : null,
    anchorLongitude: bag.anchorLongitude != null ? Number(bag.anchorLongitude) : null,
  };
}

export async function fetchAvailableDrivers(
  token: string,
  townId: string,
  tripStartAt: string,
  opts?: {
    haltingRequired?: boolean;
    latitude?: number | null;
    longitude?: number | null;
    searchRadiusKm?: number;
  },
): Promise<DriverHireDriversResult> {
  const q = new URLSearchParams({ townId, tripStartAt });
  if (opts?.haltingRequired) q.set('haltingRequired', 'true');
  if (opts?.latitude != null && opts?.longitude != null) {
    q.set('latitude', String(opts.latitude));
    q.set('longitude', String(opts.longitude));
  }
  if (opts?.searchRadiusKm != null && opts.searchRadiusKm > 0) {
    q.set('searchRadiusKm', String(opts.searchRadiusKm));
  }
  const payload = await apiRequest<Record<string, unknown>>(`/api/v1/orders/driver-hire/drivers?${q}`, { token });
  return normalizeDriversResult(payload ?? {});
}

export async function placeDriverHire(
  token: string,
  body: {
    townId: string;
    pickupText: string;
    dropText: string;
    tripType?: 'ONE_WAY' | 'ROUND_TRIP';
    tripStartAt: string;
    tripEndAt?: string;
    returnAt?: string;
    driverUserIds: string[];
    paymentGateway?: string;
    searchRadiusKm?: number;
    searchLatitude?: number | null;
    searchLongitude?: number | null;
    pickupLatitude: number;
    pickupLongitude: number;
    dropLatitude: number;
    dropLongitude: number;
    scheduleRiskAcknowledged?: boolean;
    useWallet?: boolean;
  },
) {
  return apiRequest<DriverHireOrder>('/api/v1/orders/driver-hire', {
    method: 'POST',
    token,
    body,
  });
}

export async function fetchMyDriverHireOrders(token: string, townId: string) {
  const q = new URLSearchParams({ townId });
  return apiRequest<DriverHireOrder[]>(`/api/v1/orders/driver-hire?${q}`, { token });
}

export async function fetchDriverHireOrder(token: string, orderId: string) {
  return apiRequest<DriverHireOrder>(`/api/v1/orders/driver-hire/${orderId}`, { token });
}

export async function inviteMoreDrivers(
  token: string,
  orderId: string,
  driverUserIds: string[],
  opts?: { searchRadiusKm?: number },
) {
  return apiRequest<DriverHireOrder>(`/api/v1/orders/driver-hire/${orderId}/invite-more`, {
    method: 'POST',
    token,
    body: { driverUserIds, searchRadiusKm: opts?.searchRadiusKm },
  });
}

export async function refundDriverHireBooking(token: string, orderId: string) {
  return apiRequest<DriverHireOrder>(`/api/v1/orders/driver-hire/${orderId}/refund`, {
    method: 'POST',
    token,
  });
}

export async function retryDriverHirePayment(token: string, orderId: string, gateway = 'RAZORPAY') {
  const query = gateway ? `?gateway=${encodeURIComponent(gateway)}` : '';
  return apiRequest<{ checkout?: GatewayCheckout | null; paymentId?: string; status?: string }>(
    `/api/v1/orders/driver-hire/${orderId}/payments/retry${query}`,
    {
      method: 'POST',
      token,
      headers: { 'Idempotency-Key': `dh-retry-${orderId}-${Date.now()}` },
    },
  );
}

export async function syncDriverHirePayment(token: string, orderId: string) {
  return apiRequest<DriverHireOrder>(`/api/v1/orders/driver-hire/${orderId}/payments/sync`, {
    method: 'POST',
    token,
  });
}

export async function rateDriverHireBooking(
  token: string,
  orderId: string,
  body: { stars: number; comment?: string },
) {
  return apiRequest<DriverHireOrder>(`/api/v1/orders/driver-hire/${orderId}/rate`, {
    method: 'POST',
    token,
    body,
  });
}