import { useEffect, type CSSProperties } from 'react';
import { Button } from '@/shared/ui';

type Props = {
  open: boolean;
  orderNumber: string;
  scheduleRiskMessage: string;
  onCancel: () => void;
  onAccept: () => void | Promise<void>;
};

export function DriverScheduleRiskAlert({
  open,
  orderNumber,
  scheduleRiskMessage,
  onCancel,
  onAccept,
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

  return (
    <div style={styles.overlay} role="presentation">
      <div role="alertdialog" aria-modal="true" aria-labelledby="sched-risk-title" style={styles.dialog}>
        <p style={styles.eyebrow}>Schedule warning — {orderNumber}</p>
        <h2 id="sched-risk-title" style={styles.title}>
          This trip may not fit the buyer&apos;s window
        </h2>
        <p style={styles.lead}>{scheduleRiskMessage}</p>
        <p style={styles.note}>
          You can still accept. Fare is based on actual hire until trip end (OTP complete), not only the time shown on
          the invite.
        </p>
        <div style={styles.actions}>
          <Button variant="secondary" onClick={onCancel}>
            Decline
          </Button>
          <Button onClick={() => void onAccept()}>Accept anyway</Button>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  overlay: {
    position: 'fixed',
    inset: 0,
    zIndex: 1200,
    background: 'rgba(0,0,0,0.45)',
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
    padding: '1rem',
  },
  dialog: {
    width: '100%',
    maxWidth: 420,
    background: 'var(--bg-elevated)',
    borderRadius: 'var(--radius-lg)',
    padding: '1rem 1.1rem',
    border: '2px solid var(--danger)',
    display: 'grid',
    gap: '0.65rem',
  },
  eyebrow: { margin: 0, fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 },
  title: { margin: 0, fontSize: '1.05rem', fontWeight: 800 },
  lead: { margin: 0, fontSize: '0.88rem', lineHeight: 1.45 },
  note: { margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.4 },
  actions: { display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', marginTop: '0.25rem' },
};