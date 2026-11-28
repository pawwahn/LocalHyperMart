import { useEffect, useId, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';

type Props = {
  open: boolean;
  orderNumber: string;
  routeHint?: string;
  oneSideTrip?: boolean;
  tripTypeLabel?: string;
  soundReady: boolean;
  onEnableSound: () => void;
  onAcknowledge: () => void;
};

export function DriverHireInviteDialog({
  open,
  orderNumber,
  routeHint,
  oneSideTrip,
  tripTypeLabel,
  soundReady,
  onEnableSound,
  onAcknowledge,
}: Props) {
  const titleId = useId();
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  return (
    <div style={overlay} role="presentation">
      <div role="alertdialog" aria-modal="true" aria-labelledby={titleId} style={dialog}>
        <p style={kicker}>New trip request</p>
        <h2 id={titleId} style={title}>
          {orderNumber}
        </h2>
        {oneSideTrip ? (
          <p style={oneSideTag} role="status">
            {tripTypeLabel ?? 'One side trip'}
          </p>
        ) : tripTypeLabel ? (
          <p style={roundTag}>{tripTypeLabel}</p>
        ) : null}
        {routeHint ? <p style={hint}>{routeHint}</p> : null}
        <p style={body}>A customer chose you for a hire trip. Accept within 2 minutes on the home screen.</p>
        {!soundReady ? (
          <p style={warn}>
            <button type="button" style={linkBtn} onClick={onEnableSound}>
              Enable sound
            </button>
          </p>
        ) : null}
        <div style={actions}>
          <button type="button" style={primary} onClick={onAcknowledge}>
            Got it
          </button>
          <button
            type="button"
            style={secondary}
            onClick={() => {
              onAcknowledge();
              navigate('/hire-driver');
            }}
          >
            Open invites
          </button>
        </div>
      </div>
    </div>
  );
}

const overlay: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 100000,
  background: 'rgba(15,23,42,0.72)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 16,
};
const dialog: CSSProperties = {
  maxWidth: 400,
  width: '100%',
  background: 'var(--surface, #fff)',
  borderRadius: 16,
  padding: '20px 18px',
  boxShadow: '0 24px 48px rgba(0,0,0,0.25)',
};
const kicker: CSSProperties = { margin: 0, fontSize: 12, fontWeight: 800, color: '#0f766e' };
const title: CSSProperties = { margin: '6px 0 0', fontSize: 22 };
const oneSideTag: CSSProperties = {
  margin: '10px 0 0',
  fontSize: 13,
  fontWeight: 900,
  letterSpacing: '0.04em',
  textTransform: 'uppercase',
  color: '#E03546',
  padding: '8px 10px',
  borderRadius: 10,
  background: '#FDE8EA',
  border: '1px solid #f5b8bf',
};
const roundTag: CSSProperties = {
  margin: '8px 0 0',
  fontSize: 12,
  fontWeight: 800,
  color: '#007A0E',
};
const hint: CSSProperties = { margin: '8px 0 0', fontSize: 13, color: 'var(--text-muted)' };
const body: CSSProperties = { margin: '12px 0 0', fontSize: 14, lineHeight: 1.45 };
const warn: CSSProperties = { margin: '10px 0 0', fontSize: 13 };
const linkBtn: CSSProperties = {
  border: 'none',
  background: 'none',
  color: '#0284c7',
  fontWeight: 700,
  cursor: 'pointer',
  padding: 0,
};
const actions: CSSProperties = { display: 'flex', gap: 8, marginTop: 16 };
const primary: CSSProperties = {
  flex: 1,
  padding: '12px',
  borderRadius: 12,
  border: 'none',
  background: '#0f766e',
  color: '#fff',
  fontWeight: 800,
  cursor: 'pointer',
};
const secondary: CSSProperties = {
  flex: 1,
  padding: '12px',
  borderRadius: 12,
  border: '1px solid var(--border)',
  background: '#fff',
  fontWeight: 700,
  cursor: 'pointer',
};