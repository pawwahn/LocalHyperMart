import { useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/shared/ui';
import type { DriverSecurityLedgerRow } from '../api/driverHireDriverApi';

type Props = {
  balance: number;
  required: number;
  penalty: number;
  rows: DriverSecurityLedgerRow[] | null;
  loading?: boolean;
  packMode?: boolean;
  online?: boolean;
  refundStatus?: string | null;
  refundRequestedAt?: string | null;
  refundBusy?: boolean;
  refundError?: string | null;
  onRequestRefund?: () => void;
};

function labelForEntryType(entryType: string): string {
  switch (entryType) {
    case 'COLLECT_SUBSCRIPTION':
    case 'COLLECT_ACCEPT_TOPUP':
      return 'Security top-up';
    case 'DEDUCT_NO_SHOW':
      return 'Accepted but not attended';
    case 'REFUND_PAYOUT':
      return 'Deposit refunded';
    default:
      return entryType.replaceAll('_', ' ');
  }
}

export function DriverNoShowPenaltyNotice({ penalty }: { penalty: number }) {
  if (penalty <= 0) return null;
  return (
    <p style={penaltyNoticeStyles.meta} role="note">
      Accepted but not attended — penalty per trip: ₹{penalty.toLocaleString('en-IN')}
    </p>
  );
}

export function DriverSecurityDepositPanel({
  balance,
  required,
  penalty,
  rows,
  loading,
  packMode,
  online,
  refundStatus,
  refundRequestedAt,
  refundBusy,
  refundError,
  onRequestRefund,
}: Props) {
  const topUpDue = Math.max(0, required - balance);
  const [showRefundConfirm, setShowRefundConfirm] = useState(false);
  const refundPending = (refundStatus ?? '').toUpperCase() === 'REQUESTED';
  return (
    <section style={styles.card} aria-label="Security deposit">
      <h3 style={styles.title}>Refundable security deposit</h3>
      <p style={styles.lead}>
        {packMode
          ? 'Collected with your accept top-up and held on your profile. Accepted-but-not-attended penalties are deducted from this balance.'
          : 'Collected with subscription and held on your profile. Accepted-but-not-attended penalties are deducted from this balance.'}
      </p>
      <div style={styles.metrics}>
        <div style={styles.metric}>
          <span style={styles.label}>Balance held</span>
          <strong style={styles.amount}>₹{balance.toLocaleString('en-IN')}</strong>
        </div>
        {required > 0 ? (
          <div style={styles.metric}>
            <span style={styles.label}>Required hold</span>
            <span style={styles.amountSm}>₹{required.toLocaleString('en-IN')}</span>
          </div>
        ) : null}
      </div>
      {topUpDue > 0 ? (
        <p style={styles.warn}>
          Top up ₹{topUpDue.toLocaleString('en-IN')} with your next{' '}
          {packMode ? 'accept top-up payment' : 'subscription payment'} before accepting trips.
        </p>
      ) : null}
      <DriverNoShowPenaltyNotice penalty={penalty} />
      {balance > 0 ? (
        <div style={styles.refundBlock}>
          {refundPending ? (
            <p style={styles.refundPending}>
              Refund requested
              {refundRequestedAt
                ? ` · ${new Date(refundRequestedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
                : ''}
              . KoyaKart will pay your deposit after review — you will see it on your bank/UPI once processed.
            </p>
          ) : showRefundConfirm ? (
            <div style={styles.refundConfirm}>
              <p style={styles.refundLead}>
                Request refund of your held deposit (go offline, finish any active trip first). After payout you can
                delete your account from{' '}
                <Link to="/account/privacy">Privacy &amp; account</Link> if you are leaving driver duty.
              </p>
              {refundError ? <p style={styles.refundErr}>{refundError}</p> : null}
              <div style={styles.refundActions}>
                <Button size="sm" disabled={refundBusy || online} onClick={() => onRequestRefund?.()}>
                  {refundBusy ? 'Submitting…' : 'Confirm refund request'}
                </Button>
                <Button size="sm" variant="ghost" disabled={refundBusy} onClick={() => setShowRefundConfirm(false)}>
                  Cancel
                </Button>
              </div>
              {online ? (
                <p style={styles.refundErr}>Go offline before requesting a deposit refund.</p>
              ) : null}
            </motion.div>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setShowRefundConfirm(true)}>
              Leave driver duty — request deposit refund
            </Button>
          )}
        </div>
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
        <p style={styles.meta}>
          No deposit movements yet —{' '}
          {packMode ? 'pay an accept top-up plan to fund your security hold.' : 'pay subscription to fund your security hold.'}
        </p>
      ) : null}
    </section>
  );
}

const penaltyNoticeStyles: Record<string, CSSProperties> = {
  meta: { margin: 0, fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 650 },
};

const styles: Record<string, CSSProperties> = {
  card: {
    padding: '0.95rem',
    borderRadius: 18,
    border: '1px solid color-mix(in srgb, var(--accent) 18%, var(--border))',
    background:
      'linear-gradient(160deg, color-mix(in srgb, #fff 88%, var(--accent) 12%), var(--bg-elevated) 55%)',
    display: 'grid',
    gap: '0.5rem',
    boxShadow: '0 12px 32px color-mix(in srgb, var(--text) 8%, transparent)',
  },
  title: { margin: 0, fontSize: '0.95rem', fontWeight: 900, letterSpacing: '-0.01em' },
  lead: { margin: 0, fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.45, fontWeight: 600 },
  metrics: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem' },
  metric: {
    padding: '0.45rem 0.55rem',
    borderRadius: 12,
    background: 'color-mix(in srgb, var(--border) 18%, var(--bg))',
    border: '1px solid color-mix(in srgb, var(--border) 70%, transparent)',
    display: 'grid',
    gap: 4,
  },
  label: { fontWeight: 750, fontSize: '0.65rem', textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)' },
  amount: { fontSize: '1.15rem', fontWeight: 950, fontVariantNumeric: 'tabular-nums' },
  amountSm: { fontSize: '0.95rem', fontWeight: 850, fontVariantNumeric: 'tabular-nums' },
  warn: {
    margin: 0,
    fontSize: '0.72rem',
    fontWeight: 800,
    color: '#b71c1c',
    lineHeight: 1.35,
    padding: '0.5rem 0.6rem',
    borderRadius: 10,
    background: 'linear-gradient(90deg, color-mix(in srgb, #ffebee 70%, var(--bg)), var(--bg))',
    border: '1px solid color-mix(in srgb, #ef9a9a 45%, var(--border))',
  },
  meta: { margin: 0, fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 650 },
  list: { listStyle: 'none', margin: '0.35rem 0 0', padding: 0, display: 'grid', gap: 6 },
  listItem: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: 8,
    fontSize: '0.72rem',
    padding: '0.45rem 0',
    borderTop: '1px solid var(--border)',
  },
  entryTitle: { fontWeight: 800 },
  entryNote: { color: 'var(--text-muted)', fontWeight: 600 },
  entryRight: { textAlign: 'right', flexShrink: 0 },
  entryAmount: { display: 'block', fontWeight: 900, fontVariantNumeric: 'tabular-nums' },
  entryBal: { display: 'block', color: 'var(--text-muted)', fontWeight: 600, fontSize: '0.65rem' },
  refundBlock: { display: 'grid', gap: '0.35rem' },
  refundPending: {
    margin: 0,
    fontSize: '0.72rem',
    fontWeight: 700,
    color: 'var(--accent-hover)',
    lineHeight: 1.35,
    padding: '0.45rem 0.55rem',
    borderRadius: 10,
    background: 'color-mix(in srgb, var(--accent-soft) 80%, var(--bg))',
    border: '1px solid color-mix(in srgb, var(--accent) 25%, var(--border))',
  },
  refundConfirm: { display: 'grid', gap: '0.35rem' },
  refundLead: { margin: 0, fontSize: '0.7rem', color: 'var(--text-muted)', lineHeight: 1.4, fontWeight: 600 },
  refundErr: { margin: 0, fontSize: '0.7rem', color: '#b71c1c', fontWeight: 750 },
  refundActions: { display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' },
};