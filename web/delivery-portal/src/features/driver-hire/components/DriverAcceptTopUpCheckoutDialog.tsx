import { useEffect, type CSSProperties } from 'react';
import { Button } from '@/shared/ui';

export type AcceptTopUpBreakdown = {
  planLabel: string;
  packAmount: number;
  acceptCredits: number;
  securityDepositTopUp: number;
  total: number;
};

type Props = {
  open: boolean;
  breakdown: AcceptTopUpBreakdown | null;
  busy?: boolean;
  onCancel: () => void;
  onPay: () => void | Promise<void>;
};

export function DriverAcceptTopUpCheckoutDialog({ open, breakdown, busy, onCancel, onPay }: Props) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onCancel();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open || !breakdown) return null;

  const fmt = (n: number) =>
    `₹${n.toLocaleString('en-IN', { maximumFractionDigits: n % 1 === 0 ? 0 : 2 })}`;

  return (
    <div style={styles.overlay} role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="checkout-title" style={styles.sheet}>
        <div style={styles.topShine} aria-hidden />
        <header style={styles.head}>
          <p style={styles.eyebrow}>Secure checkout</p>
          <h2 id="checkout-title" style={styles.title}>
            {breakdown.planLabel} top-up
          </h2>
          <p style={styles.sub}>
            Accept credits land on your wallet · Security deposit is held on your hub ledger
          </p>
        </header>

        <div style={styles.lines}>
          <Line label="Accept top-up pack" value={fmt(breakdown.packAmount)} detail={`${breakdown.acceptCredits} trip accepts`} />
          {breakdown.securityDepositTopUp > 0 ? (
            <Line
              label="Refundable security deposit"
              value={fmt(breakdown.securityDepositTopUp)}
              detail="Required hold top-up"
            />
          ) : null}
        </div>

        <div style={styles.totalRow}>
          <span style={styles.totalLabel}>You pay</span>
          <span style={styles.totalValue}>{fmt(breakdown.total)}</span>
        </div>

        <div style={styles.actions}>
          <Button variant="secondary" disabled={busy} onClick={onCancel}>
            Back
          </Button>
          <Button disabled={busy} onClick={() => void onPay()} style={styles.payBtn}>
            {busy ? 'Opening payment…' : `Pay ${fmt(breakdown.total)}`}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Line({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div style={styles.line}>
      <div>
        <span style={styles.lineLabel}>{label}</span>
        {detail ? <span style={styles.lineDetail}>{detail}</span> : null}
      </div>
      <span style={styles.lineValue}>{value}</span>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  overlay: {
    position: 'fixed',
    inset: 0,
    zIndex: 90,
    display: 'grid',
    alignItems: 'end',
    justifyItems: 'center',
    padding: '0.75rem',
    background: 'linear-gradient(180deg, rgba(15, 23, 42, 0.55), rgba(15, 23, 42, 0.72))',
    backdropFilter: 'blur(8px)',
  },
  sheet: {
    width: '100%',
    maxWidth: 420,
    padding: '1.1rem 1.05rem 1.15rem',
    borderRadius: '22px 22px 18px 18px',
    border: '1px solid color-mix(in srgb, var(--accent) 28%, var(--border))',
    background:
      'linear-gradient(165deg, color-mix(in srgb, #fff 92%, var(--accent) 8%), var(--bg-elevated) 42%, var(--bg-elevated))',
    boxShadow: '0 24px 60px rgba(15, 23, 42, 0.35), 0 0 0 1px rgba(255,255,255,0.4) inset',
    display: 'grid',
    gap: '0.65rem',
    position: 'relative',
    overflow: 'hidden',
  },
  topShine: {
    position: 'absolute',
    top: 0,
    left: '10%',
    right: '10%',
    height: 3,
    borderRadius: 999,
    background: 'linear-gradient(90deg, transparent, var(--accent), transparent)',
    opacity: 0.85,
  },
  head: { display: 'grid', gap: '0.2rem', zIndex: 1 },
  eyebrow: {
    margin: 0,
    fontSize: '0.62rem',
    fontWeight: 900,
    letterSpacing: '0.14em',
    textTransform: 'uppercase',
    color: 'var(--accent-hover)',
  },
  title: { margin: 0, fontSize: '1.2rem', fontWeight: 900, letterSpacing: '-0.02em' },
  sub: { margin: 0, fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600, lineHeight: 1.4 },
  lines: {
    display: 'grid',
    gap: '0.35rem',
    padding: '0.55rem 0.6rem',
    borderRadius: 14,
    background: 'color-mix(in srgb, var(--border) 20%, var(--bg))',
    border: '1px solid color-mix(in srgb, var(--border) 75%, transparent)',
  },
  line: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  lineLabel: { display: 'block', fontSize: '0.78rem', fontWeight: 800 },
  lineDetail: { display: 'block', fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 650, marginTop: 2 },
  lineValue: { fontSize: '0.88rem', fontWeight: 900, fontVariantNumeric: 'tabular-nums', color: 'var(--text)' },
  totalRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    padding: '0.55rem 0.15rem 0.1rem',
    borderTop: '1px dashed color-mix(in srgb, var(--accent) 35%, var(--border))',
  },
  totalLabel: { fontSize: '0.82rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em' },
  totalValue: { fontSize: '1.45rem', fontWeight: 950, color: 'var(--accent-hover)', fontVariantNumeric: 'tabular-nums' },
  actions: { display: 'grid', gridTemplateColumns: '1fr 1.35fr', gap: 8, marginTop: 4 },
  payBtn: {
    background: 'linear-gradient(135deg, var(--accent-hover), var(--accent))',
    boxShadow: '0 8px 22px color-mix(in srgb, var(--accent) 45%, transparent)',
  },
};