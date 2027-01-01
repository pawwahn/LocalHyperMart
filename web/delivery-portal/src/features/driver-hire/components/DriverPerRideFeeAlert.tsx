import { useEffect, type CSSProperties } from 'react';
import { Button } from '@/shared/ui';

type Props = {
  open: boolean;
  perTripFee: number;
  packMode?: boolean;
  planLabel: string;
  securityDepositRequired: number;
  securityDepositTopUp: number;
  noShowPenalty: number;
  securityDepositOnly?: boolean;
  onOk: () => void | Promise<void>;
};

/** Driver must acknowledge per-ride town fee before subscription checkout. */
export function DriverPerRideFeeAlert({
  open,
  perTripFee,
  packMode,
  planLabel,
  securityDepositRequired,
  securityDepositTopUp,
  noShowPenalty,
  securityDepositOnly,
  onOk,
}: Props) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Enter') onOk();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onOk]);

  if (!open) return null;

  const feeText =
    perTripFee > 0 ? `₹${perTripFee.toLocaleString('en-IN', { maximumFractionDigits: perTripFee % 1 === 0 ? 0 : 2 })}` : '—';

  return (
    <div style={styles.overlay} role="presentation">
      <div role="alertdialog" aria-modal="true" aria-labelledby="per-ride-title" style={styles.dialog}>
        <p style={styles.eyebrow}>
          {securityDepositOnly
            ? 'Before you pay — security deposit'
            : `Before you pay — ${planLabel} ${packMode ? 'top-up' : 'plan'}`}
        </p>
        <h2 id="per-ride-title" style={styles.title}>
          {securityDepositOnly
            ? 'Refundable security deposit'
            : packMode && perTripFee <= 0
              ? 'Top-up & security hold'
              : 'Per-ride charge in your town'}
        </h2>
        {securityDepositOnly ? (
          <p style={styles.lead}>
            Pay the shortfall to restore your required hold. You must meet the refundable deposit before accepting new
            trip invites.
          </p>
        ) : packMode && perTripFee <= 0 ? (
          <p style={styles.lead}>
            Your town uses <strong>accept top-up packs</strong> only — no monthly subscription and no per-ride platform
            fee. This payment covers your pack plus any security deposit top-up due.
          </p>
        ) : (
          <p style={styles.lead}>
            After a customer gives you the <strong>OTP</strong> and the trip starts, KoyaKart bills you this amount for
            that ride (separate from your subscription).
          </p>
        )}
        {perTripFee > 0 ? (
          <>
            <div style={styles.feeBox}>
              <span style={styles.feeLabel}>Per ride (town)</span>
              <span style={styles.feeAmount}>{feeText}</span>
            </div>
            <p style={styles.note}>This amount is set by your town admin.</p>
          </>
        ) : !packMode ? (
          <p style={styles.note}>Your town admin may set this fee — ask them if you are unsure.</p>
        ) : null}
        {securityDepositRequired > 0 ? (
          <div style={styles.feeBox}>
            <span style={styles.feeLabel}>Refundable security</span>
            <span style={styles.feeAmount}>
              {securityDepositTopUp > 0
                ? `+₹${securityDepositTopUp.toLocaleString('en-IN')} now`
                : `₹${securityDepositRequired.toLocaleString('en-IN')} held`}
            </span>
          </div>
        ) : null}
        {noShowPenalty > 0 ? (
          <p style={styles.note}>
            If you accept a trip but do not attend, up to{' '}
            <strong>₹{noShowPenalty.toLocaleString('en-IN')}</strong> is deducted from this security deposit.
          </p>
        ) : null}
        <p style={styles.disclaimer}>
          KoyaKart is not responsible for assured rides. This is only a platform to connect car owners and drivers.
        </p>
        <p style={styles.okHint}>
          Tap <strong>OK, I understand</strong> to continue to payment.
        </p>
        <Button fullWidth size="lg" onClick={() => void onOk()}>
          OK, I understand
        </Button>
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  overlay: {
    position: 'fixed',
    inset: 0,
    zIndex: 80,
    display: 'grid',
    placeItems: 'center',
    padding: '1rem',
    background: 'rgba(15, 23, 42, 0.45)',
    backdropFilter: 'blur(4px)',
  },
  dialog: {
    width: '100%',
    maxWidth: 380,
    padding: '1rem 1rem 1.1rem',
    borderRadius: 'var(--radius-xl)',
    border: '1px solid color-mix(in srgb, var(--accent) 30%, var(--border))',
    background: 'var(--bg-elevated)',
    boxShadow: 'var(--shadow-card)',
    display: 'grid',
    gap: '0.55rem',
  },
  eyebrow: {
    margin: 0,
    fontSize: '0.72rem',
    fontWeight: 800,
    color: 'var(--accent-hover)',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  title: { margin: 0, fontSize: '1.05rem', fontWeight: 800, lineHeight: 1.25 },
  lead: { margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.45, fontWeight: 600 },
  feeBox: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.5rem',
    padding: '0.65rem 0.75rem',
    borderRadius: 12,
    background: 'color-mix(in srgb, var(--accent) 8%, var(--bg))',
    border: '1px solid color-mix(in srgb, var(--accent) 25%, var(--border))',
  },
  feeLabel: { fontSize: '0.8rem', fontWeight: 800 },
  feeAmount: { fontSize: '1.35rem', fontWeight: 900, color: 'var(--accent-hover)', fontVariantNumeric: 'tabular-nums' },
  note: { margin: 0, fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.35, fontWeight: 600 },
  disclaimer: {
    margin: 0,
    fontSize: '0.72rem',
    color: 'color-mix(in srgb, #c62828 78%, var(--text))',
    lineHeight: 1.4,
    fontWeight: 600,
    padding: '0.5rem 0.6rem',
    borderRadius: 10,
    border: '1px solid color-mix(in srgb, #e57373 45%, var(--border))',
    background: 'color-mix(in srgb, #ffebee 65%, var(--bg))',
  },
  okHint: { margin: '0.15rem 0 0', fontSize: '0.76rem', color: 'var(--text)', lineHeight: 1.4, fontWeight: 700 },
};