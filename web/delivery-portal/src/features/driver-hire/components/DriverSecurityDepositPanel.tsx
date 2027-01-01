import { useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Button, LoadingBlock } from '@/shared/ui';
import type { DriverSecurityLedgerRow } from '../api/driverHireDriverApi';
import { summarizeSecurityDepositLedger } from '../lib/securityDepositLedger';

type Props = {
  balance: number;
  required: number;
  penalty: number;
  rows: DriverSecurityLedgerRow[] | null;
  loading?: boolean;
  packMode?: boolean;
  online?: boolean;
  defaultCollapsed?: boolean;
  refundStatus?: string | null;
  refundRequestedAt?: string | null;
  refundRequestedAmount?: number | null;
  refundPenaltiesDeducted?: number | null;
  refundPenaltyTripCount?: number | null;
  refundBusy?: boolean;
  refundError?: string | null;
  onEnsureLedger?: () => void;
  onRequestRefund?: () => void;
  onAddSecurityDeposit?: () => void;
};

function labelForEntryType(entryType: string): string {
  switch (entryType) {
    case 'COLLECT_SUBSCRIPTION':
    case 'COLLECT_ACCEPT_TOPUP':
    case 'COLLECT_DEPOSIT_TOPUP':
      return 'Security top-up';
    case 'DEDUCT_NO_SHOW':
      return 'Accepted but not attended';
    case 'REFUND_PAYOUT':
      return 'Deposit refunded';
    default:
      return entryType.replaceAll('_', ' ');
  }
}

function rupee(n: number): string {
  return `₹${n.toLocaleString('en-IN')}`;
}

export function DriverNoShowPenaltyNotice({ penalty }: { penalty: number }) {
  if (penalty <= 0) return null;
  return (
    <p style={penaltyNoticeStyles.meta} role="note">
      Accepted but not attended — penalty per trip: {rupee(penalty)}
    </p>
  );
}

