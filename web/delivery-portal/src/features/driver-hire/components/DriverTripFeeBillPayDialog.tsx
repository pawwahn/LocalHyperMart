import { useEffect, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import type { DriverTripFeeBill } from '../api/driverHireDriverApi';
import { formatRupee } from '../lib/driverMoney';

type Props = {
  open: boolean;
  bill: DriverTripFeeBill | null;
  busy?: boolean;
  error?: string | null;
  onSubmit: (input: { payoutMethod: string; transactionReference: string; transactionNotes?: string }) => void;
  onClose: () => void;
};

const METHODS = [
  { id: 'UPI', label: 'UPI' },
  { id: 'BANK_TRANSFER', label: 'Bank transfer' },
  { id: 'CASH', label: 'Cash' },
  { id: 'CHEQUE', label: 'Cheque' },
] as const;

function formatPeriod(start?: string | null, end?: string | null): string {
  if (!start) return '';
  const fmt = (iso: string) =>
    new Date(`${iso}T12:00:00`).toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
    });
  if (!end || end === start) return fmt(start);
  return `${fmt(start)} – ${fmt(end)}`;
}

export function DriverTripFeeBillPayDialog({ open, bill, busy, error, onSubmit, onClose }: Props) {
  const [method, setMethod] = useState<string>('UPI');
  const [ref, setRef] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open) return;
    const rejected = Boolean(bill?.vendorPaymentRejectedAt);
    if (rejected && bill?.vendorPaymentMethod) {
      setMethod(bill.vendorPaymentMethod.toUpperCase() === 'BANK' ? 'BANK_TRANSFER' : bill.vendorPaymentMethod);
      setRef(bill.vendorPaymentReference ?? '');
      setNotes(bill.vendorPaymentNotes ?? '');
    } else {
      setMethod('UPI');
      setRef('');
      setNotes('');
    }
  }, [open, bill]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open || !bill) return null;

  const canSubmit = ref.trim().length > 0 && !busy;

  return createPortal(
    <div
      style={styles.overlay}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-labelledby="dh-bill-pay-title"
        tabIndex={-1}
        style={styles.sheet}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 id="dh-bill-pay-title" style={styles.title}>
          Report trip fee payment
        </h2>
        <p style={styles.amount}>{formatRupee(Number(bill.netAmount ?? 0))}</p>
        <p style={styles.hint}>
          {bill.serviceInvoiceNumber ?? 'Trip fee bill'} · {formatPeriod(bill.periodStart, bill.periodEnd)}
        </p>
        {bill.vendorPaymentRejectedAt ? (
          <p style={styles.reject}>
            Not received ({bill.vendorPaymentReference ?? '—'}): {bill.vendorPaymentRejectReason || 'Please pay again.'}
          </p>
        ) : null}
        <label style={styles.label}>
          Payment mode
          <select
            style={styles.select}
            value={method}
            disabled={busy}
            onChange={(e) => setMethod(e.target.value)}
          >
            {METHODS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        <label style={styles.label}>
          UTR / UPI reference
          <input
            style={styles.input}
            value={ref}
            disabled={busy}
            onChange={(e) => setRef(e.target.value)}
            placeholder="e.g. 123456789012"
            autoComplete="off"
          />
        </label>
        <label style={styles.label}>
          Note (optional)
          <input
            style={styles.input}
            value={notes}
            disabled={busy}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Bank name, payer name…"
            autoComplete="off"
          />
        </label>
        {error ? <p style={styles.err}>{error}</p> : null}
        <div style={styles.actions}>
          <button type="button" style={styles.back} disabled={busy} onClick={onClose}>
            Back
          </button>
          <button
            type="button"
            style={{ ...styles.primary, ...(canSubmit ? {} : styles.primaryDisabled) }}
            disabled={!canSubmit}
            onClick={() =>
              onSubmit({
                payoutMethod: method,
                transactionReference: ref.trim(),
                transactionNotes: notes.trim() || undefined,
              })
            }
          >
            {busy ? 'Submitting…' : canSubmit ? 'Submit payment' : 'Enter reference'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

const styles: Record<string, CSSProperties> = {
  overlay: {
    position: 'fixed',
    inset: 0,
    zIndex: 9000,
    background: 'color-mix(in srgb, #0f172a 55%, transparent)',
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
    padding: '0.5rem',
  },
  sheet: {
    width: 'min(420px, 100%)',
    maxHeight: 'min(88vh, 520px)',
    overflow: 'auto',
    background: 'var(--bg-elevated)',
    borderRadius: 'var(--radius-lg)',
    border: '1px solid var(--border)',
    boxShadow: 'var(--shadow-soft)',
    padding: '0.75rem',
    display: 'grid',
    gap: '0.45rem',
  },
  title: { margin: 0, fontSize: '0.92rem', fontWeight: 900 },
  amount: { margin: 0, fontSize: '1.35rem', fontWeight: 900, color: '#b45309' },
  hint: { margin: 0, fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', lineHeight: 1.35 },
  reject: { margin: 0, fontSize: '0.72rem', fontWeight: 700, color: '#b91c1c', lineHeight: 1.35 },
  label: { display: 'grid', gap: '0.2rem', fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)' },
  select: {
    padding: '0.42rem 0.5rem',
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--bg-muted)',
    fontSize: '0.82rem',
    fontWeight: 700,
  },
  input: {
    padding: '0.42rem 0.5rem',
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--bg-muted)',
    fontSize: '0.82rem',
    fontWeight: 700,
  },
  err: { margin: 0, fontSize: '0.72rem', color: '#b91c1c', fontWeight: 700 },
  actions: { display: 'flex', gap: '0.4rem', marginTop: '0.25rem' },
  back: {
    flex: 1,
    padding: '0.5rem',
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--bg-muted)',
    fontWeight: 800,
    fontSize: '0.78rem',
  },
  primary: {
    flex: 2,
    padding: '0.5rem',
    borderRadius: 10,
    border: 'none',
    background: 'var(--accent)',
    color: 'var(--accent-fg, #fff)',
    fontWeight: 900,
    fontSize: '0.78rem',
  },
  primaryDisabled: { opacity: 0.55 },
};