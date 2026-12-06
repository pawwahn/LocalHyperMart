import { useEffect, type CSSProperties } from 'react';

type Props = {
  open: boolean;
  agentLabel: string;
  shopName: string;
  bagCount: number;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
};

export function ConfirmBulkAssignDialog({
  open,
  agentLabel,
  shopName,
  bagCount,
  busy,
  error,
  onConfirm,
  onClose,
}: Props) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  return (
    <div
      style={styles.overlay}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Confirm bulk shop assignment"
        style={styles.dialog}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 style={styles.title}>Send agent to this shop?</h2>
        <p style={styles.description}>
          Assign <strong>{bagCount}</strong> ready bag{bagCount === 1 ? '' : 's'} at{' '}
          <strong>{shopName}</strong> to <strong>{agentLabel}</strong>.
        </p>
        <p style={styles.hint}>
          Bags already sent to another agent are left unchanged.
        </p>
        {error ? <p style={styles.error}>{error}</p> : null}
        <div style={styles.actions}>
          <button type="button" style={styles.cancelBtn} disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            style={{ ...styles.confirmBtn, opacity: busy ? 0.7 : 1 }}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? 'Assigning…' : 'Yes — assign'}
          </button>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  overlay: {
    position: 'fixed',
    inset: 0,
    zIndex: 1000,
    display: 'grid',
    placeItems: 'center',
    padding: '1rem',
    background: 'rgba(12, 18, 24, 0.55)',
  },
  dialog: {
    width: 'min(26rem, 100%)',
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-lg)',
    padding: '1.25rem 1.35rem',
    boxShadow: '0 12px 40px rgba(0, 0, 0, 0.2)',
  },
  title: {
    margin: '0 0 0.65rem',
    fontFamily: 'var(--font-display)',
    fontSize: '1.15rem',
    fontWeight: 800,
  },
  description: { margin: '0 0 0.5rem', fontSize: '0.92rem', lineHeight: 1.45 },
  hint: { margin: '0 0 0.75rem', color: 'var(--text-muted)', fontSize: '0.82rem' },
  error: { margin: '0 0 0.65rem', color: 'var(--danger)', fontWeight: 650, fontSize: '0.85rem' },
  actions: { display: 'flex', gap: '0.65rem', justifyContent: 'flex-end', flexWrap: 'wrap' },
  cancelBtn: {
    border: '1.5px solid var(--border)',
    borderRadius: 8,
    padding: '0.55rem 0.9rem',
    minHeight: 'var(--touch-min)',
    background: 'var(--bg-elevated)',
    fontWeight: 700,
    cursor: 'pointer',
  },
  confirmBtn: {
    border: 'none',
    borderRadius: 8,
    padding: '0.55rem 1rem',
    minHeight: 'var(--touch-min)',
    background: 'var(--accent)',
    color: '#0c1218',
    fontWeight: 800,
    cursor: 'pointer',
  },
};