import type { DriverHireOrder } from '@/features/driver-hire/api/driverHireApi';

const ACTIVE_TRIP_STATUSES = new Set([
  'AWAITING_PAYMENT',
  'DRIVER_ACCEPTANCE_PENDING',
  'DRIVER_ASSIGNED',
  'TRIP_IN_PROGRESS',
]);

export function istDateFromIso(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

export function formatTripWhen(iso: string): string {
  const d = new Date(iso);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}

export function driverHireTripEndIso(order: {
  returnAt?: string | null;
  tripEndAt?: string | null;
}): string | null {
  const raw = order.returnAt ?? order.tripEndAt;
  return raw && String(raw).trim() ? raw : null;
}

export function formatDriverHireTripSchedule(order: {
  tripStartAt: string;
  returnAt?: string | null;
  tripEndAt?: string | null;
}): { start: string; end: string | null } {
  return {
    start: formatTripWhen(order.tripStartAt),
    end: (() => {
      const endIso = driverHireTripEndIso(order);
      return endIso ? formatTripWhen(endIso) : null;
    })(),
  };
}

export function isActiveDriverHireTrip(order: DriverHireOrder): boolean {
  return ACTIVE_TRIP_STATUSES.has(order.status);
}

export function partitionDriverHireTrips(orders: DriverHireOrder[], todayIst: string) {
  const active = orders.filter(isActiveDriverHireTrip);
  const byStart = (a: DriverHireOrder, b: DriverHireOrder) =>
  new Date(a.tripStartAt).getTime() - new Date(b.tripStartAt).getTime();

  const todayTrips = active.filter((o) => istDateFromIso(o.tripStartAt) === todayIst).sort(byStart);
  const upcomingTrips = active.filter((o) => istDateFromIso(o.tripStartAt) > todayIst).sort(byStart);

  return { todayTrips, upcomingTrips };
}