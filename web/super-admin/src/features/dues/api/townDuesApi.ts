import { apiRequest } from '@/shared/api/http';

export type DueAction = 'SEND_BILL' | 'COLLECT' | 'PAY' | 'CONFIRM' | 'INFO';
export type DueParty = 'HUB' | 'VENDOR' | 'AGENT' | 'DRIVER' | 'TECHNICIAN';

export type TownDueLine = {
  party: DueParty;
  partyId?: string | null;
  partyName?: string | null;
  partyPhone?: string | null;
  action: DueAction;
  what: string;
  detail?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  amount: number;
  /** Vendor commission. Null when this row is not commission. */
  commission?: number | null;
  platformFee?: number | null;
  codFee?: number | null;
  /** Goods COD cash with the shop/vendor on shop-held rows. */
  shopCodCash?: number | null;
  /** Bundled buyer delivery / membership plan on COD. */
  membershipFee?: number | null;
  penalty?: number | null;
  /** Buyer UPI collected by KoyaKart on this row. */
  upiAppReceived?: number | null;
  /** Bags or orders on this row paid via UPI. */
  upiOrderCount?: number | null;
  itemCount: number;
  reference?: string | null;
  /** Vendor or hub settlement waiting for confirmation. */
  settlementId?: string | null;
  /** Hub payment submission waiting for verification. */
  submissionId?: string | null;
  hubPaymentRequestId?: string | null;
  paymentMethod?: string | null;
  paymentReference?: string | null;
  /** Payer note entered with UTR / reference (vendor shop bills, etc.). */
  paymentNotes?: string | null;
};

export type TownDueTown = {
  townId: string;
  sendBill: number;
  collect: number;
  pay: number;
  confirm: number;
  lines: TownDueLine[];
};

export type TownDuesReport = {
  from?: string | null;
  to?: string | null;
  sendBill: number;
  collect: number;
  pay: number;
  confirm: number;
  townCount: number;
  towns: TownDueTown[];
};

