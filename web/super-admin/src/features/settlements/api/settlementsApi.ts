import { apiRequest } from '@/shared/api/http';

export type SettlementCandidate = {
  subOrderId: string;
  orderId: string;
  orderNumber: string;
  subOrderNumber: string;
  placedAt?: string | null;
  /** Payout window day (IST). Commission rate still follows placedAt. */
  deliveredAt?: string | null;
  status: string;
  paymentStatus?: string | null;
  paymentMethod?: string | null;
  /** COD only: hub recorded agent remittance (close-day). */
  codRemittedToHub?: boolean | null;
  vendorAgentDelivery?: boolean;
  /** WITH_AGENT | AT_HUB | WITH_VENDOR | DECLARED_TO_VENDOR */
  codCashLocation?: string | null;
  codDeliveringAgentId?: string | null;
  codDeliveringAgentName?: string | null;
  codDeliveringAgentPhone?: string | null;
  subtotal: number;
  /** Glam online slice: SUCCESS UPI held by KoyaKart (payout gross; can differ from subtotal). */
  onlineRemittanceAmount?: number | null;
  /** Laundry: piece count on the order. */
  pieceCount?: number | null;
  /** Buyer platform fee in shop-held COD cash (KoyaKart collects with commission). */
  platformFee?: number | null;
  /** Buyer COD surcharge in shop-held cash (app revenue). */
  codFee?: number | null;
  /** Bundled delivery / membership plan in buyer COD (app revenue). */
  membershipFee?: number | null;
  /** Glam pay-at-parlour booking fee on shop-held cash. */
  parlourPaymentFee?: number | null;
  shopRiderPayAmount?: number | null;
  buyerDeliveryFee?: number | null;
  alreadySettled: boolean;
  riderPassThroughSettled?: boolean;
};

export type PendingSettlementClaim = {
  claimId: string;
  orderNumber?: string | null;
  amount: number;
  reason?: string | null;
};

export type SettlementCandidates = {
  vendorId: string;
  townId: string;
  from: string;
  to: string;
  pendingClaimChargebacks?: number | null;
  pendingClaimCount?: number | null;
  pendingClaims?: PendingSettlementClaim[] | null;
  items: SettlementCandidate[];
};

export type SettlementLine = {
  id: string;
  orderId: string;
  subOrderId: string;
  orderNumber?: string | null;
  subOrderNumber?: string | null;
  lineType: string;
  amount: number;
  description?: string | null;
};

function normalizeSettlement(raw: SettlementVm & Record<string, unknown>): SettlementVm {
  const snake = raw as Record<string, unknown>;
  return {
    ...raw,
    vendorPaymentNotes: (raw.vendorPaymentNotes ??
      snake.vendor_payment_notes) as SettlementVm['vendorPaymentNotes'],
    vendorPaymentReference: (raw.vendorPaymentReference ??
      snake.vendor_payment_reference) as SettlementVm['vendorPaymentReference'],
    vendorPaymentMethod: (raw.vendorPaymentMethod ??
      snake.vendor_payment_method) as SettlementVm['vendorPaymentMethod'],
    vendorPaidAt: (raw.vendorPaidAt ?? snake.vendor_paid_at) as SettlementVm['vendorPaidAt'],
  };
}

export type SettlementVm = {
  id: string;
  townId: string;
  payeeType: string;
  direction?: string | null;
  payeeId: string;
  payeeName?: string | null;
  periodStart: string;
  periodEnd: string;
  periodType: string;
  grossAmount: number;
  commissionAmount: number;
  claimChargebacksAmount?: number | null;
  otherChargesAmount?: number | null;
  netAmount: number;
  status: string;
  payoutMethod?: string | null;
  transactionReference?: string | null;
  transactionNotes?: string | null;
  paidAt?: string | null;
  vendorAcknowledgedAt?: string | null;
  ackReminderCount?: number | null;
  ackRemindedAt?: string | null;
  vendorNotReceivedAt?: string | null;
  vendorNotReceivedNote?: string | null;
  serviceInvoiceNumber?: string | null;
  billSentAt?: string | null;
  vendorPaidAt?: string | null;
  /** yyyy-MM-dd on KoyaKart bank statement */
  bankPaidOn?: string | null;
  vendorPaymentMethod?: string | null;
  vendorPaymentReference?: string | null;
  vendorPaymentNotes?: string | null;
  vendorPaymentRejectedAt?: string | null;
  vendorPaymentRejectReason?: string | null;
  createdAt?: string | null;
  lines: SettlementLine[];
};

