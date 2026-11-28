import type { DriverCard } from '@/features/driver-hire/api/driverHireApi';
import { normalizeDriverCard } from '@/features/driver-hire/lib/driverHireRateDisplay';

export function hireDurationHours(startIso: string, endIso: string): number | null {
  const start = new Date(startIso).getTime();
  const end = new Date(endIso).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  return (end - start) / 3_600_000;
}

/** Calendar nights between trip date and return date (return strictly after trip). */
export function hireOvernightNights(tripDate: string, returnDate: string): number {
  if (!tripDate || !returnDate || returnDate <= tripDate) return 0;
  const start = new Date(`${tripDate}T12:00:00`).getTime();
  const end = new Date(`${returnDate}T12:00:00`).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
  return Math.max(0, Math.round((end - start) / 86_400_000));
}

export function formatHireDuration(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return '';
  if (hours < 24) {
    const h = Math.ceil(hours);
    return h === 1 ? '1 hr' : `${h} hrs`;
  }
  const days = Math.floor(hours / 24);
  const rem = Math.ceil(hours - days * 24);
  const dayPart = days === 1 ? '1 day' : `${days} days`;
  if (rem <= 0) return dayPart;
  const hrPart = rem === 1 ? '1 hr' : `${rem} hrs`;
  return `${dayPart} ${hrPart}`;
}

function shortHireRate(d: DriverCard, hours: number): number {
  const card = normalizeDriverCard(d);
  const options: number[] = [];
  if (hours <= 6 && card.ratePer6Hours > 0) options.push(card.ratePer6Hours);
  if (hours <= 12 && card.ratePer12Hours > 0) options.push(card.ratePer12Hours);
  if (hours <= 24 && card.ratePerDay > 0) options.push(card.ratePerDay);
  if (card.ratePerHour > 0) options.push(Math.ceil(hours) * card.ratePerHour);
  if (options.length === 0) return 0;
  return Math.min(...options);
}

export type DriverHireFareEstimateOpts = {
  /** Buyer needs driver to halt overnight (return on a later date). */
  halting?: boolean;
  /** Count of calendar nights between trip and return date. */
  overnightNights?: number;
};

/** Indicative driver fare from trip start to return; adds night stay when halting applies. */
export function estimateDriverHireFare(
  driver: DriverCard,
  startIso: string,
  endIso: string,
  opts?: DriverHireFareEstimateOpts,
): number | null {
  const hours = hireDurationHours(startIso, endIso);
  if (hours == null) return null;
  const card = normalizeDriverCard(driver);
  let base = 0;
  if (hours > 24 && card.ratePerDay > 0) {
    const fullDays = Math.floor(hours / 24);
    const rem = hours - fullDays * 24;
    base = fullDays * card.ratePerDay;
    if (rem > 0) base += shortHireRate(card, rem);
  } else {
    base = shortHireRate(card, hours);
  }
  if (base <= 0) return null;
  const nights = opts?.overnightNights ?? 0;
  if (opts?.halting && nights > 0 && card.rateNightStayPerDay > 0) {
    base += nights * card.rateNightStayPerDay;
  }
  if (card.serviceCharge > 0) base += card.serviceCharge;
  return Math.round(base * 100) / 100;
}