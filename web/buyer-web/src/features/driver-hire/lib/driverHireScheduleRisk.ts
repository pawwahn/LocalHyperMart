import type { DriverHireTripType } from '@/features/driver-hire/lib/driverHireTripType';
import { hireDurationHours } from '@/features/driver-hire/lib/driverHireFareEstimate';

export type RouteAnchor = { lat: number; lng: number };

export type ScheduleRiskOpts = {
  avgSpeedKmh: number;
  bufferHours: number;
};

export type ScheduleRiskResult = {
  scheduleRiskWarning: boolean;
  scheduleRiskMessage: string | null;
  oneWayKm: number;
  suggestedMinHireHours: number | null;
  hireSpanHours: number | null;
};

/** Great-circle km (matches server haversine). */
export function oneWayKm(pickup: RouteAnchor, drop: RouteAnchor): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(drop.lat - pickup.lat);
  const dLng = toRad(drop.lng - pickup.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(pickup.lat)) * Math.cos(toRad(drop.lat)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(r * c * 10) / 10;
}

export function evaluateScheduleRisk(
  pickup: RouteAnchor | null,
  drop: RouteAnchor | null,
  tripType: DriverHireTripType,
  tripStartIso: string,
  hireEndIso: string,
  opts: ScheduleRiskOpts,
): ScheduleRiskResult | null {
  if (!pickup || !drop || !tripStartIso || !hireEndIso) return null;
  const km = oneWayKm(pickup, drop);
  const hireSpan = hireDurationHours(tripStartIso, hireEndIso);
  if (hireSpan == null) return null;
  const speed = opts.avgSpeedKmh > 0 ? opts.avgSpeedKmh : 65;
  const buffer = opts.bufferHours >= 0 ? opts.bufferHours : 3;
  const legs = tripType === 'ONE_WAY' ? 1 : 2;
  const driveHours = (km * legs) / speed;
  const suggestedMin = Math.round((driveHours + buffer) * 10) / 10;
  if (hireSpan >= suggestedMin) {
    return {
      scheduleRiskWarning: false,
      scheduleRiskMessage: null,
      oneWayKm: km,
      suggestedMinHireHours: suggestedMin,
      hireSpanHours: hireSpan,
    };
  }
  const message =
    `Your hire window (~${formatHours(hireSpan)}) is shorter than typical driving ` +
    `(~${formatHours(suggestedMin)} incl. ${formatHours(buffer)} buffer). ` +
    `Driver fare follows actual trip end — this schedule may not be achievable.`;
  return {
    scheduleRiskWarning: true,
    scheduleRiskMessage: message,
    oneWayKm: km,
    suggestedMinHireHours: suggestedMin,
    hireSpanHours: hireSpan,
  };
}

function formatHours(hours: number): string {
  if (hours < 1) {
    const m = Math.ceil(hours * 60);
    return m === 1 ? '1 min' : `${m} min`;
  }
  if (hours < 24) {
    const h = Math.round(hours * 10) / 10;
    return `${h % 1 === 0 ? h : h.toFixed(1)} hr`;
  }
  const days = Math.floor(hours / 24);
  const rem = hours - days * 24;
  const dayPart = days === 1 ? '1 day' : `${days} days`;
  if (rem <= 0.05) return dayPart;
  return `${dayPart} ${formatHours(rem)}`;
}