function asFee(value: unknown): number | null {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function normalizeLine(raw: TownDueLine & Record<string, unknown>): TownDueLine {
  const snake = raw as Record<string, unknown>;
  return {
    ...raw,
    amount: asFee(raw.amount) ?? 0,
    commission: asFee(raw.commission),
    platformFee: asFee(raw.platformFee ?? snake.platform_fee),
    codFee: asFee(raw.codFee ?? snake.cod_fee),
    shopCodCash: asFee(raw.shopCodCash ?? snake.shop_cod_cash),
    membershipFee: asFee(raw.membershipFee ?? snake.membership_fee),
    penalty: asFee(raw.penalty),
    upiAppReceived: asFee(raw.upiAppReceived ?? snake.upi_app_received),
    upiOrderCount: asFee(raw.upiOrderCount ?? snake.upi_order_count),
    detail: (raw.detail ?? snake.detail) as string | null | undefined,
    partyPhone: (raw.partyPhone ?? snake.party_phone) as string | null | undefined,
    hubPaymentRequestId: (raw.hubPaymentRequestId ?? snake.hub_payment_request_id) as string | null | undefined,
    paymentNotes: (raw.paymentNotes ?? snake.payment_notes) as string | null | undefined,
  };
}

export type TownDuesLineBreakdownItem = {
  orderNumber?: string | null;
  subOrderNumber?: string | null;
  paymentMethod?: string | null;
  deliveredAt?: string | null;
  goodsAmount?: number | null;
  platformFee?: number | null;
  codFee?: number | null;
  membershipFee?: number | null;
  parlourPaymentFee?: number | null;
  onlineRemittanceAmount?: number | null;
  labourCommissionAmount?: number | null;
  shopRiderPayAmount?: number | null;
  buyerDeliveryFee?: number | null;
  deliveryPayoutAmount?: number | null;
  lineType?: string | null;
  description?: string | null;
};

export type TownDuesLineBreakdown = {
  summary?: string | null;
  items: TownDuesLineBreakdownItem[];
};

function normalizeBreakdownItem(raw: TownDuesLineBreakdownItem & Record<string, unknown>): TownDuesLineBreakdownItem {
  const snake = raw as Record<string, unknown>;
  return {
    orderNumber: (raw.orderNumber ?? snake.order_number) as string | null | undefined,
    subOrderNumber: (raw.subOrderNumber ?? snake.sub_order_number) as string | null | undefined,
    paymentMethod: (raw.paymentMethod ?? snake.payment_method) as string | null | undefined,
    deliveredAt: (raw.deliveredAt ?? snake.delivered_at) as string | null | undefined,
    goodsAmount: asFee(raw.goodsAmount ?? snake.goods_amount),
    platformFee: asFee(raw.platformFee ?? snake.platform_fee),
    codFee: asFee(raw.codFee ?? snake.cod_fee),
    membershipFee: asFee(raw.membershipFee ?? snake.membership_fee),
    parlourPaymentFee: asFee(raw.parlourPaymentFee ?? snake.parlour_payment_fee),
    onlineRemittanceAmount: asFee(raw.onlineRemittanceAmount ?? snake.online_remittance_amount),
    labourCommissionAmount: asFee(raw.labourCommissionAmount ?? snake.labour_commission_amount),
    shopRiderPayAmount: asFee(raw.shopRiderPayAmount ?? snake.shop_rider_pay_amount),
    buyerDeliveryFee: asFee(raw.buyerDeliveryFee ?? snake.buyer_delivery_fee),
    deliveryPayoutAmount: asFee(raw.deliveryPayoutAmount ?? snake.delivery_payout_amount),
    lineType: (raw.lineType ?? snake.line_type) as string | null | undefined,
    description: (raw.description ?? snake.description) as string | null | undefined,
  };
}

export function fetchTownDuesLineBreakdown(
  token: string,
  params: {
    townId: string;
    party?: string | null;
    partyId?: string | null;
    action?: string | null;
    reference?: string | null;
    periodStart?: string | null;
    periodEnd?: string | null;
    settlementId?: string | null;
  },
): Promise<TownDuesLineBreakdown> {
  const q = new URLSearchParams();
  q.set('townId', params.townId);
  if (params.party) q.set('party', params.party);
  if (params.partyId) q.set('partyId', params.partyId);
  if (params.action) q.set('action', params.action);
  if (params.reference) q.set('reference', params.reference);
  if (params.periodStart) q.set('periodStart', params.periodStart.slice(0, 10));
  if (params.periodEnd) q.set('periodEnd', params.periodEnd.slice(0, 10));
  if (params.settlementId) q.set('settlementId', params.settlementId);
  return apiRequest<TownDuesLineBreakdown>(`/api/v1/payments/admin/town-dues/line-breakdown?${q}`, { token }).then(
    (data) => ({
      summary: data.summary,
      items: (data.items ?? []).map((item) =>
        normalizeBreakdownItem(item as TownDuesLineBreakdownItem & Record<string, unknown>),
      ),
    }),
  );
}

export function fetchTownDues(
  token: string,
  range?: { from?: string; to?: string },
  townId?: string,
  includeOpenWork = true,
  openWorkOnly = false,
  /** Comma-separated DueAction values — e.g. `PAY` for a faster payout-only scan. */
  openWorkActions?: string,
): Promise<TownDuesReport> {
  const q = new URLSearchParams();
  if (range?.from) q.set('from', range.from);
  if (range?.to) q.set('to', range.to);
  if (townId) q.set('townId', townId);
  q.set('includeOpenWork', includeOpenWork ? 'true' : 'false');
  if (openWorkOnly) q.set('openWorkOnly', 'true');
  if (openWorkActions?.trim()) q.set('openWorkActions', openWorkActions.trim());
  const query = q.toString();
  return apiRequest<TownDuesReport>(`/api/v1/payments/admin/town-dues${query ? `?${query}` : ''}`, { token }).then(
    (report) => ({
      ...report,
      towns: (report.towns ?? []).map((town) => ({
        ...town,
        lines: (town.lines ?? []).map((line) =>
          normalizeLine(line as TownDueLine & Record<string, unknown>),
        ),
      })),
    }),
  );
}
