import { apiRequest } from '@/shared/api/http';

export const HOME_SERVICE_SKILLS = [
  { code: 'INSTA_ASSIST', label: 'InstaAssist' },
  { code: 'AC', label: 'AC' },
  { code: 'REFRIGERATOR', label: 'Fridge' },
  { code: 'WASHING_MACHINE', label: 'Washing machine' },
  { code: 'TV', label: 'TV' },
] as const;

export const UPI_APPS = [
  { code: 'PAYTM', label: 'Paytm' },
  { code: 'GPAY', label: 'GPay' },
  { code: 'PHONEPE', label: 'PhonePe' },
] as const;

export type TechnicianProfile = {
  id: string;
  userId: string;
  townId: string;
  phone?: string | null;
  displayName: string;
  approvalStatus: string;
  rejectionReason?: string | null;
  appliedVia?: string | null;
  addressText?: string | null;
  lastModeratedByRole?: string | null;
  onlineStatus: boolean;
  skills: string[];
  aadhaarMasked?: string | null;
  aadhaarNumber?: string | null;
  bankAccountMasked?: string | null;
  bankAccount?: string | null;
  ifsc?: string | null;
  upiPhone?: string | null;
  upiApps?: string[] | null;
  securityDepositBalance?: number;
  securityDepositRefundStatus?: string | null;
  securityDepositRefundRequestedAt?: string | null;
  securityDepositRefundRequestedAmount?: number | null;
  securityDepositRefundPenaltiesDeducted?: number | null;
  securityDepositRefundPenaltyJobCount?: number | null;
};

export type TechnicianSecurityLedgerRow = {
  id: string;
  entryType: string;
  amount: number;
  balanceAfter: number;
  orderId?: string | null;
  note?: string | null;
  createdAt: string;
};

export type TechnicianSecurityDepositRefund = {
  id: string;
  status: string;
  requestedAmount: number;
  grossCollectedAmount?: number | null;
  penaltiesDeductedAmount?: number | null;
  penaltyTripCount?: number | null;
  currentDepositBalance?: number | null;
  requestedAt?: string | null;
  workerNote?: string | null;
};

export type HomeServiceJob = {
  id: string;
  orderNumber: string;
  townId: string;
  categoryCode: string;
  categoryName?: string | null;
  subJobCode: string;
  subJobName: string;
  pricingKind?: string | null;
  skillCode?: string | null;
  durationMinutes?: number | null;
  workItems?: string[] | null;
  status: string;
  statusLabel: string;
  paymentMethod: string;
  paymentStatus: string;
  visitOrFixedAmount: number;
  labourCommissionPercent?: number;
  labourCommissionAmount?: number;
  technicianLabourNet?: number;
  buyerPayable?: number;
  visitCashAtDoor?: boolean;
  cashDueAtVisit?: number;
  addressText?: string | null;
  areaText?: string | null;
  contactName?: string | null;
  contactPhone?: string | null;
  slotStart?: string | null;
  slotEnd?: string | null;
  inviteExpiresAt?: string | null;
  inviteAcceptAllowed?: boolean;
  placedAt: string;
  assignedAt?: string | null;
  enRouteAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  startOtpRequested?: boolean;
  completeOtpRequested?: boolean;
};

export async function requestTechnicianRegisterOtp(phone: string) {
  await apiRequest<null>('/api/v1/service-technicians/register-otp/request', {
    method: 'POST',
    body: { phone },
  });
}

export async function verifyTechnicianRegisterOtp(
  phone: string,
  otp: string,
): Promise<{ registerChallengeId: string; validForMinutes: number }> {
  return apiRequest('/api/v1/service-technicians/register-otp/verify', {
    method: 'POST',
    body: { phone, otp },
  });
}

export async function applyAsTechnician(body: {
  phone: string;
  password: string;
  townId: string;
  displayName: string;
  skills: string[];
  aadhaarNumber: string;
  bankAccount?: string;
  ifsc?: string;
  upiPhone?: string;
  upiApps?: string[];
  addressText?: string;
  registerChallengeId?: string;
}) {
  return apiRequest<TechnicianProfile>('/api/v1/service-technicians/apply', {
    method: 'POST',
    body,
  });
}

export async function fetchTechnicianMe(token: string) {
  return apiRequest<TechnicianProfile>('/api/v1/service-technicians/me', { token });
}

