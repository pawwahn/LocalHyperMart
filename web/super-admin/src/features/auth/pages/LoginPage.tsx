import { useState, type CSSProperties } from 'react';
import { BrandMark } from '@hlm-brand';
import { LoginThemeCorner } from '@hlm-theme';
import { LegalLinks } from '@hlm-legal';
import { otpSendButtonLabel, useOtpSendCooldown } from '@hlm-otp';
import { Banner, Button, TextField } from '@/shared/ui';
import { useLoginForm } from '../hooks/useLoginForm';
import { activateAccount, requestActivateOtp } from '../api/loginOtpApi';
import { ApiError } from '@/shared/api/http';

type Mode = 'login' | 'activate';

export function LoginPage() {
  const {
    phone,
    setPhone,
    password,
    setPassword,
    loginOtp,
    setLoginOtp,
    loginOtpStep,
    suggestActivate,
    error,
    submitting,
    submit,
  } = useLoginForm();
  const [mode, setMode] = useState<Mode>('login');
  const [activateOtp, setActivateOtp] = useState('');
  const [activateNewPassword, setActivateNewPassword] = useState('');
  const [activateBusy, setActivateBusy] = useState(false);
  const [activateError, setActivateError] = useState<string | null>(null);
  const [activateInfo, setActivateInfo] = useState<string | null>(null);
  const activateOtpCooldown = useOtpSendCooldown();

  async function onSendActivateOtp() {
    if (activateOtpCooldown.onCooldown) return;
    setActivateError(null);
    setActivateInfo(null);
    if (!/^[6-9]\d{9}$/.test(phone.trim())) {
      setActivateError('Enter a valid 10-digit phone');
      return;
    }
    setActivateBusy(true);
    try {
      await requestActivateOtp(phone.trim());
      activateOtpCooldown.start();
      setActivateInfo('SMS code sent if this app-admin login is pending.');
    } catch (err) {
      setActivateError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not send OTP');
    } finally {
      setActivateBusy(false);
    }
  }

  async function onActivate() {
    setActivateError(null);
    setActivateInfo(null);
    if (!activateOtp.trim()) {
      setActivateError('Enter the SMS code');
      return;
    }
    setActivateBusy(true);
    try {
      const pwd = activateNewPassword.trim();
      await activateAccount(phone.trim(), activateOtp.trim(), pwd || undefined);
      setActivateInfo('Account activated. Sign in below.');
      setActivateOtp('');
      setActivateNewPassword('');
      setMode('login');
    } catch (err) {
      setActivateError(err instanceof ApiError || err instanceof Error ? err.message : 'Activation failed');
    } finally {
      setActivateBusy(false);
    }
  }

  return (
    <div style={styles.shell}>
      <LoginThemeCorner />
      <div style={styles.panel}>
        <div style={styles.hero}>
          <BrandMark variant="login" fallbackName="KoyaKart" />
          <h1 style={styles.heroTitle}>Platform control</h1>
          <p style={styles.heroSub}>Towns, vendors, master catalog, and policies for every hub.</p>
        </div>
        <div style={styles.card}>
          {mode === 'login' ? (
            <>
              <h2 style={styles.title}>Super admin sign in</h2>
              <p style={styles.sub}>Manage enabled towns and approve vendor registrations.</p>

              <TextField
                label="Phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                autoComplete="username"
                inputMode="numeric"
              />
              <TextField
                label="Password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void submit();
                }}
              />
              {loginOtpStep ? (
                <TextField
                  label="SMS login code"
                  value={loginOtp}
                  onChange={(e) => setLoginOtp(e.target.value)}
                  inputMode="numeric"
                  placeholder="6-digit OTP"
                />
              ) : null}

              {error ? <Banner tone="danger">{error}</Banner> : null}
              {suggestActivate ? (
                <Banner tone="info">
                  Verify phone before first sign-in.{' '}
                  <button type="button" style={styles.inlineLink} onClick={() => setMode('activate')}>
                    Activate account
                  </button>
                </Banner>
              ) : null}
              {activateInfo ? <Banner tone="success">{activateInfo}</Banner> : null}

              <Button size="lg" fullWidth disabled={submitting} onClick={() => void submit()}>
                {submitting ? 'Signing in…' : loginOtpStep ? 'Verify & sign in' : 'Sign in'}
              </Button>

              <button type="button" style={styles.linkBtn} onClick={() => setMode('activate')}>
                Invited app admin? Activate phone
              </button>

              {import.meta.env.DEV ? (
                <p style={styles.hint}>Pilot: 9876500900 / password (dev may skip SMS OTP).</p>
              ) : null}
            </>
          ) : (
            <>
              <h2 style={styles.title}>Activate account</h2>
              <p style={styles.sub}>
                Super admin or app-admin invite: verify SMS, then sign in. Optional: set a new password here.
              </p>
              <TextField
                label="Phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                inputMode="numeric"
              />
              <div style={styles.otpRow}>
                <TextField
                  label="SMS code"
                  value={activateOtp}
                  onChange={(e) => setActivateOtp(e.target.value)}
                  inputMode="numeric"
                />
                <Button
                  type="button"
                  size="md"
                  disabled={activateBusy || activateOtpCooldown.onCooldown}
                  onClick={() => void onSendActivateOtp()}
                >
                  {otpSendButtonLabel({
                    sending: activateBusy,
                    onCooldown: activateOtpCooldown.onCooldown,
                    remainingSec: activateOtpCooldown.remainingSec,
                  })}
                </Button>
              </div>
              <TextField
                label="New password (optional)"
                type="password"
                value={activateNewPassword}
                onChange={(e) => setActivateNewPassword(e.target.value)}
                autoComplete="new-password"
              />
              {activateError ? <Banner tone="danger">{activateError}</Banner> : null}
              {activateInfo ? <Banner tone="success">{activateInfo}</Banner> : null}
              <Button size="lg" fullWidth disabled={activateBusy} onClick={() => void onActivate()}>
                {activateBusy ? 'Working…' : 'Activate'}
              </Button>
              <button type="button" style={styles.linkBtn} onClick={() => setMode('login')}>
                Back to sign in
              </button>
            </>
          )}
          <p style={styles.agree}>By signing in you agree to the platform policies.</p>
          <LegalLinks />
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  shell: { minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '1.5rem' },
  panel: {
    width: 'min(880px, 100%)',
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
    gap: '1rem',
  },
  hero: {
    background: 'linear-gradient(155deg, #063D3A 0%, var(--accent) 52%, #117A72 100%)',
    color: '#fff',
    borderRadius: 'var(--radius-xl)',
    padding: '2rem 1.75rem',
    display: 'grid',
    alignContent: 'end',
    gap: '0.5rem',
    minHeight: 260,
    boxShadow: 'var(--shadow-elevated)',
  },
  heroTitle: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: 'clamp(1.7rem, 3.5vw, 2.2rem)',
    fontWeight: 800,
    lineHeight: 1.15,
  },
  heroSub: { margin: 0, opacity: 0.92 },
  card: {
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-xl)',
    boxShadow: 'var(--shadow-soft)',
    padding: '1.75rem',
    display: 'grid',
    gap: '0.85rem',
    alignContent: 'start',
  },
  title: { margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.55rem', fontWeight: 800 },
  sub: { margin: 0, color: 'var(--text-muted)' },
  hint: { margin: 0, color: 'var(--text-muted)', fontSize: '0.8rem' },
  otpRow: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    gap: '0.5rem',
    alignItems: 'end',
  },
  linkBtn: {
    background: 'none',
    border: 'none',
    padding: 0,
    color: 'var(--accent-hover)',
    fontWeight: 700,
    fontSize: '0.88rem',
    cursor: 'pointer',
    textAlign: 'left',
  },
  inlineLink: {
    background: 'none',
    border: 'none',
    padding: 0,
    color: 'inherit',
    fontWeight: 800,
    textDecoration: 'underline',
    cursor: 'pointer',
  },
  agree: { margin: 0, color: 'var(--text-muted)', fontSize: '0.78rem', fontWeight: 600 },
};