/** KoyaKart → shop for vendor-agent rider pass-through only (no goods lines). */
export function settlementIsDeliveryPartnerPassThrough(s: {
  lines?: SettlementLine[] | null;
}): boolean {
  const lines = s.lines ?? [];
  if (lines.length === 0) return false;
  const hasRider = lines.some((l) => (l.lineType ?? '').toUpperCase() === 'VENDOR_AGENT_RIDER');
  const hasGoods = lines.some((l) => (l.lineType ?? '').toUpperCase() === 'ORDER');
  return hasRider && !hasGoods;
}

export function settlementRiderPassLines(s: { lines?: SettlementLine[] | null }) {
  return (s.lines ?? []).filter((l) => (l.lineType ?? '').toUpperCase() === 'VENDOR_AGENT_RIDER');
}

export function settlementClaimAmount(s: SettlementVm): number {
  const fromLines = (s.lines ?? [])
    .filter((l) => (l.lineType ?? '').toUpperCase() === 'ADJUSTMENT')
    .reduce((sum, l) => sum + Math.abs(Number(l.amount ?? 0)), 0);
  if ((s.direction ?? '').toUpperCase() === 'COLLECTION') return Math.max(0, fromLines);
  const fromApi = Number(s.claimChargebacksAmount);
  if (Number.isFinite(fromApi) && fromApi > 0) return fromApi;
  return Math.max(0, fromLines);
}

export function settlementOtherChargesAmount(s: SettlementVm): number {
  const fromApi = Number(s.otherChargesAmount);
  if (Number.isFinite(fromApi) && fromApi > 0) return fromApi;
  return (s.lines ?? [])
    .filter((l) => {
      const t = (l.lineType ?? '').toUpperCase();
      return t === 'OTHER_CHARGE' || t === 'PENALTY' || t === 'CANCELLATION_PENALTY';
    })
    .reduce((sum, l) => sum + Math.abs(Number(l.amount ?? 0)), 0);
}

export type CreateSettlementInput = {
  townId: string;
  vendorId: string;
  vendorName?: string;
  periodStart: string;
  periodEnd: string;
  periodType: 'DAY' | 'WEEK' | 'MONTH' | 'CUSTOM';
  direction?: 'PAYOUT' | 'COLLECTION';
  vendorPayoutScope?: 'GOODS' | 'DELIVERY_PARTNER';
  subOrderIds: string[];
  commissionAmount?: number;
  markPaid?: boolean;
  /** COLLECTION + markPaid false: issue the bill; vendor pays and admin confirms. */
  sendBill?: boolean;
  payoutMethod?: string;
  transactionReference?: string;
  transactionNotes?: string;
  paidAt?: string;
  otherChargesAmount?: number;
  otherChargesReason?: string;
  cancellationPenaltyOrderId?: string;
};

export async function sendVendorCollectionBill(token: string, settlementId: string): Promise<SettlementVm> {
  return apiRequest<SettlementVm>(`/api/v1/payments/settlements/admin/vendor-bills/${settlementId}/send`, {
    method: 'POST',
    token,
    body: {},
  });
}

export async function confirmVendorBillPayment(
  token: string,
  settlementId: string,
  input: {
    transactionNotes?: string;
    bankPaidOn?: string;
    payoutMethod?: string;
    transactionReference?: string;
  } = {},
): Promise<SettlementVm> {
  return apiRequest<SettlementVm>(`/api/v1/payments/settlements/admin/vendor-bills/${settlementId}/confirm`, {
    method: 'POST',
    token,
    body: input,
  });
}

