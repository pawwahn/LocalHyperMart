import { useEffect, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { BrandMark } from '@hlm-brand';
import { Button } from '@/shared/ui';
import { APP_NAME } from '@/shared/brand';
import {
  openOpsPortal,
  opsPortalOrigin,
  resolveOpsDownloadUrl,
  startOpsDownload,
} from '../lib/opsPortal';

const ROLES = [
  {
    key: 'driver',
    title: 'Driver',
    hint: 'Hire trips in your town',
    path: '/driver-register',
  },
  {
    key: 'technician',
    title: 'Technician',
    hint: 'AC, fridge, WM, TV',
    path: '/tech-register',
  },
  {
    key: 'insta',
    title: 'InstaAssist',
    hint: 'Home help jobs',
    path: '/tech-register',
  },
] as const;

export function JoinOpsPage() {
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const portalReady = Boolean(opsPortalOrigin());

  useEffect(() => {
    let cancelled = false;
    void resolveOpsDownloadUrl()
      .then((url) => {
        if (!cancelled) setDownloadUrl(url);
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="hlm-join-ops" style={styles.shell}>
      <style>{JOIN_CSS}</style>
      <div className="hlm-join-ops-panel">
        <div style={styles.hero}>
          <div style={styles.heroTop}>
            <BrandMark variant="login" fallbackName={APP_NAME} />
            <span style={styles.chip}>OPS Portal</span>
          </div>
          <p style={styles.kicker}>Wanna be a driver, technician, or InstaAssist?</p>
          <h1 style={styles.title}>Download OPS Portal</h1>
          <p style={styles.sub}>
            This shop app is for buying. Register in OPS Portal to work with {APP_NAME}.
          </p>
        </div>

        <div style={styles.card}>
          <ol style={styles.steps}>
            <li>Get OPS Portal on this phone</li>
            <li>Pick your role and register with your mobile</li>
            <li>Wait for town approval, then sign in</li>
          </ol>

          {downloadUrl ? (
            <Button size="lg" fullWidth onClick={() => startOpsDownload(downloadUrl)} style={styles.cta}>
              Download OPS Portal
            </Button>
          ) : (
            <Button
              size="lg"
              fullWidth
              disabled={!portalReady}
              onClick={() => openOpsPortal('/login')}
              style={styles.cta}
            >
              {checking ? 'Checking download…' : 'Open OPS Portal'}
            </Button>
          )}

          {downloadUrl ? (
            <Button
              size="md"
              fullWidth
              variant="secondary"
              disabled={!portalReady}
              onClick={() => openOpsPortal('/login')}
            >
              Open OPS Portal in browser
            </Button>
          ) : (
            <p style={styles.hint}>
              {portalReady
                ? 'On Android Chrome: open OPS Portal, then Add to Home screen. Use the same phone to register.'
                : 'OPS Portal link is not set on this install. Ask KoyaKart for the Android app.'}
            </p>
          )}

          <p style={styles.roleLabel}>Wanna be a</p>
          <div style={styles.roleGrid}>
            {ROLES.map((role) => (
              <button
                key={role.key}
                type="button"
                style={styles.roleBtn}
                disabled={!portalReady}
                onClick={() => openOpsPortal(role.path)}
              >
                <strong style={styles.roleTitle}>{role.title}</strong>
                <span style={styles.roleHint}>{role.hint}</span>
              </button>
            ))}
          </div>

          <Link to="/login" style={styles.back}>
            ← Back to shop sign in
          </Link>
        </div>
      </div>
    </div>
  );
}

const JOIN_CSS = `
.hlm-join-ops {
  min-height: 100svh;
  display: flex;
  flex-direction: column;
  padding: max(0.55rem, env(safe-area-inset-top, 0px)) max(0.6rem, env(safe-area-inset-right, 0px)) max(0.55rem, env(safe-area-inset-bottom, 0px)) max(0.6rem, env(safe-area-inset-left, 0px));
}
.hlm-join-ops-panel {
  width: 100%;
  max-width: 26.5rem;
  margin: auto;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}
@media (min-width: 860px) and (min-height: 640px) {
  .hlm-join-ops-panel {
    max-width: 820px;
    flex-direction: row;
    align-items: stretch;
  }
  .hlm-join-ops-panel > * { flex: 1 1 0; }
}
`;

const styles: Record<string, CSSProperties> = {
  shell: {
    background:
      'radial-gradient(1200px 520px at 8% -10%, #D8F5DE 0%, transparent 55%), radial-gradient(900px 480px at 110% 10%, #FFF3B0 0%, transparent 46%), #F3F6F4',
  },
  hero: {
    background: 'linear-gradient(160deg, #064E16 0%, #009111 48%, #149A2C 78%, #C9A227 130%)',
    color: '#fff',
    borderRadius: 22,
    padding: '0.95rem 1rem 1rem',
    display: 'grid',
    alignContent: 'end',
    gap: '0.35rem',
    minHeight: '11rem',
    boxShadow: '0 18px 40px rgba(6, 78, 22, 0.28)',
  },
  heroTop: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '0.45rem',
  },
  chip: {
    flexShrink: 0,
    background: '#F7CE46',
    color: '#1A1C1A',
    fontSize: '0.66rem',
    fontWeight: 800,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    borderRadius: 999,
    padding: '0.28rem 0.55rem',
    marginTop: '0.28rem',
  },
  kicker: {
    margin: '0.35rem 0 0',
    fontSize: '0.78rem',
    fontWeight: 700,
    letterSpacing: '0.01em',
    color: '#F7CE46',
    lineHeight: 1.3,
  },
  title: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: 'clamp(1.45rem, 6vw, 1.85rem)',
    fontWeight: 800,
    letterSpacing: '-0.03em',
    lineHeight: 1.15,
  },
  sub: { margin: 0, fontSize: '0.82rem', fontWeight: 600, lineHeight: 1.4, opacity: 0.94 },
  card: {
    background: 'rgba(255,255,255,0.96)',
    border: '1px solid rgba(228,231,234,0.9)',
    boxShadow: '0 16px 40px rgba(16, 24, 16, 0.08)',
    borderRadius: 22,
    padding: '0.85rem 0.9rem',
    display: 'grid',
    gap: '0.45rem',
    alignContent: 'start',
  },
  steps: {
    margin: 0,
    padding: '0 0 0 1.15rem',
    display: 'grid',
    gap: '0.18rem',
    color: 'var(--text)',
    fontSize: '0.82rem',
    fontWeight: 600,
    lineHeight: 1.35,
  },
  cta: { boxShadow: '0 10px 22px rgba(12, 131, 31, 0.28)' },
  hint: { margin: 0, color: 'var(--text-muted)', fontSize: '0.76rem', fontWeight: 600, lineHeight: 1.35 },
  roleLabel: {
    margin: '0.15rem 0 0',
    fontSize: '0.78rem',
    fontWeight: 800,
    color: 'var(--text)',
  },
  roleGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(6.4rem, 1fr))',
    gap: '0.35rem',
  },
  roleBtn: {
    minHeight: 64,
    border: '1px solid #D7E8DA',
    borderRadius: 14,
    background: 'linear-gradient(180deg, #F4FBF5 0%, #EEF6F0 100%)',
    padding: '0.4rem 0.4rem',
    textAlign: 'left',
    cursor: 'pointer',
    display: 'grid',
    alignContent: 'center',
    gap: 2,
  },
  roleTitle: { fontSize: '0.78rem', fontWeight: 800, color: 'var(--text)' },
  roleHint: { fontSize: '0.66rem', fontWeight: 600, color: 'var(--text-muted)', lineHeight: 1.25 },
  back: {
    color: 'var(--accent)',
    textDecoration: 'none',
    fontWeight: 800,
    fontSize: '0.82rem',
    marginTop: '0.1rem',
  },
};
