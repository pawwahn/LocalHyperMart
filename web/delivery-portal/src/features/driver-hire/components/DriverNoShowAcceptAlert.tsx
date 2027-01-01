import { useEffect, type CSSProperties } from 'react';
import { Button } from '@/shared/ui';

type Props = {
  open: boolean;
  orderNumber: string;
  penaltyAmount: number;
  graceMinutes: number;
  securityDepositBalance: number;
  securityDepositRequired: number;
  onCancel: () => void;
  onAccept: () => void | Promise<void>;
  onAddSecurityDeposit?: () => void;
};

export function DriverNoShowAcceptAlert({
  open,
  orderNumber,
  penaltyAmount,
  graceMinutes,
  securityDepositBalance,
  securityDepositRequired,
  onCancel,
  onAccept,
  onAddSecurityDeposit,
}: Props) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCancel();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  const penaltyText =
    penaltyAmount > 0
      ? `₹${penaltyAmount.toLocaleString('en-IN', { maximumFractionDigits: penaltyAmount % 1 === 0 ? 0 : 2 })}`
      : '—';
  const topUpDue = Math.max(0, securityDepositRequired - securityDepositBalance);
  const penaltyOk = penaltyAmount <= 0 || securityDepositBalance >= penaltyAmount;
  const depositOk = securityDepositRequired <= 0 || topUpDue <= 0;
  const canAccept = penaltyOk && depositOk;

  return (
    <div style={styles.overlay} role="presentation">
      <div role="alertdialog" aria-modal="true" aria-labelledby="noshow-title" style={styles.dialog}>
        <p style={styles.eyebrow}>Before you accept — {orderNumber}</p>
        <h2 id="noshow-title" style={styles.title}>
          Duty & accepted-but-not-attended penalty
        </h2>
        <p style={styles.lead}>
          You agreed to be available on this date when you accepted the invite. If you do not reach the customer and
          start the trip (OTP) within <strong>{graceMinutes} minutes</strong> of the scheduled start, it is treated as{' '}
          <strong>accepted but not attended</strong>.
        </p>
        <div style={styles.feeBox}>
          <span style={styles.feeLabel}>Penalty if not attended</span>
          <span style={styles.feeAmount}>{penaltyText}</span>
        </div>
        <p style={styles.note}>
          Deducted from your refundable security deposit (balance ₹
          {securityDepositBalance.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          {securityDepositRequired > 0
            ? ` · required hold ₹${securityDepositRequired.toLocaleString('en-IN')}`
            : ''}
          ). You get push reminders before trip time, at start, and before this is recorded.
        </p>
        {!canAccept ? (
          <p style={styles.blocked}>
            {topUpDue > 0
              ? `Add ₹${topUpDue.toLocaleString('en-IN')} to your security deposit before accepting.`
              : `Deposit balance must cover the ₹${penaltyAmount.toLocaleString('en-IN')} penalty.`}
          </p>
        ) : null}
        <div style={styles.actions}>
          <Button variant="secondary" onClick={onCancel}>
            Not now
          </Button>
          {topUpDue > 0 && onAddSecurityDeposit ? (
            <Button onClick={onAddSecurityDeposit}>Add security deposit</Button>
          ) : (
            <Button disabled={!canAccept} onClick={() => void onAccept()}>
              Accept trip
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  overlay: {
    position: 'fixed',
    inset: 0,
    zIndex: 85,
    display: 'grid',
    placeItems: 'center',
    padding: '1rem',
    background: 'rgba(15, 23, 42, 0.5)',
    backdropFilter: 'blur(4px)',
  },
  dialog: {
    width: '100%',
    maxWidth: 400,
    padding: '1rem 1rem 1.1rem',
    borderRadius: 'var(--radius-xl)',
    border: '1px solid color-mix(in srgb, #c62828 25%, var(--border))',
    background: 'var(--bg-elevated)',
    boxShadow: 'var(--shadow-card)',
    display: 'grid',
    gap: '0.55rem',
  },
  eyebrow: { margin: 0, fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)' },
  title: { margin: 0, fontSize: '1.05rem', fontWeight: 800, lineHeight: 1.25 },
  lead: { margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.45, fontWeight: 600 },
  feeBox: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.5rem',
    padding: '0.65rem 0.75rem',
    borderRadius: 12,
    background: 'color-mix(in srgb, #ffebee 50%, var(--bg))',
    border: '1px solid color-mix(in srgb, #e57373 35%, var(--border))',
  },
  feeLabel: { fontSize: '0.8rem', fontWeight: 800 },
  feeAmount: { fontSize: '1.35rem', fontWeight: 900, color: '#c62828', fontVariantNumeric: 'tabular-nums' },
  note: { margin: 0, fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.35, fontWeight: 600 },
  blocked: {
    margin: 0,
    fontSize: '0.72rem',
    fontWeight: 800,
    color: '#c62828',
    lineHeight: 1.35,
    padding: '0.45rem 0.55rem',
    borderRadius: 8,
    background: 'color-mix(in srgb, #ffebee 55%, var(--bg))',
  },
  actions: { display: 'flex', gap: 8, marginTop: 4 },
};