export async function setTechnicianOnline(token: string, online: boolean) {
  return apiRequest<TechnicianProfile>('/api/v1/service-technicians/me/online', {
    method: 'PATCH',
    token,
    body: { online },
  });
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export async function requestTechnicianSecurityDepositRefund(token: string, note?: string) {
  return apiRequest<TechnicianSecurityDepositRefund>(
    '/api/v1/service-technicians/me/security-deposit/refund-request',
    {
      method: 'POST',
      token,
      body: note?.trim() ? { note: note.trim() } : {},
    },
  );
}

export async function fetchTechnicianSecurityDepositLedger(token: string, limit = 30) {
  const rows = await apiRequest<TechnicianSecurityLedgerRow[]>(
    `/api/v1/service-technicians/me/security-deposit/ledger?limit=${limit}`,
    { token },
  );
  return (rows ?? []).map((row) => ({
    ...row,
    amount: num(row.amount),
    balanceAfter: num(row.balanceAfter),
  }));
}

export async function fetchTechInvites(token: string) {
  const data = await apiRequest<HomeServiceJob[]>('/api/v1/orders/home-services/tech/invites', { token });
  return Array.isArray(data) ? data : [];
}

export async function fetchTechJobs(token: string) {
  const data = await apiRequest<HomeServiceJob[]>('/api/v1/orders/home-services/tech/jobs', { token });
  return Array.isArray(data) ? data : [];
}

export type TechStatsActivity = {
  at: string;
  kind: string;
  orderNumber: string;
  detail?: string | null;
  amount?: number | string | null;
};

export type TechPerformanceStats = {
  from: string;
  to: string;
  invitesReceived: number;
  invitesAccepted: number;
  invitesDeclined: number;
  invitesIgnored: number;
  invitesMissed: number;
  invitesPending: number;
  inviteAcceptRatePercent: number;
  jobsCompleted: number;
  jobsActive: number;
  earningsInRange: number | string;
  earningsLifetime: number | string;
  activity: TechStatsActivity[];
};

export async function fetchTechStats(
  token: string,
  range: { from: string; to: string },
): Promise<TechPerformanceStats> {
  const qs = new URLSearchParams({ from: range.from, to: range.to });
  return apiRequest<TechPerformanceStats>(`/api/v1/orders/home-services/tech/stats?${qs}`, { token });
}

export async function acceptTechInvite(token: string, orderId: string) {
  return apiRequest<HomeServiceJob>(`/api/v1/orders/home-services/${orderId}/accept`, {
    method: 'POST',
    token,
    body: {},
  });
}

export async function declineTechInvite(token: string, orderId: string) {
  return apiRequest<HomeServiceJob>(`/api/v1/orders/home-services/${orderId}/decline`, {
    method: 'POST',
    token,
    body: {},
  });
}

export async function enRouteTechJob(token: string, orderId: string) {
  return apiRequest<HomeServiceJob>(`/api/v1/orders/home-services/${orderId}/en-route`, {
    method: 'POST',
    token,
    body: {},
  });
}

export async function startTechJob(token: string, orderId: string, otp: string) {
  return apiRequest<HomeServiceJob>(`/api/v1/orders/home-services/${orderId}/start`, {
    method: 'POST',
    token,
    body: { otp },
  });
}

export async function completeTechJob(token: string, orderId: string, otp: string) {
  return apiRequest<HomeServiceJob>(`/api/v1/orders/home-services/${orderId}/complete`, {
    method: 'POST',
    token,
    body: { otp },
  });
}

export type HomeServiceWorkforceMetrics = {
  from: string;
  to: string;
  summary: {
    completedInRange: number;
    instaAssistCompletedInRange: number;
    applianceCompletedInRange: number;
  };
  rows: Array<{
    technicianUserId: string;
    completedInRange: number;
    instaAssistCompletedInRange: number;
    applianceCompletedInRange: number;
    lifetimeCompleted: number;
  }>;
};

export async function fetchHomeServiceWorkforceMetrics(
  token: string,
  query: { townId: string; from: string; to: string },
) {
  const q = new URLSearchParams({
    townId: query.townId,
    from: query.from,
    to: query.to,
  });
  return apiRequest<HomeServiceWorkforceMetrics>(
    `/api/v1/orders/admin/home-services/workforce-metrics?${q}`,
    { token },
  );
}

export async function listTownTechnicians(token: string, townId?: string) {
  const q = townId ? `?townId=${encodeURIComponent(townId)}` : '';
  const data = await apiRequest<TechnicianProfile[]>(`/api/v1/admin/service-technicians${q}`, { token });
  return Array.isArray(data) ? data : [];
}

export async function moderateTownTechnician(
  token: string,
  profileId: string,
  approvalStatus: 'APPROVED' | 'REJECTED',
  comment: string,
) {
  return apiRequest<TechnicianProfile>(`/api/v1/admin/service-technicians/${profileId}/approval`, {
    method: 'PATCH',
    token,
    body: { approvalStatus, comment, rejectionReason: comment },
  });
}

export async function fetchHubSearchingJobs(token: string, townId: string) {
  const data = await apiRequest<HomeServiceJob[]>(
    `/api/v1/orders/home-services/hub/searching?townId=${encodeURIComponent(townId)}`,
    { token },
  );
  return Array.isArray(data) ? data : [];
}

export async function hubAssignJob(token: string, orderId: string, technicianUserId: string, technicianDisplayName: string) {
  return apiRequest<HomeServiceJob>(`/api/v1/orders/home-services/${orderId}/hub-assign`, {
    method: 'POST',
    token,
    body: { technicianUserId, technicianDisplayName },
  });
}

export function money(n?: number | null) {
  const value = Number(n || 0);
  return Number.isInteger(value) ? `₹${value.toFixed(0)}` : `₹${value.toFixed(2)}`;
}

export function slotLabel(job: HomeServiceJob) {
  if (!job.slotStart) return 'Slot TBC';
  return `${slotDateLabel(job)} · ${slotTimeLabel(job)}`;
}

export function slotDateLabel(job: HomeServiceJob) {
  if (!job.slotStart) return 'Date TBC';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(job.slotStart));
}

