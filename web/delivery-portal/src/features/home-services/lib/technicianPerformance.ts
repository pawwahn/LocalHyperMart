export type TechActivityKind =
  | 'RECEIVED'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'IGNORED'
  | 'MISSED'
  | 'EARNED'
  | 'NOT_ATTENDED';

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
  jobsNotAttended: number;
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

export type TechActivityOrderGroup = {
  orderNumber: string;
  detail?: string | null;
  events: TechStatsActivity[];
  latestAt: string;
  earnedAmount: number | null;
  outcome: 'earned' | 'active' | 'missed' | 'declined' | 'not_attended';
};

function outcomeFromEvents(events: TechStatsActivity[]): TechActivityOrderGroup['outcome'] {
  const kinds = new Set(events.map((e) => e.kind));
  if (kinds.has('EARNED')) return 'earned';
  if (kinds.has('NOT_ATTENDED')) return 'not_attended';
  if (kinds.has('MISSED') || kinds.has('IGNORED')) return 'missed';
  if (kinds.has('DECLINED')) return 'declined';
  return 'active';
}

export function groupActivityByOrder(activity: TechStatsActivity[]): TechActivityOrderGroup[] {
  const map = new Map<string, TechStatsActivity[]>();
  for (const row of activity) {
    const key = row.orderNumber || '—';
    const list = map.get(key);
    if (list) list.push(row);
    else map.set(key, [row]);
  }
  const groups: TechActivityOrderGroup[] = [];
  for (const [orderNumber, events] of map) {
    const sorted = [...events].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
    const earned = sorted.find((e) => e.kind === 'EARNED');
    const latestAt = sorted[sorted.length - 1]?.at ?? '';
    const detail = sorted.find((e) => e.detail)?.detail ?? null;
    let earnedAmount: number | null = null;
    if (earned) {
      const n = typeof earned.amount === 'string' ? Number(earned.amount) : earned.amount ?? 0;
      earnedAmount = Number.isFinite(n) ? n : null;
    }
    groups.push({
      orderNumber,
      detail,
      events: sorted,
      latestAt,
      earnedAmount,
      outcome: outcomeFromEvents(sorted),
    });
  }
  groups.sort((a, b) => new Date(b.latestAt).getTime() - new Date(a.latestAt).getTime());
  return groups;
}

export function orderOutcomeLabel(outcome: TechActivityOrderGroup['outcome']): string {
  switch (outcome) {
    case 'earned':
      return 'Completed';
    case 'missed':
      return 'Missed / expired';
    case 'not_attended':
      return 'Accepted · did not attend';
    case 'declined':
      return 'Declined';
    default:
      return 'In progress';
  }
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
    case 'NOT_ATTENDED':
      return 'Accepted · did not attend';
    default:
      return kind;
  }
}