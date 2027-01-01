import type { FinanceLedgerEntry } from './api/financeLedgerApi';

/** Plain service bucket for finance ledger — how Super Admin sees revenue source. */
const BY_CATEGORY: Record<string, string> = {
  DRIVER_HIRE_BOOKING: 'Hire a driver',
  DRIVER_HIRE_SUBSCRIPTION: 'Hire a driver',
  ONLINE_ORDER_COLLECTION: 'Marketplace — shop orders',
  HOME_SERVICE_COLLECTION: 'Home services',
  HOME_SERVICE_FEE_COLLECTION: 'Home services',
  TECHNICIAN_PAYOUT: 'Home services',
  MEMBERSHIP_FEE: 'Buyer membership',
  WALLET_SCRATCH: 'Wallet — scratch card',
  WALLET_REFERRAL_REFEREE: 'Wallet — referral',
  WALLET_REFERRAL_REFERRER: 'Wallet — referral',
  WALLET_STORE_CREDIT: 'Wallet — store credit',
  WALLET_REDEEMED: 'Wallet — checkout spend',
  WALLET_RESTORED: 'Wallet — store credit',
  WALLET_DRIVER_HIRE_REFUND: 'Hire driver',
  WALLET_OTHER_CREDIT: 'Wallet',
  WALLET_OTHER_DEBIT: 'Wallet',
  HUB_COD_REMITTANCE: 'COD delivery',
  HUB_FRANCHISE_FEE: 'Hub franchise',
  VENDOR_FEE_COLLECTION: 'Vendor platform fees',
  HUB_COLLECTION: 'Hub collections',
  VENDOR_PAYOUT: 'Marketplace — shop orders',
  VENDOR_DELIVERY_PARTNER_PAYOUT: 'Vendor-agent rider pass-through',
  SHOP_RIDER_PAY: 'Shop paid delivery partner',
  AGENT_DELIVERY_PAYOUT: 'Delivery payouts',
  HUB_DELIVERY_PAYOUT: 'Delivery payouts',
  DRIVER_HIRE_SECURITY_DEPOSIT_REFUND: 'Hire a driver',
  DRIVER_HIRE_SECURITY_DEPOSIT_TOPUP: 'Hire a driver',
  DRIVER_HIRE_ACCEPT_TOPUP: 'Hire a driver',
  BUYER_REFUND: 'Refunds',
};

const BY_SOURCE: Record<string, string> = {
  DRIVER_HIRE_BOOKING: 'Hire a driver',
  DRIVER_HIRE_SUBSCRIPTION: 'Hire a driver',
  ORDER_PAYMENT: 'Marketplace — shop orders',
  MEMBERSHIP: 'Buyer membership',
  WALLET: 'Wallet',
  COD_HUB_REMITTANCE: 'COD delivery',
  SETTLEMENT: 'Settlements',
  SHOP_RIDER_PAYMENT: 'Shop paid delivery partner',
  REFUND: 'Refunds',
};

export function ledgerServiceName(e: Pick<FinanceLedgerEntry, 'category' | 'sourceType' | 'categoryLabel'>): string {
  const cat = e.category?.trim();
  if (cat && BY_CATEGORY[cat]) return BY_CATEGORY[cat];
  const src = e.sourceType?.trim();
  if (src && BY_SOURCE[src]) return BY_SOURCE[src];
  const label = e.categoryLabel?.trim();
  return label || '—';
}