import type { CSSProperties } from 'react';
import { Button } from '@/shared/ui';

type Props = {
  open: boolean;
  busy: boolean;
  topUpDue: number;
  balance: number;
  required: number;
  penalty: number;
  onCancel: () => void;
  onPay: () => void;
};

export function DriverSecurityDepositTopUpDialog({
  open,
  busy,
  topUpDue,
  balance,
  required,
  penalty,
  onCancel,
  onPay,
}: Props) {
  if (!open || topUpDue <= 0) return null;

  return (
    <div style={styles.overlay} role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="deposit-checkout-title" style={styles.dialog}>
        <h2 id="deposit-checkout-title" style={styles.title}>
          Add security deposit
        </h2>
        <p style={styles.lead}>
          Your hold is below the required ₹{required.toLocaleString('en-IN')} (balance ₹
          {balance.toLocaleString('en-IN')}). Pay ₹{topUpDue.toLocaleString('en-IN')} now to accept trip invites again.
        </p>
        {penalty > 0 ? (
          <p style={styles.note}>
            Accepted-but-not-attended trips deduct ₹{penalty.toLocaleString('en-IN')} from this deposit.
          </p>
        ) : null}
        <div style={styles.totalRow}>
          <span>Pay now</span>
          <strong>₹{topUpDue.toLocaleString('en-IN')}</strong>
        </div>
        <div style={styles.actions}>
          <Button variant="secondary" disabled={busy} onClick={onCancel}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={onPay}>
            {busy ? 'Processing…' : 'Pay with Razorpay'}
          </Button>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  overlay: {
    position: 'fixed',
    inset: 0,
    zIndex: 90,
    display: 'grid',
    placeItems: 'center',
    padding: '1rem',
    background: 'rgba(15, 23, 42, 0.5)',
    backdropFilter: 'blur(4px)',
  },
  dialog: {
    width: '100%',
    maxWidth: 400,
    padding: '1rem',
    borderRadius: 'var(--radius-xl)',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    boxShadow: 'var(--shadow-card)',
    display: 'grid',
    gap: '0.55rem',
  },
  title: { margin: 0, fontSize: '1.05rem', fontWeight: 800 },
  lead: { margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.45, fontWeight: 600 },
  note: { margin: 0, fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.35 },
  totalRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '0.65rem 0.75rem',
    borderRadius: 12,
    background: 'color-mix(in srgb, var(--accent) 10%, var(--bg))',
    fontWeight: 800,
  },
  actions: { display: 'flex', gap: 8, marginTop: 4 },
};