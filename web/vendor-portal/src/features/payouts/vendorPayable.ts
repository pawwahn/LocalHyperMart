import type { OrderCashHolder } from '@/features/reports/api/payoutsApi';
import { resolveCashHolder } from '@/features/reports/api/payoutsApi';
import type { SalesReportRow } from '@/features/reports/api/reportsApi';

export type PayableRow = Pick<
  SalesReportRow,
  | 'subOrderId'
  | 'status'
  | 'subtotal'
  | 'paymentMethod'
  | 'vendorAgentDelivery'
  | 'onlineRemittanceAmount'
>;

/** KoyaKart-held UPI to return to the shop (glam partial prepay: subtotal matches this amount). */
export function koyaKartPayoutGross(row: PayableRow): number {
  const remit = Number(row.onlineRemittanceAmount ?? 0);
  if (remit > 0) return remit;
  return Number(row.subtotal ?? 0);
}

export function isGlamRemittanceRow(row: PayableRow): boolean {
  return Number(row.onlineRemittanceAmount ?? 0) > 0;
}

export type ShopHeldFeeRow = PayableRow &
  Pick<
    SalesReportRow,
    'platformFeeAmount' | 'codFeeAmount' | 'membershipFeeAmount' | 'parlourPaymentFeeAmount'
  >;

export type PayoutFlag = { paid?: boolean; amount?: number | null };

export function isRejectedSalesStatus(status: string | null | undefined): boolean {
  return status === 'VENDOR_REJECTED' || status === 'REJECTED';
}

export function isClosedSalesStatus(status: string | null | undefined): boolean {
  return isRejectedSalesStatus(status) || status === 'BUYER_CANCELLED';
}

/** Admin / hub settlement is only due after the bag is delivered. */
export function isPayoutDueStatus(status: string | null | undefined): boolean {
  return status === 'DELIVERED';
}

export function isUnpaidDelivered(row: PayableRow, payout?: PayoutFlag | null): boolean {
  if (isClosedSalesStatus(row.status)) return false;
  if (!isPayoutDueStatus(row.status)) return false;
  return !payout?.paid;
}

/**
 * Shop already has the buyer cash (own-agent COD) so admin does not pay the bag.
 * Mirrors payment-service SettlementService.vendorHoldsBuyerCash.
 */
export function isShopHeldCash(holder: {
  paymentMethod?: string | null;
  vendorAgentDelivery?: boolean;
  codCashLocation?: string | null;
}): boolean {
  if ((holder.paymentMethod ?? '').toUpperCase() !== 'COD') return false;
  const loc = (holder.codCashLocation ?? '').trim().toUpperCase() || 'WITH_AGENT';
  if (loc === 'WITH_COMPANY') return false;
  if (holder.vendorAgentDelivery) return true;
  if (loc === 'WITH_VENDOR' || loc === 'DECLARED_TO_VENDOR') return true;
  return false;
}

export function rowIsShopHeld(
  row: PayableRow,
  apiHolder?: OrderCashHolder | null,
): boolean {
  return isShopHeldCash(resolveCashHolder(row, apiHolder));
}

export type PayableTotals = {
  amount: number;
  count: number;
};

export function computeUnpaidDelivered(
  rows: PayableRow[],
  payouts: Record<string, PayoutFlag | undefined> = {},
): PayableTotals {
  let amount = 0;
  let count = 0;
  for (const row of rows) {
    if (!isUnpaidDelivered(row, payouts[row.subOrderId])) continue;
    amount += Number(row.subtotal ?? 0);
    count += 1;
  }
  return { amount, count };
}

/**
 * Money admin still owes the shop: delivered, unpaid, and KoyaKart (not the shop) holds the cash.
 * Home "Money waiting" and Payouts "KoyaKart pays you" use this.
 */
/** Buyer platform + COD + plan on the order row (app pass-through in shop cash). */
export function shopHeldPassThroughFees(row: ShopHeldFeeRow): number {
  return (
    Number(row.platformFeeAmount ?? 0) +
    Number(row.parlourPaymentFeeAmount ?? 0) +
    Number(row.codFeeAmount ?? 0) +
    Number(row.membershipFeeAmount ?? 0)
  );
}

/**
 * Delivered shop-held COD bags whose fee bill to KoyaKart is not closed yet.
 * Amount is pass-through fees only; commission is on the Payouts fee quote.
 */
export function computeShopHeldFeeDue(
  rows: ShopHeldFeeRow[],
  payouts: Record<string, PayoutFlag | undefined> = {},
  holders: Record<string, OrderCashHolder | undefined> = {},
): PayableTotals {
  let amount = 0;
  let count = 0;
  for (const row of rows) {
    if (!isUnpaidDelivered(row, payouts[row.subOrderId])) continue;
    if (!rowIsShopHeld(row, holders[row.subOrderId])) continue;
    amount += shopHeldPassThroughFees(row);
    count += 1;
  }
  return { amount, count };
}

export function computeAdminPayoutDue(
  rows: PayableRow[],
  payouts: Record<string, PayoutFlag | undefined> = {},
  holders: Record<string, OrderCashHolder | undefined> = {},
): PayableTotals {
  let amount = 0;
  let count = 0;
  for (const row of rows) {
    if (!isUnpaidDelivered(row, payouts[row.subOrderId])) continue;
    if (rowIsShopHeld(row, holders[row.subOrderId])) continue;
    amount += koyaKartPayoutGross(row);
    count += 1;
  }
  return { amount, count };
}

export function adminPayoutHint(totals: PayableTotals): string {
  if (totals.count <= 0) return 'No delivered bags waiting for payout';
  return `${totals.count} delivered bag${totals.count === 1 ? '' : 's'} not yet paid by admin`;
}

export function awaitingDeliveredRows<T extends PayableRow>(
  rows: T[],
  payouts: Record<string, PayoutFlag | undefined> = {},
): T[] {
  return rows.filter((row) => isUnpaidDelivered(row, payouts[row.subOrderId]));
}
