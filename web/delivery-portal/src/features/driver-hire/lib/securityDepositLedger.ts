import type { DriverSecurityLedgerRow } from '../api/driverHireDriverApi';

export type SecurityDepositRefundSummary = {
  grossCollected: number;
  penaltiesDeducted: number;
  penaltyTripCount: number;
  netRefundable: number;
};

const COLLECT_TYPES = new Set(['COLLECT_SUBSCRIPTION', 'COLLECT_ACCEPT_TOPUP', 'COLLECT_JOINING']);

/** Net refund equals current held balance; penalties are already deducted in the ledger. */
export function summarizeSecurityDepositLedger(
  rows: DriverSecurityLedgerRow[] | null | undefined,
  balanceHeld: number,
): SecurityDepositRefundSummary {
  let grossCollected = 0;
  let penaltiesDeducted = 0;
  let penaltyTripCount = 0;
  for (const row of rows ?? []) {
    const amount = row.amount;
    if (!Number.isFinite(amount)) continue;
    if (row.entryType === 'DEDUCT_NO_SHOW' && amount < 0) {
      penaltiesDeducted += Math.abs(amount);
      penaltyTripCount += 1;
    } else if (COLLECT_TYPES.has(row.entryType) && amount > 0) {
      grossCollected += amount;
    }
  }
  const netRefundable = Math.max(0, balanceHeld);
  if (grossCollected <= 0 && netRefundable > 0) {
    grossCollected = netRefundable + penaltiesDeducted;
  }
  return { grossCollected, penaltiesDeducted, penaltyTripCount, netRefundable };
}