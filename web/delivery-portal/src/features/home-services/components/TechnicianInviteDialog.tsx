import { useEffect, useId, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/shared/auth/AuthContext';
import { acceptTechInvite, declineTechInvite, payIfAccept, type HomeServiceJob } from '../api/technicianApi';
import { TechnicianJobBrief } from './TechnicianJobBrief';

type Props = {
  open: boolean;
  job: HomeServiceJob | null;
  soundReady: boolean;
  onEnableSound: () => void;
  onAcknowledge: () => void;
};

export function TechnicianInviteDialog({ open, job, soundReady, onEnableSound, onAcknowledge }: Props) {
  const titleId = useId();
  const navigate = useNavigate();
  const { session } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setBusy(false);
    setError(null);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open, job?.id]);

  if (!open || !job) return null;

  const canAccept = job.inviteAcceptAllowed !== false;

  async function accept() {
    if (!session?.accessToken || !job) return;
    setBusy(true);
    setError(null);
    try {
      await acceptTechInvite(session.accessToken, job.id);
      onAcknowledge();
      navigate('/tech');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not accept');
    } finally {
      setBusy(false);
    }
  }

  async function decline() {
    if (!session?.accessToken || !job) return;
    setBusy(true);
    setError(null);
    try {
      await declineTechInvite(session.accessToken, job.id);
      onAcknowledge();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reject');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={overlay} role="presentation">
      <div role="alertdialog" aria-modal="true" aria-labelledby={titleId} style={dialog}>
        <p id={titleId} style={srOnly}>
          New job invite
        </p>
        <TechnicianJobBrief job={job} invite />
        {canAccept ? (
          <p style={body}>Full address and buyer phone show after you accept. First accept wins.</p>
        ) : (
          <p style={warn}>You already have a visit that day — this is for your awareness only. Accept is not available.</p>
        )}
        {error ? <p style={errorText}>{error}</p> : null}
        {!soundReady ? (
          <p style={warn}>
            <button type="button" style={linkBtn} onClick={onEnableSound}>
              Enable sound
            </button>
          </p>
        ) : null}
        <div style={actions}>
          {canAccept ? (
            <>
              <button type="button" style={primary} disabled={busy} onClick={() => void accept()}>
                {busy ? 'Please wait…' : `Accept · ${payIfAccept(job)}`}
              </button>
              <button type="button" style={secondary} disabled={busy} onClick={() => void decline()}>
                Reject
              </button>
            </>
          ) : (
            <button type="button" style={secondary} disabled={busy} onClick={onAcknowledge}>
              Got it
            </button>
          )}
        </div>
        <button
          type="button"
          style={ghost}
          disabled={busy}
          onClick={() => {
            onAcknowledge();
            navigate('/tech');
          }}
        >
          See all invites
        </button>
      </div>
    </div>
  );
}

const overlay: CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(8, 20, 12, 0.55)',
  zIndex: 80,
  display: 'grid',
  placeItems: 'center',
  padding: '0.75rem',
};
const dialog: CSSProperties = {
  width: 'min(420px, 100%)',
  maxHeight: 'min(92svh, 720px)',
  overflowY: 'auto',
  background: 'var(--bg-elevated)',
  borderRadius: 16,
  padding: '0.85rem 0.9rem 0.9rem',
  display: 'grid',
  gap: '0.4rem',
  boxShadow: 'var(--shadow-elevated)',
};
const srOnly: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
};
const body: CSSProperties = { margin: 0, fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 600 };
const errorText: CSSProperties = { margin: 0, fontSize: '0.78rem', color: 'var(--danger)', fontWeight: 700 };
const warn: CSSProperties = { margin: 0 };
const linkBtn: CSSProperties = {
  border: 0,
  background: 'none',
  color: 'var(--accent-hover)',
  fontWeight: 800,
  cursor: 'pointer',
  padding: 0,
};
const actions: CSSProperties = { display: 'flex', gap: '0.45rem', marginTop: '0.1rem' };
const primary: CSSProperties = {
  flex: 1,
  minHeight: 44,
  border: 0,
  borderRadius: 10,
  background: 'var(--accent)',
  color: '#fff',
  fontWeight: 800,
  cursor: 'pointer',
};
const secondary: CSSProperties = {
  flex: 1,
  minHeight: 44,
  border: '1px solid var(--border)',
  borderRadius: 10,
  background: 'var(--bg-elevated)',
  color: 'var(--text)',
  fontWeight: 800,
  cursor: 'pointer',
};
const ghost: CSSProperties = {
  minHeight: 36,
  border: 0,
  background: 'none',
  color: 'var(--accent-hover)',
  fontWeight: 800,
  cursor: 'pointer',
};
