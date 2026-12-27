const IST = 'Asia/Kolkata';

/** YYYY-MM-DD in IST. */
export function istDateYmd(when: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: IST,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(when);
}

function istMinutesSinceMidnight(when: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(when);
  const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return hour * 60 + minute;
}

export function timeHmToMinutes(hm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h > 23 || min > 59) return null;
  return h * 60 + min;
}

export function minutesToTimeHm(total: number): string {
  const clamped = Math.max(0, Math.min(total, 23 * 60 + 59));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Earliest start HH:mm on `tripDateYmd` (today → now + lead, future days → none). */
export function minTripStartTimeHm(tripDateYmd: string, leadMinutes = 15): string {
  const today = istDateYmd();
  if (!tripDateYmd || tripDateYmd < today) return '23:59';
  if (tripDateYmd > today) return '';
  const earliest = istMinutesSinceMidnight(new Date()) + Math.max(0, leadMinutes);
  return minutesToTimeHm(earliest);
}

export function isHmBefore(a: string, b: string): boolean {
  const am = timeHmToMinutes(a);
  const bm = timeHmToMinutes(b);
  if (am == null || bm == null) return false;
  return am < bm;
}

export function isTripStartInPast(tripStartIso: string, leadMinutes = 15): boolean {
  if (!tripStartIso) return false;
  return new Date(tripStartIso).getTime() <= Date.now() + leadMinutes * 60_000;
}

export function isoFromLocalYmdHm(dateYmd: string, timeHm: string): string {
  return new Date(`${dateYmd}T${timeHm}:00`).toISOString();
}