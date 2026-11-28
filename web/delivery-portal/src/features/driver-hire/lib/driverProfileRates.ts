import type { DriverProfile } from '../api/driverHireDriverApi';

function readRate(raw: Record<string, unknown>, camel: string, snake: string): number {
  const v = raw[camel] ?? raw[snake];
  const n = typeof v === 'number' ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** Normalize profile rates from API (camelCase or legacy snake_case). */
export function normalizeDriverProfile(profile: DriverProfile): DriverProfile {
  const bag = profile as unknown as Record<string, unknown>;
  return {
    ...profile,
    ratePerDay: readRate(bag, 'ratePerDay', 'rate_per_day'),
    ratePerHour: readRate(bag, 'ratePerHour', 'rate_per_hour'),
    ratePer6Hours: readRate(bag, 'ratePer6Hours', 'rate_per_6_hours'),
    ratePer12Hours: readRate(bag, 'ratePer12Hours', 'rate_per_12_hours'),
    rateNightStayPerDay: readRate(bag, 'rateNightStayPerDay', 'rate_night_stay_per_day'),
    rateNightPerHour: readRate(bag, 'rateNightPerHour', 'rate_night_per_hour'),
    serviceCharge: readRate(bag, 'serviceCharge', 'service_charge'),
    haltingAvailable: bag.haltingAvailable === true || bag.halting_available === true,
  };
}

export function rateInputValue(amount: number | undefined): string {
  if (amount == null || !Number.isFinite(amount)) return '';
  return String(amount);
}