import type { CSSProperties } from 'react';
import type { DriverSecurityLedgerRow } from '../api/driverHireDriverApi';

type Props = {
  balance: number;
  required: number;
  penalty: number;
  rows: DriverSecurityLedgerRow[] | null;
  loading?: boolean;
};

function labelForEntryType(entryType: string): string {
  switch (entryType) {
    case 'COLLECT_SUBSCRIPTION':
      return 'Security top-up';
    case 'DEDUCT_NO_SHOW':
      return 'No-show deduction';
    default:
      return entryType.replaceAll('_', ' ');
  }
}

export function DriverSecurityDepositPanel({ balance, required, penalty, rows, loading }: Props) {
  const topUpDue = Math.max(0, required - balance);
  return (
    <section style={styles.card} aria-label="Security deposit">
      <h3 style={styles.title}>Refundable security deposit</h3>
      <p style={styles.lead}>
        Collected with subscription and held on your profile. No-show penalties are deducted from this balance.
      </p>
      <div style={styles.row}>
        <span style={styles.label}>Balance held</span>
        <strong style={styles.amount}>₹{balance.toLocaleString('en-IN')}</strong>
      </div>
      {required > 0 ? (
        <div style={styles.row}>
          <span style={styles.label}>Required hold</span>
          <span>₹{required.toLocaleString('en-IN')}</span>
        </div>
      ) : null}
      {topUpDue > 0 ? (
        <p style={styles.warn}>
          Top up ₹{topUpDue.toLocaleString('en-IN')} with your next subscription payment before accepting trips.
        </p>
      ) : null}
      {penalty > 0 ? (
        <p style={styles.meta}>No-show penalty per trip: ₹{penalty.toLocaleString('en-IN')}</p>
      ) : null}
      {loading ? <p style={styles.meta}>Loading ledger…</p> : null}
      {!loading && rows && rows.length > 0 ? (
        <ul style={styles.list}>
          {rows.map((row) => (
            <li key={row.id} style={styles.listItem}>
              <div>
                <strong style={styles.entryTitle}>{labelForEntryType(row.entryType)}</strong>
                {row.note ? <span style={styles.entryNote}> — {row.note}</span> : null}
              </div>
              <div style={styles.entryRight}>
                <span
                  style={{
                    ...styles.entryAmount,
                    color: row.amount < 0 ? '#c62828' : 'var(--accent-hover)',
                  }}
                >
                  {row.amount < 0 ? '−' : '+'}₹{Math.abs(row.amount).toLocaleString('en-IN')}
                </span>
                <span style={styles.entryBal}>Bal ₹{row.balanceAfter.toLocaleString('en-IN')}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {!loading && rows && rows.length === 0 ? (
        <p style={styles.meta}>No deposit movements yet — pay subscription to fund your security hold.</p>
      ) : null}
    </section>
  );
}

const styles: Record<string, CSSProperties> = {
  card: {
    padding: '0.85rem',
    borderRadius: 'var(--radius-lg)',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    display: 'grid',
    gap: '0.45rem',
  },
  title: { margin: 0, fontSize: '0.92rem', fontWeight: 800 },
  lead: { margin: 0, fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.4, fontWeight: 600 },
  row: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: '0.8rem' },
  label: { fontWeight: 700, color: 'var(--text-muted)' },
  amount: { fontSize: '1.1rem', fontVariantNumeric: 'tabular-nums' },
  warn: {
    margin: 0,
    fontSize: '0.72rem',
    fontWeight: 700,
    color: '#c62828',
    lineHeight: 1.35,
    padding: '0.45rem 0.55rem',
    borderRadius: 8,
    background: 'color-mix(in srgb, #ffebee 55%, var(--bg))',
  },
  meta: { margin: 0, fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 600 },
  list: { listStyle: 'none', margin: '0.35rem 0 0', padding: 0, display: 'grid', gap: 6 },
  listItem: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: 8,
    fontSize: '0.72rem',
    padding: '0.4rem 0',
    borderTop: '1px solid var(--border)',
  },
  entryTitle: { fontWeight: 800 },
  entryNote: { color: 'var(--text-muted)', fontWeight: 600 },
  entryRight: { textAlign: 'right', flexShrink: 0 },
  entryAmount: { display: 'block', fontWeight: 900, fontVariantNumeric: 'tabular-nums' },
  entryBal: { display: 'block', color: 'var(--text-muted)', fontWeight: 600, fontSize: '0.65rem' },
};