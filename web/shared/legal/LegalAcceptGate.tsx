import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { LoadingBlock } from '@hlm-ui';
import { useLocation } from 'react-router-dom';
import { TermsAcceptBlock } from './TermsAcceptBlock';
import { fetchPublicLegal } from './legalApi';
import {
  fetchLegalUserProfile,
  isSessionExpiredError,
  needsLegalAcceptance,
  postAcceptLegal,
  type LegalUserProfile,
} from './legalUserApi';
import {
  clearLegalAcceptDraft,
  readLegalAcceptDraft,
  writeLegalAcceptDraft,
} from './legalAcceptDraft';
import { legalGateAllowsApp, peekLegalGateCache, rememberLegalGate } from './legalGateCache';

type Props = {
  accessToken: string;
  children: ReactNode;
  portalLabel?: string;
  onSignOut?: () => void;
};

export function LegalAcceptGate({ accessToken, children, portalLabel, onSignOut }: Props) {
  const location = useLocation();
  const legalBackTo = `${location.pathname}${location.search}`;
  const cached = peekLegalGateCache(accessToken);
  const [profile, setProfile] = useState<LegalUserProfile | null>(cached?.profile ?? null);
  const [currentLegalVersion, setCurrentLegalVersion] = useState(cached?.currentLegalVersion ?? 1);
  const acceptDraft = readLegalAcceptDraft();
  const [accepted, setAccepted] = useState(acceptDraft?.accepted ?? false);
  const [termsRead, setTermsRead] = useState(acceptDraft?.termsRead ?? false);
  const [legalVersion, setLegalVersion] = useState(
    acceptDraft?.legalVersion ?? cached?.currentLegalVersion ?? 1,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => !legalGateAllowsApp(accessToken));

  const load = useCallback(
    async (attempt = 0, options?: { blockUi?: boolean }) => {
      const blockUi = options?.blockUi ?? !legalGateAllowsApp(accessToken);
      if (blockUi) setLoading(true);
      setError(null);
      try {
        let pub;
        let prof: LegalUserProfile;
        try {
          [pub, prof] = await Promise.all([
            fetchPublicLegal(),
            fetchLegalUserProfile(accessToken),
          ]);
        } catch (err: unknown) {
          if (isSessionExpiredError(err) && onSignOut) {
            onSignOut();
            return;
          }
          const msg = err instanceof Error ? err.message : 'Could not load policies';
          const transient =
            msg.includes('not ready yet') ||
            msg.includes('Could not load policies') ||
            msg.includes('Network error') ||
            msg.includes('timed out');
          if (transient && attempt < 3) {
            await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
            return load(attempt + 1, options);
          }
          if (msg.includes('Profile:') || msg.includes('profile')) {
            throw new Error(`Profile: ${msg}`);
          }
          throw new Error(`Policies: ${msg}`);
        }
        const version = pub.legalVersion || 1;
        setCurrentLegalVersion(version);
        setLegalVersion(version);
        setProfile(prof);
        rememberLegalGate(accessToken, prof, version);
      } catch (err: unknown) {
        if (!legalGateAllowsApp(accessToken)) {
          setProfile(null);
          setError(err instanceof Error ? err.message : 'Could not load legal status');
        }
      } finally {
        if (blockUi) setLoading(false);
      }
    },
    [accessToken, onSignOut],
  );

  useEffect(() => {
    void load(0, { blockUi: !legalGateAllowsApp(accessToken) });
  }, [load, accessToken]);

  useEffect(() => {
    writeLegalAcceptDraft({ accepted, termsRead, legalVersion });
  }, [accepted, termsRead, legalVersion]);

  if (loading) {
    return (
      <div style={styles.center}>
        <LoadingBlock variant="panel" label="Loading policies…" />
      </div>
    );
  }

  if (error && !profile) {
    const backendHint =
      error.includes('api-gateway') ||
      error.includes('user-service') ||
      error.includes('town-service') ||
      error.includes('Network error') ||
      error.includes('unreachable') ||
      error.includes('timed out') ||
      error.includes('Server error') ||
      error.includes('Internal server error') ||
      error.includes('Backend error') ||
      error.includes('Policies:') ||
      error.includes('Profile:') ||
      error.includes('database');
    return (
      <div style={styles.center}>
        <div style={styles.card}>
          <h1 style={styles.title}>{backendHint ? 'Cannot open workspace' : 'Something went wrong'}</h1>
          <p style={styles.error}>{error}</p>
          {backendHint ? (
            <p style={styles.hint}>
              Vendor and Super Admin both call <strong>/api/v1/platform/settings/public</strong> and{' '}
              <strong>/api/v1/users/me</strong> before any screen loads. Check api-gateway, town-service, user-service,
              and Postgres are up (QA: <code style={styles.code}>./scripts/qa-deploy.sh --build</code>). This is not the
              Cancellations page — login is blocked until these APIs succeed.
            </p>
          ) : (
            <p style={styles.hint}>If this keeps happening, sign out and sign in again.</p>
          )}
          <div style={styles.actions}>
            <button type="button" style={styles.btn} onClick={() => void load()}>
              Retry
            </button>
            {onSignOut ? (
              <button type="button" style={styles.ghost} onClick={onSignOut}>
                Sign out
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  if (profile && !needsLegalAcceptance(profile, currentLegalVersion)) {
    return <>{children}</>;
  }

  async function onContinue() {
    if (!accepted) return;
    setBusy(true);
    setError(null);
    try {
      await postAcceptLegal(accessToken, legalVersion);
      clearLegalAcceptDraft();
      const nextProfile = {
        ...(profile ?? { roles: [] }),
        termsVersion: legalVersion,
        termsAcceptedAt: new Date().toISOString(),
      };
      setProfile(nextProfile);
      rememberLegalGate(accessToken, nextProfile, legalVersion);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={styles.shell}>
      <div style={styles.card}>
        <h1 style={styles.title}>Updated policies</h1>
        <p style={styles.sub}>
          {portalLabel ? `${portalLabel}: ` : ''}
          Please read and accept the current Terms, Privacy and Refund policies to continue.
        </p>
        <TermsAcceptBlock
          accepted={accepted}
          onAcceptedChange={setAccepted}
          onVersion={(v) => setLegalVersion(v)}
          legalBackTo={legalBackTo}
          termsRead={termsRead}
          onTermsReadChange={setTermsRead}
        />
        {error ? <p style={styles.error}>{error}</p> : null}
        <button type="button" style={styles.btn} disabled={!accepted || busy} onClick={() => void onContinue()}>
          {busy ? 'Saving…' : 'Continue to app'}
        </button>
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  center: { minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '1rem', background: 'var(--bg)' },
  shell: { minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '1rem', background: 'var(--bg)' },
  card: {
    width: 'min(520px, 100%)',
    display: 'grid',
    gap: '0.65rem',
    padding: '1rem',
    borderRadius: 16,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
  },
  title: { margin: 0, fontSize: '1.15rem', fontWeight: 800 },
  sub: { margin: 0, fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-muted)', lineHeight: 1.4 },
  hint: { margin: 0, fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted)', lineHeight: 1.4 },
  code: { fontSize: '0.78rem' },
  muted: { margin: 0, fontWeight: 700, color: 'var(--text-muted)' },
  error: { margin: 0, color: 'var(--danger, #b91c1c)', fontWeight: 700, fontSize: '0.85rem' },
  actions: { display: 'flex', flexWrap: 'wrap', gap: '0.5rem' },
  btn: {
    minHeight: 44,
    border: 'none',
    borderRadius: 12,
    padding: '0 1rem',
    background: 'var(--accent)',
    color: '#fff',
    fontWeight: 800,
    cursor: 'pointer',
  },
  ghost: {
    minHeight: 44,
    border: '1px solid var(--border)',
    borderRadius: 12,
    padding: '0 1rem',
    background: 'transparent',
    fontWeight: 800,
    cursor: 'pointer',
  },
};
