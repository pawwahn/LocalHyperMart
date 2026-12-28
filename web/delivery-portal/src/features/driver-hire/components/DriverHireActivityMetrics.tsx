import type { CSSProperties } from 'react';
import type { DriverHireActivityStats } from '../lib/driverHireActivityStats';

export type DriverHireActivityMetricsProps = {
  stats: DriverHireActivityStats;
  acceptCreditsBalance?: number;
  securityDepositBalance?: number;
  subscriptionModeEnabled?: boolean;
  displayRating?: number | null;
  lowCreditsFootnote?: string;
  /** Admin panel uses neutral wording (same numbers as driver app). */
  audience?: 'driver' | 'admin';
};

export function DriverHireActivityMetrics({
  stats,
  acceptCreditsBalance,
  securityDepositBalance,
  subscriptionModeEnabled,
  displayRating,
  lowCreditsFootnote,
  audience = 'driver',
}: DriverHireActivityMetricsProps) {
  const packMode = subscriptionModeEnabled !== true;
  const acceptedLabel = audience === 'admin' ? 'Accepted' : 'You accepted';
  const deposit =
    securityDepositBalance != null && Number.isFinite(securityDepositBalance)
      ? Math.max(0, securityDepositBalance)
      : null;

  return (
    <section style={styles.wrap} aria-label="Hire activity">
      <div style={styles.group}>
        <span style={styles.groupLabel}>Wallet & billing</span>
        <div style={styles.grid}>
          <Cell
            label="Accept credits"
            value={String(acceptCreditsBalance ?? 0)}
            hint={packMode ? '1 per trip accept' : 'When subscription is off'}
            emphasis={packMode}
          />
          {deposit != null ? (
            <Cell label="Security deposit" value={`₹${deposit.toFixed(0)}`} hint="Held on hub ledger" />
          ) : null}
        </div>
      </div>

      <div style={styles.group}>
        <span style={styles.groupLabel}>Trip invites</span>
        <div style={styles.grid}>
          <Cell label="Received" value={String(stats.invitesReceived)} />
          <Cell label={acceptedLabel} value={String(stats.invitesAccepted)} emphasis />
          <Cell label="Declined" value={String(stats.invitesRejected)} />
          <Cell label="Missed / lost" value={String(stats.invitesMissed)} />
          <Cell label="Open now" value={String(stats.invitesPending)} />
          <Cell
            label="Accept rate"
            value={stats.invitesReceived > 0 ? `${stats.inviteAcceptRatePercent}%` : '—'}
            hint="Accepted ÷ received"
          />
        </div>
      </div>

      <div style={styles.group}>
        <span style={styles.groupLabel}>Trips & reliability</span>
        <div style={styles.grid}>
          <Cell label="Completed" value={String(stats.tripsCompleted)} emphasis />
          <Cell label="Active" value={String(stats.tripsActive)} hint="Assigned or in progress" />
          <Cell
            label="Accepted but not attended"
            value={String(stats.tripsNoShow)}
            hint="Did not reach pickup"
          />
          {displayRating != null && displayRating > 0 ? (
            <Cell label="Your rating" value={displayRating.toFixed(1)} hint="From completed hires" />
          ) : null}
        </div>
      </div>

      {lowCreditsFootnote ? <p style={styles.foot}>{lowCreditsFootnote}</p> : null}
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
  foot: {
    margin: 0,
    fontSize: '0.72rem',
    color: 'var(--text-muted)',
    lineHeight: 1.35,
  },
};