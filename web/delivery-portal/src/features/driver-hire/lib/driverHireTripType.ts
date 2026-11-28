export type DriverHireTripType = 'ONE_WAY' | 'ROUND_TRIP';

export function normalizeTripType(raw?: string | null): DriverHireTripType {
  return raw === 'ONE_WAY' ? 'ONE_WAY' : 'ROUND_TRIP';
}

export function tripTypeLabel(tripType: DriverHireTripType): string {
  return tripType === 'ONE_WAY' ? 'One side trip' : 'Round trip';
}

export function formatDriverHireRoute(
  pickup: string,
  drop: string,
  tripType: DriverHireTripType,
): string {
  const p = pickup.trim();
  const d = drop.trim();
  if (tripType === 'ROUND_TRIP' && p && d) {
    return `${p} → ${d} → ${p}`;
  }
  if (p && d) return `${p} → ${d}`;
  return p || d || '';
}

export function resolveRouteDisplay(order: {
  pickupText: string;
  dropText: string;
  routeDisplay?: string | null;
  tripType?: string | null;
}): string {
  if (order.routeDisplay?.trim()) return order.routeDisplay.trim();
  return formatDriverHireRoute(
    order.pickupText,
    order.dropText,
    normalizeTripType(order.tripType),
  );
}