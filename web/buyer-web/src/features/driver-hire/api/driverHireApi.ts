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
};

export type DriverHireOrder = {
  id: string;
  orderNumber: string;
  townId: string;
  status: string;
  statusLabel: string;
  paymentStatus: string;
  platformFeeAmount: number;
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

export async function fetchAvailableDrivers(
  token: string,
  townId: string,
  tripStartAt: string,
  opts?: { haltingRequired?: boolean },
) {
  const q = new URLSearchParams({ townId, tripStartAt });
  if (opts?.haltingRequired) q.set('haltingRequired', 'true');
  const list = await apiRequest<DriverCard[]>(`/api/v1/orders/driver-hire/drivers?${q}`, { token });
  return (list ?? []).map(normalizeDriverCard);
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

export async function inviteMoreDrivers(token: string, orderId: string, driverUserIds: string[]) {
  return apiRequest<DriverHireOrder>(`/api/v1/orders/driver-hire/${orderId}/invite-more`, {
    method: 'POST',
    token,
    body: { driverUserIds },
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