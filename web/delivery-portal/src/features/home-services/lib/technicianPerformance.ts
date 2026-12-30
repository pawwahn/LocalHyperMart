export type TechActivityKind =
  | 'RECEIVED'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'IGNORED'
  | 'MISSED'
  | 'EARNED';

export type TechStatsActivity = {
  at: string;
  kind: TechActivityKind;
  orderNumber: string;
  detail?: string | null;
  amount?: number | string | null;
};

export type TechPerformanceStats = {
  from: string;
  to: string;
  invitesReceived: number;
  invitesAccepted: number;
  invitesDeclined: number;
  invitesIgnored: number;
  invitesMissed: number;
  invitesPending: number;
  inviteAcceptRatePercent: number;
  jobsCompleted: number;
  jobsActive: number;
  earningsInRange: number | string;
  earningsLifetime: number | string;
  activity: TechStatsActivity[];
};

const IST = 'Asia/Kolkata';

export function todayIstIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(new Date());
}

export function monthStartIstIso(iso: string): string {
  const [y, m] = iso.split('-');
  return `${y}-${m}-01`;
}

export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function formatIstDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    timeZone: IST,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatInr(amount: number | string | null | undefined): string {
  const n = typeof amount === 'string' ? Number(amount) : amount ?? 0;
  if (!Number.isFinite(n)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(n);
}

export function activityLabel(kind: TechActivityKind): string {
  switch (kind) {
    case 'RECEIVED':
      return 'Invite received';
    case 'ACCEPTED':
      return 'Accepted';
    case 'DECLINED':
      return 'Declined';
    case 'IGNORED':
      return 'Expired (ignored)';
    case 'MISSED':
      return 'Missed';
    case 'EARNED':
      return 'Job completed · earned';
    default:
      return kind;
  }
}