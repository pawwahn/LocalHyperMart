export function formatDriverTripWhen(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

export function driverTripEndIso(row: {
  returnAt?: string | null;
  tripEndAt?: string | null;
}): string | null {
  const raw = row.returnAt ?? row.tripEndAt;
  return raw && String(raw).trim() ? raw : null;
}