import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './Button';
import { TextField } from './TextField';

type Props = {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  /** Keeps the confirm button off until the form is ready. */
  confirmDisabled?: boolean;
  /** Single OK button — use for errors after a failed action. */
  alertOnly?: boolean;
  /** Extra action, shown before Cancel. Used for Not received / View vendors. */
  extraLabel?: string;
  extraDisabled?: boolean;
  extraVariant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  onExtra?: () => void;
  onConfirm: () => void;
  onClose: () => void;
  /** Raise when stacking above another dialog (default 1300). */
  zIndex?: number;
  /** When set, user must type this phrase (case-insensitive) to enable confirm. */
  typeToConfirm?: string;
  typeToConfirmLabel?: string;
};

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  danger = true,
  busy,
  confirmDisabled,
  alertOnly,
  extraLabel,
  extraDisabled,
  extraVariant = 'danger',
  onExtra,
  onConfirm,
  onClose,
  zIndex = 1300,
  typeToConfirm,
  typeToConfirmLabel,
}: Props) {
  const titleId = useId();
  const inputId = useId();
  const [typedConfirm, setTypedConfirm] = useState('');

  useEffect(() => {
    if (!open) setTypedConfirm('');
  }, [open]);

  const phraseMatch =
    !typeToConfirm || typedConfirm.trim().toUpperCase() === typeToConfirm.trim().toUpperCase();
  const confirmBlocked = Boolean(confirmDisabled) || Boolean(typeToConfirm && !phraseMatch);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !busy) onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      style={{ ...styles.overlay, zIndex }}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={{ ...styles.dialog, borderTop: `4px solid ${danger && !alertOnly ? 'var(--danger, #dc2626)' : 'var(--brand, #009111)'}` }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} style={styles.title}>
          {title}
        </h2>
        {typeof description === 'string' ? (
          <p style={styles.description}>{description}</p>
        ) : (
          <div style={styles.descriptionBox}>{description}</div>
        )}
        {typeToConfirm ? (
          <TextField
            id={inputId}
            label={typeToConfirmLabel ?? `Type ${typeToConfirm} to confirm`}
            value={typedConfirm}
            onChange={(e) => setTypedConfirm(e.target.value)}
            disabled={busy}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            style={styles.typeField}
          />
        ) : null}
        <div style={styles.actions}>
          {extraLabel && onExtra ? (
            <Button type="button" variant={extraVariant} disabled={busy || extraDisabled} onClick={onExtra}>
              {extraLabel}
            </Button>
          ) : null}
          {alertOnly ? null : (
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>
              {cancelLabel}
            </Button>
          )}
          <Button
            type="button"
            variant={alertOnly ? 'primary' : danger ? 'danger' : 'primary'}
            disabled={busy || (!alertOnly && confirmBlocked)}
            onClick={alertOnly ? onClose : onConfirm}
          >
            {busy ? `${(confirmLabel ?? 'Confirm').replace(/\?+$/, '')}…` : alertOnly ? confirmLabel || 'OK' : confirmLabel}
          </Button>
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
    zIndex: 1300,
    display: 'grid',
    placeItems: 'center',
    padding: '1rem',
    background: 'rgba(15, 23, 20, 0.45)',
    backdropFilter: 'blur(2px)',
  },
  dialog: {
    width: 'min(26rem, 100%)',
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-lg)',
    boxShadow: 'var(--shadow-elevated)',
    padding: '1.1rem 1.15rem',
    display: 'grid',
    gap: '0.7rem',
  },
  title: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontWeight: 800,
    fontSize: '1.12rem',
  },
  description: {
    margin: 0,
    color: 'var(--text-muted)',
    fontSize: '0.88rem',
    lineHeight: 1.4,
    whiteSpace: 'pre-line',
  },
  descriptionBox: {
    color: 'var(--text-muted)',
    fontSize: '0.88rem',
    lineHeight: 1.4,
  },
  actions: { display: 'flex', justifyContent: 'flex-end', gap: '0.45rem', flexWrap: 'wrap' },
  typeField: { marginTop: '0.15rem' },
};
