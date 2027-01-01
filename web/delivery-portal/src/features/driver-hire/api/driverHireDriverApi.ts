import { apiRequest } from '@/shared/api/http';
import { resolveApiBaseUrl } from '@hlm-native';
import { parseDriverHireActivityStats, type DriverHireActivityStats } from '../lib/driverHireActivityStats';
import { normalizeDriverProfile } from '../lib/driverProfileRates';

export type { DriverHireActivityStats };

const API_BASE = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

export type DriverProfile = {
  id: string;
  userId: string;
  townId: string;
  phone?: string;
  displayName: string;
  approvalStatus: string;
  subscriptionStatus: string;
  subscriptionPlan?: string;
  subscriptionValidUntil?: string | null;
  subscriptionMonthlyAmount?: number;
  subscriptionYearlyAmount?: number;
  /** When false, no monthly/yearly paywall — accept top-up packs instead. */
  subscriptionModeEnabled?: boolean;
  acceptCreditsBalance?: number;
  onlineStatus: boolean;
  ratePerDay: number;
  ratePerHour: number;
  ratePer6Hours: number;
  ratePer12Hours: number;
  rateNightStayPerDay: number;
  rateNightPerHour: number;
  serviceCharge: number;
  experienceYears: number;
  experienceNotes?: string | null;
  displayRating?: number;
  haltingAvailable: boolean;
  blockedDates?: string[];
  blockedDateDetails?: Array<{ date: string; source: string; bookingOrderId?: string | null }>;
  aadhaarMediaId?: string | null;
  drivingLicenseMediaId?: string | null;
  securityDepositBalance?: number;
  securityDepositRequired?: number;
  securityDepositRefundStatus?: string | null;
  securityDepositRefundRequestedAt?: string | null;
  securityDepositRefundRequestedAmount?: number | null;
  securityDepositRefundPenaltiesDeducted?: number | null;
  securityDepositRefundPenaltyTripCount?: number | null;
  noShowPenaltyAmount?: number;
  noShowGraceMinutes?: number;
  dutyReminderMinutesBefore?: number;
};

export type DriverHireTrip = {
  id: string;
  orderNumber: string;
  status: string;
  statusLabel: string;
  pickupText: string;
  dropText: string;
  tripType?: string;
  tripTypeLabel?: string;
  routeDisplay?: string;
  tripStartAt: string;
  tripEndAt?: string | null;
  returnAt?: string | null;
  platformFeeAmount: number;
  estimatedFareAmount?: number | null;
  completedAt?: string | null;
  driverPerRidePlatformFee?: number | null;
  driverPerRidePlatformFeeAt?: string | null;
  driverPerRidePlatformFeeBilled?: boolean | null;
  routeOneWayKm?: number | null;
  scheduleRiskWarning?: boolean;
  scheduleRiskMessage?: string | null;
  suggestedMinHireHours?: number | null;
};

export type DriverTripPlatformFeeRow = {
  orderId: string;
  orderNumber: string;
  amount: number;
  recordedAt: string;
  billedToDriver: boolean;
};

export type DriverSubscriptionPaymentRow = {
  purchaseId: string;
  plan: string;
  amount: number;
  status: string;
  createdAt: string;
  paidAt?: string | null;
};

export async function requestDriverRegisterOtp(phone: string): Promise<void> {
  await apiRequest<null>('/api/v1/hire-drivers/register-otp/request', {
    method: 'POST',
    body: { phone },
  });
}

export async function verifyDriverRegisterOtp(
  phone: string,
  otp: string,
): Promise<{ registerChallengeId: string; validForMinutes: number }> {
  return apiRequest('/api/v1/hire-drivers/register-otp/verify', {
    method: 'POST',
    body: { phone, otp },
  });
}

export async function registerDriver(body: Record<string, unknown>) {
  return apiRequest<DriverProfile>('/api/v1/hire-drivers/register', { method: 'POST', body });
}

export type DriverTownRequestResult = {
  id: string;
  requestedTownName: string;
  status: string;
};

export async function submitDriverTownRequest(body: Record<string, unknown>) {
  return apiRequest<DriverTownRequestResult>('/api/v1/hire-drivers/town-requests', { method: 'POST', body });
}

