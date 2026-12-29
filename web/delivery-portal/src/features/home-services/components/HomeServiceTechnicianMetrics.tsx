import type { CSSProperties } from 'react';
import type { HomeServiceTechnicianStats } from '../lib/homeServiceTechnicianStats';

function money(n: number) {
  return `₹${Math.round(Number(n || 0))}`;
}

export function HomeServiceTechnicianMetrics({ stats }: { stats: HomeServiceTechnicianStats }) {
  return (
    <section style={styles.wrap} aria-label="Your activity">
      <div style={styles.group}>
        <span style={styles.groupLabel}>Earnings</span>
        <div style={styles.grid}>
          <Cell label="This month" value={money(stats.earningsThisMonth)} emphasis />
          <Cell label="Lifetime" value={money(stats.earningsLifetime)} hint="Net labour after commission" />
        </div>
      </div>

      <div style={styles.group}>
        <span style={styles.groupLabel}>Job invites</span>
        <div style={styles.grid}>
          <Cell label="Received" value={String(stats.invitesReceived)} />
          <Cell label="You accepted" value={String(stats.invitesAccepted)} emphasis />
          <Cell label="Declined" value={String(stats.invitesDeclined)} />
          <Cell label="Ignored" value={String(stats.invitesIgnored)} hint="Expired without answer" />
          <Cell label="Missed" value={String(stats.invitesMissed)} hint="Another helper took it" />
          <Cell label="Open now" value={String(stats.invitesPending)} />
          <Cell
            label="Accept rate"
            value={stats.invitesReceived > 0 ? `${stats.inviteAcceptRatePercent}%` : '—'}
            hint="Accepted ÷ received"
          />
        </div>
      </div>

      <div style={styles.group}>
        <span style={styles.groupLabel}>Jobs</span>
        <div style={styles.grid}>
          <Cell label="Completed" value={String(stats.jobsCompleted)} emphasis />
          <Cell label="Active" value={String(stats.jobsActive)} hint="Assigned or in progress" />
        </div>
      </div>
    </section>
  );
}

function Cell({
  label,
  value,
  hint,
  emphasis,
}: {
  label: string;
  value: string;
  hint?: string;
  emphasis?: boolean;
}) {
  return (
    <div style={emphasis ? styles.cellOn : styles.cell}>
      <span style={styles.cellLabel}>{label}</span>
      <span style={styles.cellValue}>{value}</span>
      {hint ? <span style={styles.cellHint}>{hint}</span> : null}
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  wrap: {
    display: 'grid',
    gap: '0.45rem',
    padding: '0.65rem 0.72rem',
    borderRadius: 18,
    border: '1px solid color-mix(in srgb, var(--accent) 24%, var(--border))',
    background:
      'linear-gradient(145deg, color-mix(in srgb, var(--accent) 8%, var(--bg-elevated)), var(--bg-elevated) 62%)',
    boxShadow: '0 14px 36px color-mix(in srgb, var(--text) 7%, transparent)',
    marginBottom: '0.5rem',
  },
  group: { display: 'grid', gap: '0.28rem' },
  groupLabel: {
    fontSize: '0.58rem',
    fontWeight: 850,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(5.25rem, 1fr))',
    gap: '0.35rem',
  },
  cell: {
    display: 'grid',
    gap: '0.06rem',
    padding: '0.32rem 0.38rem',
    borderRadius: 9,
    background: 'var(--bg-elevated)',
    border: '1px solid color-mix(in srgb, var(--border) 85%, transparent)',
    minWidth: 0,
  },
  cellOn: {
    display: 'grid',
    gap: '0.06rem',
    padding: '0.32rem 0.38rem',
    borderRadius: 9,
    background: 'color-mix(in srgb, var(--accent) 12%, var(--bg-elevated))',
    border: '1px solid color-mix(in srgb, var(--accent) 32%, transparent)',
    minWidth: 0,
  },
  cellLabel: {
    fontSize: '0.54rem',
    fontWeight: 800,
    letterSpacing: '0.03em',
    textTransform: 'uppercase',
    color: 'var(--text-muted)',
    lineHeight: 1.15,
  },
  cellValue: {
    fontSize: '1.02rem',
    fontWeight: 900,
    color: 'var(--text)',
    lineHeight: 1.1,
  },
  cellHint: {
    fontSize: '0.55rem',
    fontWeight: 650,
    color: 'var(--text-muted)',
    lineHeight: 1.15,
  },
};