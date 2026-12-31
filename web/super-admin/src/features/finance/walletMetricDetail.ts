import type { FinanceLedgerEntry, FinanceLedgerReport } from './api/financeLedgerApi';

export type WalletMetricKey =
  | 'scratch'
  | 'referral'
  | 'storeCredit'
  | 'hireRefund'
  | 'topUp'
  | 'gifted'
  | 'spent';

export type WalletMetricMeta = {
  title: string;
  lead: string;
};

export const WALLET_METRIC_META: Record<WalletMetricKey, WalletMetricMeta> = {
  scratch: {
    title: 'Scratch',
    lead: 'Scratch card gifts to buyers, and how much of this period’s scratch was used when they paid at checkout.',
  },
  referral: {
    title: 'Referral',
    lead: 'Welcome credit for the friend and reward for the referrer — still in buyer wallets until spent.',
  },
  storeCredit: {
    title: 'Store credit',
    lead: 'Wallet credit when a shop or buyer cancelled items (instead of refunding that line to the bank).',
  },
  hireRefund: {
    title: 'Hire booking refunds',
    lead: 'Chauffeur booking fees moved to the buyer wallet when no driver accepted — not a bank/Razorpay refund.',
  },
  topUp: {
    title: 'Buyer top-up',
    lead: 'Store credit the buyer paid for online (matches wallet top-up lines on the cash book).',
  },
  gifted: {
    title: 'Gifted (promotional credits)',
    lead: 'Scratch, referral, store credit from cancels, hire refunds, and other free credits — not buyer-paid top-up.',
  },
  spent: {
    title: 'Spent at checkout',
    lead: 'Wallet debits when buyers applied their balance on an order, or when a cancelled line was restored.',
  },
};

export function walletLedgerRows(report: FinanceLedgerReport | null | undefined): FinanceLedgerEntry[] {
  const dedicated = report?.walletEntries;
  if (dedicated && dedicated.length > 0) {
    return dedicated;
  }
  return (report?.entries ?? []).filter((e) => e.paymentRail === 'WALLET');
}

function isWalletOut(e: FinanceLedgerEntry): boolean {
  return e.paymentRail === 'WALLET' && e.direction === 'OUT';
}

function isWalletIn(e: FinanceLedgerEntry): boolean {
  return e.paymentRail === 'WALLET' && e.direction === 'IN';
}

export function filterWalletMetricRows(key: WalletMetricKey, rows: FinanceLedgerEntry[]): FinanceLedgerEntry[] {
  switch (key) {
    case 'scratch':
      return rows.filter((e) => isWalletOut(e) && e.category === 'WALLET_SCRATCH');
    case 'referral':
      return rows.filter(
        (e) =>
          isWalletOut(e) &&
          (e.category === 'WALLET_REFERRAL_REFEREE' || e.category === 'WALLET_REFERRAL_REFERRER'),
      );
    case 'storeCredit':
      return rows.filter((e) => isWalletOut(e) && e.category === 'WALLET_STORE_CREDIT');
    case 'hireRefund':
      return rows.filter((e) => isWalletOut(e) && e.category === 'WALLET_DRIVER_HIRE_REFUND');
    case 'topUp':
      return rows.filter((e) => isWalletOut(e) && e.category === 'WALLET_TOPUP');
    case 'gifted':
      return rows.filter((e) => isWalletOut(e) && e.category !== 'WALLET_TOPUP');
    case 'spent':
      return rows.filter((e) => isWalletIn(e));
    default:
      return [];
  }
}

export function sumAmount(rows: FinanceLedgerEntry[]): number {
  return Math.round(rows.reduce((acc, e) => acc + Number(e.amount ?? 0), 0) * 100) / 100;
}

const UUID_RE =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

export function movementLabel(e: FinanceLedgerEntry): string {
  switch (e.category) {
    case 'WALLET_SCRATCH':
      return 'Scratch card reward';
    case 'WALLET_REFERRAL_REFEREE':
      return 'Referral welcome gift';
    case 'WALLET_REFERRAL_REFERRER':
      return 'Referral reward';
    case 'WALLET_STORE_CREDIT':
      return 'Store credit after cancel';
    case 'WALLET_DRIVER_HIRE_REFUND':
      return 'Hire booking fee refund';
    case 'WALLET_TOPUP':
      return 'Buyer wallet top-up';
    case 'WALLET_REDEEMED':
      return 'Used on an order';
    case 'WALLET_RESTORED':
      return 'Store credit reversed';
    case 'WALLET_OTHER_CREDIT':
      return 'Wallet credit';
    case 'WALLET_OTHER_DEBIT':
      return 'Wallet adjustment';
    default:
      break;
  }
  const label = e.categoryLabel?.trim();
  if (label && !looksTechnical(label)) return label;
  return e.direction === 'OUT' ? 'Added to wallet' : 'Taken from wallet';
}

function looksTechnical(value: string): boolean {
  return UUID_RE.test(value) || /^ORDER_/i.test(value) || value.includes('WALLET_');
}

export function cleanWalletText(value?: string | null): string {
  if (!value?.trim()) return '';
  return value.replace(UUID_RE, '').replace(/\s{2,}/g, ' ').trim();
}

/** One readable sentence for the table — no internal codes. */
export function walletWhatHappened(e: FinanceLedgerEntry, formatOrder?: (orderNo: string) => string): string {
  const fmt = formatOrder ?? ((n: string) => n.trim());
  const parts: string[] = [];
  const action = movementLabel(e);
  parts.push(action);
  const orderNo = cleanWalletText(e.periodLabel);
  if (orderNo) {
    parts.push(`Order ${fmt(orderNo)}`);
  }
  const detail = cleanWalletText(e.narrative);
  if (detail && detail.toLowerCase() !== action.toLowerCase()) {
    parts.push(detail);
  }
  return parts.join(' · ');
}

export function walletTownLabel(townId: string | null | undefined, townNameById: Map<string, string>): string {
  if (!townId) return 'Not linked to one town';
  return townNameById.get(townId) ?? 'Town';
}