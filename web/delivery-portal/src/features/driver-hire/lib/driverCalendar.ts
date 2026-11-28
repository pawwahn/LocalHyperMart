const IST = 'Asia/Kolkata';

export function todayIstIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(new Date());
}

export function parseMonthFromIso(iso: string): { year: number; monthIndex: number } {
  const parts = iso.split('-');
  const year = Number(parts[0]) || new Date().getFullYear();
  const monthIndex = Math.max(0, Math.min(11, (Number(parts[1]) || 1) - 1));
  return { year, monthIndex };
}

/** Weekday 0=Sun … 6=Sat for YYYY-MM-DD (calendar grid). */
export function weekdayForIsoDate(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return 0;
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

export function monthLabel(year: number, monthIndex: number): string {
  return new Date(Date.UTC(year, monthIndex, 1)).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function compareIsoDate(a: string, b: string): number {
  return a.localeCompare(b);
}

/** Normalize API date (YYYY-MM-DD or ISO instant) to YYYY-MM-DD. */
export function normalizeBlockedDate(raw: string): string {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return s.slice(0, 10);
}