export async function uploadKycPhoto(token: string, file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  form.append('context', 'HIRE_DRIVER_KYC');
  const response = await fetch(`${API_BASE}/api/v1/media/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    body: form,
  });
  let payload: { message?: string; data?: { mediaId?: string } } | null = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text) as { message?: string; data?: { mediaId?: string } };
    } catch {
      throw new Error(text || `Photo upload failed (${response.status})`);
    }
  }
  if (!response.ok) {
    throw new Error(payload?.message || `Photo upload failed (${response.status})`);
  }
  if (!payload?.data?.mediaId) {
    throw new Error(payload?.message || 'Photo upload failed — no media id returned');
  }
  return payload.data.mediaId;
}

export async function updateDriverKyc(
  token: string,
  aadhaarMediaId: string,
  drivingLicenseMediaId: string,
) {
  return apiRequest<DriverProfile>('/api/v1/hire-drivers/me/kyc', {
    method: 'PUT',
    token,
    body: { aadhaarMediaId, drivingLicenseMediaId },
  });
}

export async function fetchDriverMe(token: string) {
  const profile = await apiRequest<DriverProfile>('/api/v1/hire-drivers/me', { token });
  return normalizeDriverProfile(profile);
}

export type DriverSecurityLedgerRow = {
  id: string;
  entryType: string;
  amount: number;
  balanceAfter: number;
  orderId?: string | null;
  note?: string | null;
  createdAt: string;
};

export type DriverSecurityDepositRefund = {
  id: string;
  status: string;
  requestedAmount: number;
  grossCollectedAmount?: number | null;
  penaltiesDeductedAmount?: number | null;
  penaltyTripCount?: number | null;
  currentDepositBalance?: number | null;
  requestedAt?: string | null;
  driverNote?: string | null;
};

export async function requestSecurityDepositRefund(token: string, note?: string) {
  return apiRequest<DriverSecurityDepositRefund>('/api/v1/hire-drivers/me/security-deposit/refund-request', {
    method: 'POST',
    token,
    body: note?.trim() ? { note: note.trim() } : {},
  });
}

export async function fetchSecurityDepositLedger(token: string, limit = 30) {
  const rows = await apiRequest<DriverSecurityLedgerRow[]>(
    `/api/v1/hire-drivers/me/security-deposit/ledger?limit=${limit}`,
    { token },
  );
  return (rows ?? []).map((row) => ({
    ...row,
    amount: num(row.amount),
    balanceAfter: num(row.balanceAfter),
  }));
}

export type DriverHireAcceptRechargePlanVm = {
  id: string;
  label?: string;
  amountInr: number;
  acceptCredits: number;
  sortOrder: number;
  active: boolean;
};

function parseAcceptRechargePlans(raw: unknown): DriverHireAcceptRechargePlanVm[] {
  if (!Array.isArray(raw)) return [];
  const out: DriverHireAcceptRechargePlanVm[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const amountInr = Number(row.amountInr);
    const acceptCredits = Number(row.acceptCredits);
    if (!Number.isFinite(amountInr) || !Number.isFinite(acceptCredits)) continue;
    out.push({
      id: String(row.id ?? ''),
      label: row.label != null ? String(row.label) : undefined,
      amountInr,
      acceptCredits,
      sortOrder: Number(row.sortOrder ?? 0) || 0,
      active: row.active !== false,
    });
  }
  return out.sort((a, b) => a.sortOrder - b.sortOrder);
}

/** Public town settings — hire-driver billing (subscription vs accept packs). */
export async function fetchTownDriverHireRegisterSettings(townId: string) {
  const data = await apiRequest<Record<string, unknown>>(`/api/v1/towns/${townId}/shop-settings`);
  const subscriptionModeEnabled =
    data?.driverHireSubscriptionModeEnabled === true ||
    data?.driver_hire_subscription_mode_enabled === true;
  return {
    subscriptionModeEnabled,
    acceptRechargePlans: parseAcceptRechargePlans(data?.driverHireAcceptRechargePlans).filter((p) => p.active),
    monthly: num(data?.driverHireMonthlySubscriptionAmount),
    yearly: num(data?.driverHireYearlySubscriptionAmount),
    perTripFee: num(data?.driverHireDriverPerTripFee ?? data?.driverHireDriverBookingFee),
    securityDepositRequired: num(data?.driverHireSecurityDepositAmount),
    noShowPenalty: num(data?.driverHireNoShowPenaltyAmount),
    noShowGraceMinutes: num(data?.driverHireNoShowGraceMinutes) || 90,
    dutyReminderMinutesBefore: num(data?.driverHireDutyReminderMinutesBefore) || 60,
  };
}

/** Public town settings — driver subscription amounts (resolved with platform defaults). */
export async function fetchTownDriverHireSubscription(townId: string) {
  const settings = await fetchTownDriverHireRegisterSettings(townId);
  return {
    monthly: settings.monthly,
    yearly: settings.yearly,
    perTripFee: settings.perTripFee,
    securityDepositRequired: settings.securityDepositRequired,
    noShowPenalty: settings.noShowPenalty,
    noShowGraceMinutes: settings.noShowGraceMinutes,
    dutyReminderMinutesBefore: settings.dutyReminderMinutesBefore,
  };
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export async function updateRates(token: string, body: Record<string, unknown>) {
  const profile = await apiRequest<DriverProfile>('/api/v1/hire-drivers/me/rates', {
    method: 'PUT',
    token,
    body: {
      ratePerDay: body.ratePerDay,
      ratePer12Hours: body.ratePer12Hours,
      ratePerHour: body.ratePerHour,
      ratePer6Hours: body.ratePer6Hours,
      rateNightStayPerDay: body.rateNightStayPerDay,
      rateNightPerHour: body.rateNightPerHour,
      serviceCharge: body.serviceCharge,
      experienceYears: body.experienceYears,
      experienceNotes: body.experienceNotes,
      haltingAvailable: body.haltingAvailable,
    },
  });
  return normalizeDriverProfile(profile);
}

export async function blockDriverDate(token: string, date: string) {
  const q = new URLSearchParams({ date });
  return apiRequest<DriverProfile>(`/api/v1/hire-drivers/me/blocked-dates?${q}`, { method: 'POST', token });
}

export async function unblockDriverDate(token: string, date: string) {
  const q = new URLSearchParams({ date });
  return apiRequest<DriverProfile>(`/api/v1/hire-drivers/me/blocked-dates?${q}`, { method: 'DELETE', token });
}

export async function setOnline(token: string, online: boolean) {
  const q = new URLSearchParams({ online: String(online) });
  return apiRequest<DriverProfile>(`/api/v1/hire-drivers/me/online?${q}`, { method: 'PUT', token });
}

export async function fetchDriverHireActivityStats(token: string): Promise<DriverHireActivityStats> {
  const data = await apiRequest<Record<string, unknown>>('/api/v1/orders/driver-hire/driver/stats', {
    token,
  });
  return parseDriverHireActivityStats(data);
}

export async function fetchInvites(token: string) {
  return apiRequest<DriverHireTrip[]>('/api/v1/orders/driver-hire/driver/invites', { token });
}

export async function fetchTrips(token: string) {
  return apiRequest<DriverHireTrip[]>('/api/v1/orders/driver-hire/driver/trips', { token });
}

export type DriverTripEarningsSummary = {
  tripCount: number;
  totalEstimatedFare: number;
  totalKoyakartTripFees: number;
  netEstimatedEarnings: number;
  fromDate: string;
  toDate: string;
  truncated: boolean;
};

export async function fetchTripHistory(
  token: string,
  opts?: { limit?: number; from?: string; to?: string },
) {
  const q = new URLSearchParams({ limit: String(opts?.limit ?? 50) });
  if (opts?.from) q.set('from', opts.from);
  if (opts?.to) q.set('to', opts.to);
  return apiRequest<DriverHireTrip[]>(`/api/v1/orders/driver-hire/driver/trips/history?${q}`, { token });
}

export async function fetchDriverTripEarningsSummary(
  token: string,
  from: string,
  to: string,
): Promise<DriverTripEarningsSummary> {
  const q = new URLSearchParams({ from, to });
  const data = await apiRequest<Record<string, unknown>>(
    `/api/v1/orders/driver-hire/driver/trips/earnings-summary?${q}`,
    { token },
  );
  return {
    tripCount: num(data.tripCount ?? data.trip_count),
    totalEstimatedFare: num(data.totalEstimatedFare ?? data.total_estimated_fare),
    totalKoyakartTripFees: num(data.totalKoyakartTripFees ?? data.total_koyakart_trip_fees),
    netEstimatedEarnings: num(data.netEstimatedEarnings ?? data.net_estimated_earnings),
    fromDate: String(data.fromDate ?? data.from_date ?? from),
    toDate: String(data.toDate ?? data.to_date ?? to),
    truncated: Boolean(data.truncated),
  };
}

export async function fetchDriverTripPlatformFees(token: string, limit = 50) {
  const q = new URLSearchParams({ limit: String(limit) });
  return apiRequest<DriverTripPlatformFeeRow[]>(`/api/v1/payments/driver-hire/me/trip-fees?${q}`, { token });
}

export type DriverTripFeeBillLine = {
  id: string;
  orderId?: string | null;
  orderNumber?: string | null;
  lineType: string;
  amount: number;
  description?: string | null;
};

export type DriverTripFeeBill = {
  id: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  netAmount: number;
  status: string;
  serviceInvoiceNumber?: string | null;
  billSentAt?: string | null;
  paidAt?: string | null;
  vendorPaidAt?: string | null;
  vendorPaymentMethod?: string | null;
  vendorPaymentReference?: string | null;
  vendorPaymentNotes?: string | null;
  vendorPaymentRejectedAt?: string | null;
  vendorPaymentRejectReason?: string | null;
  lines?: DriverTripFeeBillLine[] | null;
};

export async function fetchDriverTripFeeBills(token: string): Promise<DriverTripFeeBill[]> {
  const data = await apiRequest<{ items?: DriverTripFeeBill[] }>('/api/v1/payments/driver-hire/me/bills', { token });
  return data?.items ?? [];
}

export async function fetchDriverTripFeeBillHistory(token: string): Promise<DriverTripFeeBill[]> {
  const data = await apiRequest<{ items?: DriverTripFeeBill[] }>(
    '/api/v1/payments/driver-hire/me/paid-bills',
    { token },
  );
  return data?.items ?? [];
}

export async function payDriverTripFeeBill(
  token: string,
  settlementId: string,
  input: { payoutMethod: string; transactionReference: string; transactionNotes?: string },
): Promise<DriverTripFeeBill> {
  return apiRequest<DriverTripFeeBill>(`/api/v1/payments/driver-hire/me/bills/${settlementId}/pay`, {
    method: 'POST',
    token,
    body: input,
  });
}

export async function fetchDriverSubscriptionHistory(token: string, limit = 20) {
  const q = new URLSearchParams({ limit: String(limit) });
  return apiRequest<DriverSubscriptionPaymentRow[]>(`/api/v1/hire-drivers/me/subscription/history?${q}`, { token });
}

export async function fetchDriverTrip(token: string, orderId: string) {
  return apiRequest<DriverHireTrip>(`/api/v1/orders/driver-hire/driver/trips/${orderId}`, { token });
}

export async function acceptInvite(token: string, orderId: string) {
  return apiRequest<DriverHireTrip>(`/api/v1/orders/driver-hire/${orderId}/accept`, {
    method: 'POST',
    token,
    body: { noShowPenaltyAcknowledged: true },
  });
}

export async function rejectInvite(token: string, orderId: string) {
  return apiRequest<DriverHireTrip>(`/api/v1/orders/driver-hire/${orderId}/reject`, { method: 'POST', token });
}

export async function requestTripOtp(token: string, orderId: string) {
  return apiRequest<DriverHireTrip>(`/api/v1/orders/driver-hire/${orderId}/trip/request-otp`, {
    method: 'POST',
    token,
  });
}

export async function startTrip(token: string, orderId: string, otp: string) {
  return apiRequest<DriverHireTrip>(`/api/v1/orders/driver-hire/${orderId}/trip/start`, {
    method: 'POST',
    token,
    body: { otp },
  });
}

export async function requestTripCompleteOtp(token: string, orderId: string) {
  return apiRequest<DriverHireTrip>(`/api/v1/orders/driver-hire/${orderId}/trip/request-complete-otp`, {
    method: 'POST',
    token,
  });
}

export async function completeTrip(token: string, orderId: string, otp: string) {
  return apiRequest<DriverHireTrip>(`/api/v1/orders/driver-hire/${orderId}/trip/complete`, {
    method: 'POST',
    token,
    body: { otp },
  });
}

export async function acknowledgePerRideFee(token: string, plan: string) {
  return apiRequest<DriverProfile>('/api/v1/hire-drivers/me/per-ride-fee/acknowledge', {
    method: 'POST',
    token,
    body: { plan },
  });
}

export async function confirmDriverSubscriptionPayment(
  token: string,
  input: {
    razorpayOrderId: string;
    razorpayPaymentId: string;
    razorpaySignature: string;
  },
) {
  return apiRequest('/api/v1/payments/confirm', {
    method: 'POST',
    token,
    body: {
      gateway: 'RAZORPAY',
      razorpayOrderId: input.razorpayOrderId,
      razorpayPaymentId: input.razorpayPaymentId,
      razorpaySignature: input.razorpaySignature,
    },
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Poll profile until subscription is active (payment confirm can lag briefly). */
export async function waitForDriverSubscription(token: string): Promise<DriverProfile> {
  for (let i = 0; i < 14; i++) {
    const p = await fetchDriverMe(token);
    const until = p.subscriptionValidUntil ? Date.parse(p.subscriptionValidUntil) : NaN;
    if (p.subscriptionStatus === 'ACTIVE' && Number.isFinite(until) && until > Date.now()) {
      return p;
    }
    await sleep(1200);
  }
  return fetchDriverMe(token);
}

export async function waitForAcceptTopUp(
  token: string,
  before: { credits: number; deposit: number },
): Promise<DriverProfile> {
  for (let i = 0; i < 14; i++) {
    const p = await fetchDriverMe(token);
    const credits = p.acceptCreditsBalance ?? 0;
    const deposit = p.securityDepositBalance ?? 0;
    if (credits > before.credits || deposit > before.deposit) {
      return p;
    }
    await sleep(1200);
  }
  return fetchDriverMe(token);
}

export type DriverAcceptRechargePurchaseResult = {
  purchaseId: string;
  planId: string;
  planLabel?: string;
  acceptCredits: number;
  packAmount: number;
  securityDepositAmount: number;
  amount: number;
  status: string;
  payment?: {
    checkout?: {
      keyId?: string;
      gatewayOrderId?: string;
      amountPaise?: number;
      currency?: string;
      name?: string;
      description?: string;
      redirectUrl?: string;
    };
  };
};

export type DriverSecurityDepositTopUpPurchaseResult = {
  purchaseId: string;
  amount: number;
  topUpDue: number;
  status: string;
  payment?: DriverAcceptRechargePurchaseResult['payment'];
};

export async function purchaseSecurityDepositTopUp(token: string): Promise<DriverSecurityDepositTopUpPurchaseResult> {
  const res = await apiRequest<Record<string, unknown>>('/api/v1/hire-drivers/me/security-deposit/top-up/purchase', {
    method: 'POST',
    token,
    body: { paymentGateway: 'RAZORPAY' },
  });
  const payment = res.payment as DriverSecurityDepositTopUpPurchaseResult['payment'];
  return {
    purchaseId: String(res.purchaseId ?? ''),
    amount: num(res.amount),
    topUpDue: num(res.topUpDue),
    status: String(res.status ?? ''),
    payment,
  };
}

export async function purchaseAcceptRecharge(token: string, planId: string): Promise<DriverAcceptRechargePurchaseResult> {
  const res = await apiRequest<Record<string, unknown>>('/api/v1/hire-drivers/me/accept-recharge/purchase', {
    method: 'POST',
    token,
    body: { planId, paymentGateway: 'RAZORPAY' },
  });
  const payment = res.payment as DriverAcceptRechargePurchaseResult['payment'];
  return {
    purchaseId: String(res.purchaseId ?? ''),
    planId: String(res.planId ?? planId),
    planLabel: res.planLabel != null ? String(res.planLabel) : undefined,
    acceptCredits: num(res.acceptCredits),
    packAmount: num(res.packAmount),
    securityDepositAmount: num(res.securityDepositAmount),
    amount: num(res.amount),
    status: String(res.status ?? ''),
    payment,
  };
}

export async function purchaseSubscription(token: string, plan: 'MONTHLY' | 'YEARLY') {
  return apiRequest<{
    purchaseId: string;
    amount: number;
    status: string;
    payment?: {
      checkout?: {
        keyId?: string;
        gatewayOrderId?: string;
        amountPaise?: number;
        currency?: string;
        name?: string;
        description?: string;
        redirectUrl?: string;
      };
    };
  }>('/api/v1/hire-drivers/me/subscription/purchase', {
    method: 'POST',
    token,
    body: { plan, paymentGateway: 'RAZORPAY' },
  });
}