export async function rejectVendorBillPayment(token: string, settlementId: string, reason: string): Promise<SettlementVm> {
  return apiRequest<SettlementVm>(`/api/v1/payments/settlements/admin/vendor-bills/${settlementId}/reject`, {
    method: 'POST',
    token,
    body: { reason },
  });
}

function money(value: number | null | undefined): string {
  return `₹${Number(value ?? 0).toFixed(2)}`;
}

export function formatMoney(value: number | null | undefined): string {
  return money(value);
}

function normalizeSettlementCandidate(
  raw: SettlementCandidate & Record<string, unknown>,
): SettlementCandidate {
  const snake = raw as Record<string, unknown>;
  return {
    ...raw,
    shopRiderPayAmount: asOptionalFee(raw.shopRiderPayAmount ?? snake.shop_rider_pay_amount),
    buyerDeliveryFee: asOptionalFee(raw.buyerDeliveryFee ?? snake.buyer_delivery_fee),
    riderPassThroughSettled: Boolean(
      raw.riderPassThroughSettled ?? snake.rider_pass_through_settled ?? false,
    ),
  };
}

function asOptionalFee(value: unknown): number | null {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function fetchSettlementCandidates(
  token: string,
  params: { townId: string; vendorId: string; from: string; to: string },
): Promise<SettlementCandidates> {
  const q = new URLSearchParams(params);
  const data = await apiRequest<SettlementCandidates>(`/api/v1/payments/settlements/candidates?${q}`, { token });
  return {
    ...data,
    items: (data.items ?? []).map((item) =>
      normalizeSettlementCandidate(item as SettlementCandidate & Record<string, unknown>),
    ),
  };
}

export type DeliveryPayeeType = 'HUB' | 'AGENT';

export type DeliveryFranchiseDue = {
  enabled: boolean;
  cadence: string;
  amount: number;
  periodStart: string;
  periodEnd: string;
  alreadyCollected: boolean;
  label: string;
};

export type DeliverySettlementCandidate = {
  orderId: string;
  orderNumber: string;
  deliveredAt?: string | null;
  paymentStatus?: string | null;
  vendorAgentDelivery?: boolean;
  lastMileCompleted: boolean;
  pickupCompleted: boolean;
  amount: number;
  alreadySettled: boolean;
  skipReason?: string | null;
};

export type DeliverySettlementCandidates = {
  townId: string;
  payeeId: string;
  payeeType: string;
  from: string;
  to: string;
  hubPayoutModel: string;
  franchise?: DeliveryFranchiseDue | null;
  hubAllowance?: DeliveryFranchiseDue | null;
  items: DeliverySettlementCandidate[];
};

export type CreateDeliverySettlementInput = {
  townId: string;
  payeeType: DeliveryPayeeType;
  payeeId: string;
  payeeName?: string;
  periodStart: string;
  periodEnd: string;
  periodType: 'DAY' | 'WEEK' | 'MONTH' | 'CUSTOM';
  kind: 'PER_ORDER' | 'FRANCHISE' | 'HUB_ALLOWANCE';
  orderIds?: string[];
  markPaid?: boolean;
  payoutMethod?: string;
  transactionReference?: string;
  transactionNotes?: string;
};

export async function listSettlements(
  token: string,
  params?: { townId?: string; payeeId?: string; status?: string; payeeType?: string },
): Promise<SettlementVm[]> {
  const q = new URLSearchParams();
  q.set('payeeType', params?.payeeType ?? 'VENDOR');
  if (params?.townId) q.set('townId', params.townId);
  if (params?.payeeId) q.set('payeeId', params.payeeId);
  if (params?.status) q.set('status', params.status);
  const data = await apiRequest<{ items: SettlementVm[] }>(
    `/api/v1/payments/settlements?${q.toString()}`,
    { token },
  );
  return (data.items ?? []).map((item) => normalizeSettlement(item as SettlementVm & Record<string, unknown>));
}

export type TxnReferenceUse = {
  settlementId: string;
  payeeType?: string | null;
  payeeName?: string | null;
  payeeId?: string | null;
  direction?: string | null;
  netAmount?: number | null;
  paidAt?: string | null;
  payoutScopeHint?: string | null;
};

export async function fetchTxnReferenceUses(
  token: string,
  reference: string,
  excludeSettlementId?: string,
): Promise<{ reference: string; useCount: number; uses: TxnReferenceUse[] }> {
  const q = new URLSearchParams({ reference: reference.trim() });
  if (excludeSettlementId) q.set('excludeSettlementId', excludeSettlementId);
  return apiRequest(`/api/v1/payments/settlements/admin/txn-reference-uses?${q}`, { token });
}

export async function createSettlement(
  token: string,
  input: CreateSettlementInput,
): Promise<SettlementVm> {
  return apiRequest<SettlementVm>('/api/v1/payments/settlements', {
    method: 'POST',
    token,
    body: input,
  });
}

export async function fetchDeliverySettlementCandidates(
  token: string,
  params: { townId: string; payeeType: DeliveryPayeeType; payeeId: string; from: string; to: string },
): Promise<DeliverySettlementCandidates> {
  const q = new URLSearchParams(params);
  return apiRequest<DeliverySettlementCandidates>(
    `/api/v1/payments/settlements/delivery-candidates?${q}`,
    { token },
  );
}

export async function createDeliverySettlement(
  token: string,
  input: CreateDeliverySettlementInput,
): Promise<SettlementVm> {
  return apiRequest<SettlementVm>('/api/v1/payments/settlements/delivery', {
    method: 'POST',
    token,
    body: input,
  });
}

export type SubscriptionBill = {
  /** yyyy-MM */
  month: string;
  periodStart: string;
  periodEnd: string;
  amount: number;
  /** NOT_SENT → SENT (vendor to pay) → PAYMENT_SUBMITTED (admin to confirm / reject) → PAID; REJECTED → vendor resubmits */
  status: 'NOT_SENT' | 'SENT' | 'PAYMENT_SUBMITTED' | 'REJECTED' | 'PAID' | string;
  rejectedAt?: string | null;
  rejectReason?: string | null;
  settlementId?: string | null;
  billSentAt?: string | null;
  vendorPaidAt?: string | null;
  /** yyyy-MM-dd on the bank statement. Null until admin sets it. */
  bankPaidOn?: string | null;
  vendorPaymentMethod?: string | null;
  vendorPaymentReference?: string | null;
  vendorPaymentNotes?: string | null;
  paidAt?: string | null;
  payoutMethod?: string | null;
  transactionReference?: string | null;
  invoiceNumber?: string | null;
};

export async function sendSubscriptionBill(
  token: string,
  input: { townId: string; vendorId: string; vendorName?: string; month: string },
): Promise<SubscriptionBill> {
  return apiRequest<SubscriptionBill>('/api/v1/payments/settlements/admin/subscription-bills/send', {
    method: 'POST',
    token,
    body: input,
  });
}

export async function sendDriverHireTripFeeBill(
  token: string,
  input: {
    townId: string;
    driverUserId: string;
    driverName?: string;
    periodStart: string;
    periodEnd: string;
  },
): Promise<SettlementVm> {
  return apiRequest<SettlementVm>('/api/v1/payments/settlements/admin/driver-hire/trip-fee-bills/send', {
    method: 'POST',
    token,
    body: input,
  });
}

export async function rejectSubscriptionPayment(
  token: string,
  settlementId: string,
  reason: string,
): Promise<SubscriptionBill> {
  return apiRequest<SubscriptionBill>(
    `/api/v1/payments/settlements/admin/subscription-bills/${settlementId}/reject`,
    { method: 'POST', token, body: { reason } },
  );
}

export async function correctSubscriptionPayment(
  token: string,
  settlementId: string,
  input: { bankPaidOn: string; payoutMethod: string; transactionReference: string; transactionNotes?: string },
): Promise<SubscriptionBill> {
  return apiRequest<SubscriptionBill>(
    `/api/v1/payments/settlements/admin/subscription-bills/${settlementId}/correct`,
    { method: 'POST', token, body: input },
  );
}

export async function confirmSubscriptionPayment(
  token: string,
  settlementId: string,
  input: {
    bankPaidOn: string;
    payoutMethod?: string;
    transactionReference?: string;
    transactionNotes?: string;
  },
): Promise<SubscriptionBill> {
  return apiRequest<SubscriptionBill>(
    `/api/v1/payments/settlements/admin/subscription-bills/${settlementId}/confirm`,
    { method: 'POST', token, body: input },
  );
}

export async function listSubscriptionBills(token: string, vendorId: string): Promise<SubscriptionBill[]> {
  const data = await apiRequest<{ items: SubscriptionBill[] }>(
    `/api/v1/payments/settlements/admin/subscription-bills?vendorId=${encodeURIComponent(vendorId)}`,
    { token },
  );
  return data.items ?? [];
}

export async function collectSubscriptionBill(
  token: string,
  input: {
    townId: string;
    vendorId: string;
    vendorName?: string;
    month: string;
    payoutMethod: string;
    transactionReference: string;
    transactionNotes?: string;
    bankPaidOn: string;
  },
): Promise<SettlementVm> {
  return apiRequest<SettlementVm>('/api/v1/payments/settlements/admin/subscription-bills', {
    method: 'POST',
    token,
    body: input,
  });
}

export async function correctVendorPayout(
  token: string,
  settlementId: string,
  input: { payoutMethod: string; transactionReference: string; transactionNotes?: string },
): Promise<SettlementVm> {
  return apiRequest<SettlementVm>(`/api/v1/payments/settlements/${settlementId}/correct-payout`, {
    method: 'POST',
    token,
    body: input,
  });
}

export async function remindVendorBill(token: string, settlementId: string): Promise<SettlementVm> {
  return apiRequest<SettlementVm>(`/api/v1/payments/settlements/${settlementId}/remind-bill`, {
    method: 'POST',
    token,
  });
}

export async function remindSettlementAck(token: string, settlementId: string): Promise<SettlementVm> {
  return apiRequest<SettlementVm>(`/api/v1/payments/settlements/${settlementId}/remind-ack`, {
    method: 'POST',
    token,
  });
}

export async function annulDuplicateShopPayout(
  token: string,
  settlementId: string,
  reason: string,
): Promise<{ status: string; settlementId: string }> {
  return apiRequest(`/api/v1/payments/settlements/admin/${settlementId}/annul-duplicate-shop-payout`, {
    method: 'POST',
    token,
    body: { reason },
  });
}

export async function markSettlementPaid(
  token: string,
  settlementId: string,
  input: {
    payoutMethod: string;
    transactionReference?: string;
    transactionNotes?: string;
    paidAt?: string;
  },
): Promise<SettlementVm> {
  return apiRequest<SettlementVm>(`/api/v1/payments/settlements/${settlementId}/mark-paid`, {
    method: 'POST',
    token,
    body: input,
  });
}

export type DriverDepositRefundRequest = {
  id: string;
  userId: string;
  townId: string;
  displayName?: string | null;
  requestedAmount: number;
  grossCollectedAmount?: number | null;
  penaltiesDeductedAmount?: number | null;
  penaltyTripCount?: number | null;
  currentDepositBalance?: number | null;
  status: string;
  driverNote?: string | null;
  settlementId?: string | null;
  requestedAt?: string | null;
  paidAt?: string | null;
};

function numDeposit(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export async function fetchDriverDepositRefunds(token: string, townId?: string): Promise<DriverDepositRefundRequest[]> {
  const q = townId ? `?townId=${encodeURIComponent(townId)}` : '';
  const data = await apiRequest<{ items: Record<string, unknown>[] }>(
    `/api/v1/payments/settlements/driver-deposit-refunds${q}`,
    { token },
  );
  return (data.items ?? []).map((row) => ({
    id: String(row.id),
    userId: String(row.userId),
    townId: String(row.townId),
    displayName: (row.displayName as string) ?? null,
    requestedAmount: numDeposit(row.requestedAmount),
    grossCollectedAmount: row.grossCollectedAmount != null ? numDeposit(row.grossCollectedAmount) : null,
    penaltiesDeductedAmount:
      row.penaltiesDeductedAmount != null ? numDeposit(row.penaltiesDeductedAmount) : null,
    penaltyTripCount:
      row.penaltyTripCount != null && Number.isFinite(Number(row.penaltyTripCount))
        ? Number(row.penaltyTripCount)
        : null,
    currentDepositBalance: row.currentDepositBalance != null ? numDeposit(row.currentDepositBalance) : null,
    status: String(row.status ?? ''),
    driverNote: (row.driverNote as string) ?? null,
    settlementId: row.settlementId != null ? String(row.settlementId) : null,
    requestedAt: (row.requestedAt as string) ?? null,
    paidAt: (row.paidAt as string) ?? null,
  }));
}

export async function payDriverDepositRefund(
  token: string,
  input: {
    refundRequestId: string;
    payoutMethod: string;
    transactionReference: string;
    transactionNotes?: string;
  },
): Promise<SettlementVm> {
  return apiRequest<SettlementVm>('/api/v1/payments/settlements/driver-deposit-refunds/pay', {
    method: 'POST',
    token,
    body: input,
  });
}

export type TechnicianDepositRefundRequest = DriverDepositRefundRequest & {
  workerNote?: string | null;
};

export async function fetchTechnicianDepositRefunds(
  token: string,
  townId?: string,
): Promise<TechnicianDepositRefundRequest[]> {
  const q = townId ? `?townId=${encodeURIComponent(townId)}` : '';
  const data = await apiRequest<{ items: Record<string, unknown>[] }>(
    `/api/v1/payments/settlements/technician-deposit-refunds${q}`,
    { token },
  );
  return (data.items ?? []).map((row) => ({
    id: String(row.id),
    userId: String(row.userId),
    townId: String(row.townId),
    displayName: (row.displayName as string) ?? null,
    requestedAmount: numDeposit(row.requestedAmount),
    grossCollectedAmount: row.grossCollectedAmount != null ? numDeposit(row.grossCollectedAmount) : null,
    penaltiesDeductedAmount:
      row.penaltiesDeductedAmount != null ? numDeposit(row.penaltiesDeductedAmount) : null,
    penaltyTripCount:
      row.penaltyTripCount != null && Number.isFinite(Number(row.penaltyTripCount))
        ? Number(row.penaltyTripCount)
        : null,
    currentDepositBalance: row.currentDepositBalance != null ? numDeposit(row.currentDepositBalance) : null,
    status: String(row.status ?? ''),
    driverNote: (row.workerNote as string) ?? null,
    workerNote: (row.workerNote as string) ?? null,
    settlementId: row.settlementId != null ? String(row.settlementId) : null,
    requestedAt: (row.requestedAt as string) ?? null,
    paidAt: (row.paidAt as string) ?? null,
  }));
}

export async function payTechnicianDepositRefund(
  token: string,
  input: {
    refundRequestId: string;
    payoutMethod: string;
    transactionReference: string;
    transactionNotes?: string;
  },
): Promise<SettlementVm> {
  return apiRequest<SettlementVm>('/api/v1/payments/settlements/technician-deposit-refunds/pay', {
    method: 'POST',
    token,
    body: input,
  });
}