function RefundBreakdown({
  grossCollected,
  penaltiesDeducted,
  penaltyTripCount,
  netRefundable,
}: {
  grossCollected: number;
  penaltiesDeducted: number;
  penaltyTripCount: number;
  netRefundable: number;
}) {
  return (
    <dl style={styles.breakdown}>
      <div style={styles.breakdownRow}>
        <dt>Deposit collected</dt>
        <dd>{rupee(grossCollected)}</dd>
      </div>
      <div style={styles.breakdownRow}>
        <dt>Accepted-but-not-attended penalties</dt>
        <dd style={penaltiesDeducted > 0 ? styles.breakdownDeduct : undefined}>
          {penaltiesDeducted > 0
            ? `−${rupee(penaltiesDeducted)}${penaltyTripCount > 0 ? ` · ${penaltyTripCount} trip${penaltyTripCount === 1 ? '' : 's'}` : ''}`
            : 'None on your ledger'}
        </dd>
      </div>
      <div style={{ ...styles.breakdownRow, ...styles.breakdownNet }}>
        <dt>Net refund after review</dt>
        <dd>{rupee(netRefundable)}</dd>
      </div>
    </dl>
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
  defaultCollapsed = true,
  refundStatus,
  refundRequestedAt,
  refundRequestedAmount,
  refundPenaltiesDeducted,
  refundPenaltyTripCount,
  refundBusy,
  refundError,
  onEnsureLedger,
  onRequestRefund,
  onAddSecurityDeposit,
}: Props) {
  const topUpDue = Math.max(0, required - balance);
  const [expanded, setExpanded] = useState(!defaultCollapsed);
  const [showRefundConfirm, setShowRefundConfirm] = useState(false);
  const refundPending = (refundStatus ?? '').toUpperCase() === 'REQUESTED';

  const summary = useMemo(
    () => summarizeSecurityDepositLedger(rows, balance),
    [rows, balance],
  );

  const pendingNet = refundRequestedAmount ?? summary.netRefundable;
  const pendingPenalties = refundPenaltiesDeducted ?? summary.penaltiesDeducted;
  const pendingTrips = refundPenaltyTripCount ?? summary.penaltyTripCount;

  function toggleExpanded() {
    const next = !expanded;
    setExpanded(next);
    if (next) onEnsureLedger?.();
  }

  function openRefundConfirm() {
    onEnsureLedger?.();
    setShowRefundConfirm(true);
  }

  const collapsedHint =
    balance > 0
      ? refundPending
        ? `Refund requested · net ${rupee(pendingNet)}`
        : `Hold ${rupee(balance)} · net refund ${rupee(summary.netRefundable)}`
      : topUpDue > 0
        ? `Top-up ${rupee(topUpDue)} due`
        : 'Security deposit';

  return (
    <section style={styles.card} aria-label="Security deposit">
      <button type="button" style={styles.headerBtn} onClick={toggleExpanded} aria-expanded={expanded}>
        <div style={styles.headerText}>
          <span style={styles.title}>Refundable security deposit</span>
          <span style={styles.headerHint}>{collapsedHint}</span>
        </div>
        <span style={styles.chevron} aria-hidden>
          {expanded ? '▾' : '▸'}
        </span>
      </button>

      {!expanded && balance > 0 && !refundPending ? (
        <div style={styles.collapsedActions}>
          <Button size="sm" variant="ghost" disabled={online} onClick={openRefundConfirm}>
            Leave driver duty — request refund
          </Button>
          {online ? (
            <p style={styles.refundErr}>Go offline before requesting a deposit refund.</p>
          ) : null}
        </div>
      ) : null}

      {!expanded && showRefundConfirm && balance > 0 && !refundPending ? (
        <RefundConfirmBlock
          summary={summary}
          loading={loading}
          online={online}
          refundBusy={refundBusy}
          refundError={refundError}
          onCancel={() => setShowRefundConfirm(false)}
          onConfirm={() => onRequestRefund?.()}
        />
      ) : null}

      {expanded ? (
        <>
          <p style={styles.lead}>
            {packMode
              ? 'Held from your accept top-up. Accepted-but-not-attended penalties are deducted from this balance before any refund.'
              : 'Held from subscription. Accepted-but-not-attended penalties are deducted from this balance before any refund.'}
          </p>
          <div style={styles.metrics}>
            <div style={styles.metric}>
              <span style={styles.label}>Balance held</span>
              <strong style={styles.amount}>{rupee(balance)}</strong>
            </div>
            {required > 0 ? (
              <div style={styles.metric}>
                <span style={styles.label}>Required hold</span>
                <span style={styles.amountSm}>{rupee(required)}</span>
              </div>
            ) : null}
          </div>
          {topUpDue > 0 ? (
            <div style={styles.warnBlock}>
              <p style={styles.warn}>
                Your hold is {rupee(balance)} but {rupee(required)} is required — add {rupee(topUpDue)} before accepting
                trips.
              </p>
              {onAddSecurityDeposit ? (
                <Button size="sm" onClick={onAddSecurityDeposit}>
                  Add security deposit
                </Button>
              ) : null}
            </div>
          ) : null}
          <DriverNoShowPenaltyNotice penalty={penalty} />
          {balance > 0 ? (
            <div style={styles.refundBlock}>
              {refundPending ? (
                <>
                  <p style={styles.refundPending}>
                    Refund requested
                    {refundRequestedAt
                      ? ` · ${new Date(refundRequestedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
                      : ''}
                    . KoyaKart will pay the <strong>net amount</strong> after review — see your bank/UPI once processed.
                  </p>
                  <RefundBreakdown
                    grossCollected={summary.grossCollected}
                    penaltiesDeducted={pendingPenalties}
                    penaltyTripCount={pendingTrips}
                    netRefundable={pendingNet}
                  />
                </>
              ) : showRefundConfirm ? (
                <RefundConfirmBlock
                  summary={summary}
                  loading={loading}
                  online={online}
                  refundBusy={refundBusy}
                  refundError={refundError}
                  onCancel={() => setShowRefundConfirm(false)}
                  onConfirm={() => onRequestRefund?.()}
                />
              ) : (
                <Button size="sm" variant="ghost" disabled={online} onClick={openRefundConfirm}>
                  Leave driver duty — request deposit refund
                </Button>
              )}
              {!refundPending && !showRefundConfirm && online ? (
                <p style={styles.refundErr}>Go offline before requesting a deposit refund.</p>
              ) : null}
            </div>
          ) : null}
          {loading && !rows ? <LoadingBlock variant="panel" /> : null}
          {rows && rows.length > 0 ? (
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
                      {row.amount < 0 ? '−' : '+'}
                      {rupee(Math.abs(row.amount))}
                    </span>
                    <span style={styles.entryBal}>Bal {rupee(row.balanceAfter)}</span>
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
        </>
      ) : null}
    </section>
  );
}

function RefundConfirmBlock({
  summary,
  loading,
  online,
  refundBusy,
  refundError,
  onCancel,
  onConfirm,
}: {
  summary: ReturnType<typeof summarizeSecurityDepositLedger>;
  loading?: boolean;
  online?: boolean;
  refundBusy?: boolean;
  refundError?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div style={styles.refundConfirm}>
      <p style={styles.refundLead}>
        Confirm the <strong>net refund</strong> below. Finish any active trip and stay offline. After payout you can
        delete your account from <Link to="/account/privacy">Privacy &amp; account</Link> if you are leaving driver duty.
      </p>
      {loading && summary.grossCollected <= 0 && summary.penaltiesDeducted <= 0 ? (
        <p style={styles.meta}>Calculating from your ledger…</p>
      ) : (
        <RefundBreakdown
          grossCollected={summary.grossCollected}
          penaltiesDeducted={summary.penaltiesDeducted}
          penaltyTripCount={summary.penaltyTripCount}
          netRefundable={summary.netRefundable}
        />
      )}
      <p style={styles.refundFine}>
        The net amount matches your current held balance ({rupee(summary.netRefundable)}). Penalties were already taken
        from the deposit; we will not pay them back.
      </p>
      {refundError ? <p style={styles.refundErr}>{refundError}</p> : null}
      <div style={styles.refundActions}>
        <Button size="sm" disabled={refundBusy || online || summary.netRefundable <= 0} onClick={onConfirm}>
          {refundBusy ? 'Submitting…' : `Confirm refund request · ${rupee(summary.netRefundable)}`}
        </Button>
        <Button size="sm" variant="ghost" disabled={refundBusy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
      {online ? <p style={styles.refundErr}>Go offline before requesting a deposit refund.</p> : null}
    </div>
  );
}

const penaltyNoticeStyles: Record<string, CSSProperties> = {
  meta: { margin: 0, fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 650 },
};

const styles: Record<string, CSSProperties> = {
  card: {
    padding: '0.55rem 0.65rem',
    borderRadius: 14,
    border: '1px solid color-mix(in srgb, var(--accent) 18%, var(--border))',
    background: 'var(--bg-elevated)',
    display: 'grid',
    gap: '0.4rem',
    boxShadow: 'none',
  },
  headerBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.5rem',
    width: '100%',
    margin: 0,
    padding: '0.15rem 0',
    border: 'none',
    background: 'transparent',
    cursor: 'pointer',
    textAlign: 'left',
  },
  headerText: { display: 'grid', gap: 2, minWidth: 0 },
  title: { fontSize: '0.82rem', fontWeight: 900, letterSpacing: '-0.01em', color: 'var(--text)' },
  headerHint: { fontSize: '0.68rem', fontWeight: 650, color: 'var(--text-muted)', lineHeight: 1.3 },
  chevron: { fontSize: '0.75rem', color: 'var(--text-muted)', flexShrink: 0 },
  collapsedActions: { display: 'grid', gap: '0.25rem' },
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
  label: {
    fontWeight: 750,
    fontSize: '0.65rem',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    color: 'var(--text-muted)',
  },
  amount: { fontSize: '1.15rem', fontWeight: 950, fontVariantNumeric: 'tabular-nums' },
  amountSm: { fontSize: '0.95rem', fontWeight: 850, fontVariantNumeric: 'tabular-nums' },
  warnBlock: { display: 'grid', gap: '0.45rem' },
  warn: {
    margin: 0,
    fontSize: '0.72rem',
    fontWeight: 800,
    color: '#b71c1c',
    lineHeight: 1.35,
    padding: '0.5rem 0.6rem',
    borderRadius: 10,
    background: 'color-mix(in srgb, #ffebee 70%, var(--bg))',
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
  refundFine: { margin: 0, fontSize: '0.65rem', color: 'var(--text-muted)', lineHeight: 1.35, fontWeight: 600 },
  refundErr: { margin: 0, fontSize: '0.7rem', color: '#b71c1c', fontWeight: 750 },
  refundActions: { display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center' },
  breakdown: {
    margin: 0,
    padding: '0.45rem 0.55rem',
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'color-mix(in srgb, var(--border) 12%, var(--bg))',
    display: 'grid',
    gap: '0.35rem',
  },
  breakdownRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: '0.5rem',
    fontSize: '0.7rem',
    fontWeight: 650,
  },
  breakdownNet: {
    paddingTop: '0.25rem',
    borderTop: '1px dashed var(--border)',
    fontWeight: 800,
  },
  breakdownDeduct: { color: '#c62828', fontWeight: 800 },
};