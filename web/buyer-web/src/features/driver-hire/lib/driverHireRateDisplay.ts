import type { DriverCard } from '@/features/driver-hire/api/driverHireApi';

export type DriverRateKey =
  | 'ratePerDay'
  | 'ratePer12Hours'
  | 'ratePer6Hours'
  | 'ratePerHour'
  | 'rateNightStayPerDay'
  | 'rateNightPerHour'
  | 'serviceCharge';

export type DriverRateRow = {
  key: DriverRateKey;
  label: string;
  shortLabel: string;
  amount: number;
};

const RATE_SLOTS: { key: DriverRateKey; label: string; shortLabel: string; detail?: string }[] = [
  { key: 'ratePerDay', label: 'Per day (24 hrs)', shortLabel: '24h' },
  { key: 'ratePer12Hours', label: '12 hours rate', shortLabel: '12h' },
  { key: 'ratePer6Hours', label: '6 hours rate', shortLabel: '6h' },
  { key: 'ratePerHour', label: 'Per hour rate', shortLabel: '/hr' },
  {
    key: 'rateNightStayPerDay',
    label: 'Night stay charges',
    shortLabel: 'Night',
    detail: '10 PM–6 AM next morning (per night)',
  },
  {
    key: 'rateNightPerHour',
    label: 'Night hour rate',
    shortLabel: 'N/hr',
    detail: '10 PM–6 AM, per hour',
  },
  { key: 'serviceCharge', label: 'Service charges', shortLabel: 'Fee' },
];

function readAmount(raw: Record<string, unknown>, key: DriverRateKey): number {
  const snake =
    key === 'ratePerDay'
      ? 'rate_per_day'
      : key === 'ratePerHour'
        ? 'rate_per_hour'
        : key === 'ratePer6Hours'
          ? 'rate_per_6_hours'
          : key === 'ratePer12Hours'
            ? 'rate_per_12_hours'
            : key === 'rateNightStayPerDay'
              ? 'rate_night_stay_per_day'
              : key === 'rateNightPerHour'
                ? 'rate_night_per_hour'
                : 'service_charge';
  const v = raw[key] ?? raw[snake];
  const n = typeof v === 'number' ? v : Number(v ?? 0);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function normalizeDriverCard(raw: DriverCard): DriverCard {
  const bag = raw as unknown as Record<string, unknown>;
  return {
    ...raw,
    ratePerDay: readAmount(bag, 'ratePerDay'),
    ratePer12Hours: readAmount(bag, 'ratePer12Hours'),
    ratePer6Hours: readAmount(bag, 'ratePer6Hours'),
    ratePerHour: readAmount(bag, 'ratePerHour'),
    rateNightStayPerDay: readAmount(bag, 'rateNightStayPerDay'),
    rateNightPerHour: readAmount(bag, 'rateNightPerHour'),
    serviceCharge: readAmount(bag, 'serviceCharge'),
    haltingAvailable: bag.haltingAvailable === true || bag.halting_available === true,
    phone: (bag.phone as string | undefined) ?? null,
    aadhaarLast4:
      (bag.aadhaarLast4 as string | undefined) ?? (bag.aadhaar_last4 as string | undefined) ?? null,
    drivingLicenseLast4:
      (bag.drivingLicenseLast4 as string | undefined) ??
      (bag.driving_license_last4 as string | undefined) ??
      null,
  };
}

/** All rate columns in display order (for aligned comparison across drivers). */
export const DRIVER_RATE_COLUMNS = RATE_SLOTS;

export function driverRateRows(driver: DriverCard): DriverRateRow[] {
  return driverRateSlots(driver).filter((row) => row.amount > 0);
}

/** Every column, including zeros — keeps rows aligned for side-by-side comparison. */
export function driverRateSlots(driver: DriverCard): DriverRateRow[] {
  const d = normalizeDriverCard(driver);
  return RATE_SLOTS.map((slot) => ({
    ...slot,
    amount: d[slot.key],
  }));
}

export function moneyInr(amount: number): string {
  return `₹${Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: amount % 1 === 0 ? 0 : 2 })}`;
}

export function moneyInrOrDash(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '—';
  return moneyInr(amount);
}