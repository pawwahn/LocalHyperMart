import { useEffect, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';

type Props = {
  open: boolean;
  message: string;
  onClose: () => void;
  durationMs?: number;
};

export function ThemeSaveToast({ open, message, onClose, durationMs = 4200 }: Props) {
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(onClose, durationMs);
    return () => window.clearTimeout(timer);
  }, [open, durationMs, onClose]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div style={styles.backdrop} role="presentation" onClick={onClose}>
      <SaveToastBody message={message} onClose={onClose} />
    </div>,
    document.body,
  );
}

const TOAST_CSS = `
@keyframes hlm-theme-save-toast-in {
  from { opacity: 0; transform: translateY(16px) scale(0.97); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}`;

function SaveToastBody({ message, onClose }: { message: string; onClose: () => void }) {
  return (
    <>
      <style>{TOAST_CSS}</style>
    <div
      style={styles.toast}
      role="alert"
      aria-live="assertive"
      onClick={(e) => e.stopPropagation()}
    >
      <span style={styles.icon} aria-hidden>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden>
          <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" />
          <path d="M8 12.2 10.8 15 16 9.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span style={styles.copy}>
        <strong style={styles.title}>Saved</strong>
        <span style={styles.message}>{message}</span>
      </span>
      <button type="button" style={styles.close} aria-label="Dismiss" onClick={onClose}>
        ×
      </button>
    </div>
    </>
  );
}

const styles: Record<string, CSSProperties> = {
  backdrop: {
    position: 'fixed',
    inset: 0,
    zIndex: 200,
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
    padding: '0.75rem 0.85rem calc(0.85rem + env(safe-area-inset-bottom, 0px))',
    pointerEvents: 'none',
  },
  toast: {
    pointerEvents: 'auto',
    width: 'min(100%, 26rem)',
    display: 'grid',
    gridTemplateColumns: 'auto 1fr auto',
    gap: '0.55rem',
    alignItems: 'center',
    padding: '0.72rem 0.75rem',
    borderRadius: 16,
    background: 'linear-gradient(135deg, var(--accent, #009111) 0%, color-mix(in srgb, var(--accent, #009111) 82%, #065f1a) 100%)',
    color: '#fff',
    boxShadow: '0 14px 40px rgba(6, 95, 26, 0.35), 0 0 0 1px rgba(255,255,255,0.12) inset',
    animation: 'hlm-theme-save-toast-in 320ms cubic-bezier(0.22, 1, 0.36, 1)',
  },
  icon: {
    display: 'grid',
    placeItems: 'center',
    width: 40,
    height: 40,
    borderRadius: 12,
    background: 'rgba(255,255,255,0.16)',
    color: '#fff',
    flexShrink: 0,
  },
  copy: { display: 'grid', gap: '0.12rem', minWidth: 0, textAlign: 'left' },
  title: {
    fontSize: '0.82rem',
    fontWeight: 800,
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    lineHeight: 1.15,
  },
  message: { fontSize: '0.8rem', fontWeight: 600, lineHeight: 1.35, opacity: 0.95 },
  close: {
    border: 'none',
    background: 'rgba(255,255,255,0.14)',
    color: '#fff',
    width: 34,
    height: 34,
    borderRadius: 10,
    fontSize: '1.35rem',
    lineHeight: 1,
    cursor: 'pointer',
    flexShrink: 0,
  },
};