export function slotTimeLabel(job: HomeServiceJob) {
  if (!job.slotStart) return 'Time TBC';
  const time = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
  });
  const start = time.format(new Date(job.slotStart));
  if (!job.slotEnd) return start;
  return `${start} – ${time.format(new Date(job.slotEnd))}`;
}

export function durationLabel(job: HomeServiceJob) {
  const minutes = Number(job.durationMinutes || 0);
  if (minutes <= 0) return '';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (rest === 0) return hours === 1 ? '1 hour' : `${hours} hours`;
  return `${hours} hr ${rest} min`;
}

export function categoryLabel(job: HomeServiceJob) {
  if (job.categoryName?.trim()) return job.categoryName.trim();
  const code = (job.categoryCode || job.skillCode || '').toUpperCase();
  if (code === 'INSTA_ASSIST') return 'InstaAssist';
  if (code === 'REFRIGERATOR') return 'Refrigerator';
  if (code === 'WASHING_MACHINE') return 'Washing machine';
  return code || 'Home service';
}

export function workLabel(job: HomeServiceJob) {
  const items = (job.workItems ?? []).map((item) => item.trim()).filter(Boolean);
  if (items.length === 0) return job.subJobName;
  return `${job.subJobName} · ${items.join(', ')}`;
}

export function payIfAccept(job: HomeServiceJob) {
  return money(job.technicianLabourNet ?? job.visitOrFixedAmount);
}

export function paymentHint(job: HomeServiceJob) {
  const method = (job.paymentMethod || '').toUpperCase();
  if (job.visitCashAtDoor && Number(job.cashDueAtVisit || 0) > 0) {
    return `UPI fees paid · collect ${money(job.cashDueAtVisit)} cash`;
  }
  if (method === 'COD') return 'COD · collect cash on visit';
  if (method === 'ONLINE' || method === 'UPI') return 'UPI · already paid';
  return method || 'Payment TBC';
}

function cleanPlace(text: string) {
  return text.replace(/\bNear\s+Near\b/gi, 'Near').replace(/\s+/g, ' ').trim();
}

export function placeHint(job: HomeServiceJob, invite: boolean) {
  if (!invite && job.addressText?.trim()) return cleanPlace(job.addressText);
  if (job.areaText?.trim()) return cleanPlace(job.areaText);
  return invite ? 'Area shown · full address after accept' : 'Address TBC';
}
