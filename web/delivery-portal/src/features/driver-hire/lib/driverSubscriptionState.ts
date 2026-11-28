import type { DriverProfile } from '../api/driverHireDriverApi';

const RENEWAL_DAYS = 3;

export type DriverSubscriptionUiState = {
  inEffect: boolean;
  validUntil: Date | null;
  daysRemaining: number | null;
  renewalDue: boolean;
  expired: boolean;
  needsPayment: boolean;
};

export function resolveDriverSubscription(profile: DriverProfile | null): DriverSubscriptionUiState {
  const validUntil =
    profile?.subscriptionValidUntil && !Number.isNaN(Date.parse(profile.subscriptionValidUntil))
      ? new Date(profile.subscriptionValidUntil)
      : null;
  const inEffect =
    profile?.subscriptionStatus === 'ACTIVE' && validUntil != null && validUntil.getTime() > Date.now();
  const msLeft = inEffect && validUntil ? validUntil.getTime() - Date.now() : null;
  const daysRemaining = msLeft != null ? msLeft / (24 * 60 * 60 * 1000) : null;
  const renewalDue = inEffect && daysRemaining != null && daysRemaining <= RENEWAL_DAYS;
  const expired =
    profile?.subscriptionStatus === 'EXPIRED' ||
    (profile?.subscriptionStatus === 'ACTIVE' && validUntil != null && validUntil.getTime() <= Date.now()) ||
    (profile?.subscriptionStatus === 'PENDING_PAYMENT' && validUntil != null && validUntil.getTime() <= Date.now());
  const needsPayment = profile?.approvalStatus === 'APPROVED' && !inEffect;

  return {
    inEffect,
    validUntil,
    daysRemaining,
    renewalDue,
    expired,
    needsPayment,
  };
}

export function formatSubscriptionEnd(d: Date): string {
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}