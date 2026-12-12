import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BrandMark } from '@hlm-brand';
import { LoginThemeCorner } from '@hlm-theme';
import { LegalLinks } from '@hlm-legal';
import { otpSendButtonLabel, useOtpSendCooldown } from '@hlm-otp';
import { Banner, Button, TextField } from '@/shared/ui';
import { ApiError } from '@/shared/api/http';
import { useLoginForm } from '../hooks/useLoginForm';
import { forgotPassword, resetPassword } from '../api/authApi';
import { activateAccount, requestActivateOtp } from '../api/loginOtpApi';
import { writeLoginDraft } from '../lib/loginDraft';
import { PORTAL_ROLE_LABEL } from '../lib/portalRoles';
import type { PortalRole } from '@/shared/auth/session';

type Mode = 'login' | 'forgot' | 'reset' | 'activate';

export function LoginPage() {
  const location = useLocation();
  const navigate = useNavigate();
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
    pendingLogin,
    portalRole,
    setPortalRole,
    roleOptions,
    confirmRole,
    cancelRolePick,
  } = useLoginForm();
  const [mode, setMode] = useState<Mode>('login');
  const [flashNotice, setFlashNotice] = useState<string | null>(null);
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetInfo, setResetInfo] = useState<string | null>(null);
  const [activateOtp, setActivateOtp] = useState('');
  const [activateNewPassword, setActivateNewPassword] = useState('');
  const forgotOtpCooldown = useOtpSendCooldown();
  const activateOtpCooldown = useOtpSendCooldown();
  const resetResendOtpCooldown = useOtpSendCooldown();

  useEffect(() => {
    const state = location.state as { notice?: string; openForgot?: boolean; phone?: string } | null;
    if (state?.phone?.trim()) {
      setPhone(state.phone.trim());
    }
    if (state?.openForgot) {
      setMode('forgot');
    }
    const notice = state?.notice;
    if (notice) {
      setFlashNotice(notice);
      navigate(location.pathname, { replace: true, state: null });
    } else if (state?.openForgot || state?.phone) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate, setPhone]);

  async function sendForgotPasswordOtp(): Promise<boolean> {
    setResetError(null);
    setResetInfo(null);
    if (!/^[6-9]\d{9}$/.test(phone.trim())) {
      setResetError('Enter a valid 10-digit phone');
      return false;
    }
    setResetBusy(true);
    try {
      await forgotPassword(phone.trim());
      forgotOtpCooldown.start();
      resetResendOtpCooldown.start();
      setResetInfo('If this account exists, enter the OTP sent to your phone.');
      return true;
    } catch (err) {
      setResetError(err instanceof ApiError || err instanceof Error ? err.message : 'Request failed');
      return false;
    } finally {
      setResetBusy(false);
    }
  }

  async function onForgot() {
    if (forgotOtpCooldown.onCooldown) return;
    const ok = await sendForgotPasswordOtp();
    if (ok) setMode('reset');
  }

  async function onResendResetOtp() {
    if (resetResendOtpCooldown.onCooldown) return;
    await sendForgotPasswordOtp();
  }

  async function onSendActivateOtp() {
    if (activateOtpCooldown.onCooldown) return;
    setResetError(null);
    setResetInfo(null);
    if (!/^[6-9]\d{9}$/.test(phone.trim())) {
      setResetError('Enter a valid 10-digit phone');
      return;
    }
    setResetBusy(true);
    try {
      await requestActivateOtp(phone.trim());
      activateOtpCooldown.start();
      setResetInfo('SMS activation code sent if this login is pending.');
    } catch (err) {
      setResetError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not send OTP');
    } finally {
      setResetBusy(false);
    }
  }

  async function onActivate() {
    setResetError(null);
    setResetInfo(null);
    if (!activateOtp.trim()) {
      setResetError('Enter the SMS code');
      return;
    }
    setResetBusy(true);
    try {
      const pwd = activateNewPassword.trim();
      await activateAccount(phone.trim(), activateOtp.trim(), pwd || undefined);
      setResetInfo('Account activated. Sign in with your password.');
      setActivateOtp('');
      setActivateNewPassword('');
      setMode('login');
    } catch (err) {
      setResetError(err instanceof ApiError || err instanceof Error ? err.message : 'Activation failed');
    } finally {
      setResetBusy(false);
    }
  }

  async function onReset() {
    setResetError(null);
    setResetInfo(null);
    if (newPassword !== confirmPassword) {
      setResetError('Passwords do not match');
      return;
    }
    setResetBusy(true);
    try {
      await resetPassword(phone.trim(), otp.trim(), newPassword);
      setResetInfo('Password updated. Sign in with your new password.');
      setPassword('');
      setOtp('');
      setNewPassword('');
      setConfirmPassword('');
      setMode('login');
    } catch (err) {
      setResetError(err instanceof ApiError || err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setResetBusy(false);
    }
  }

  return (
    <div style={styles.shell}>
      <LoginThemeCorner />
      <div style={styles.panel}>
        <div style={styles.hero}>
          <BrandMark variant="login" fallbackName="KoyaKart" />
          <h1 style={styles.heroTitle}>Hub, agents &amp; drivers</h1>
          <p style={styles.heroSub}>One portal for town fulfillment and buyer trip hire.</p>
          <ul style={styles.heroList}>
            <li>Hub — queue orders, assign shop pickups &amp; home delivery, COD &amp; claims</li>
            <li>Agents — vendor pickups, hub handoff, last-mile with OTP</li>
            <li>Hire drivers — accept trip invites, rates, go online when approved</li>
          </ul>
        </div>
        <div style={styles.card}>
          {mode === 'login' ? (
            <>
              <h2 style={styles.title}>{pendingLogin ? 'Choose login role' : 'Sign in'}</h2>
              <p style={styles.sub}>
                {pendingLogin
                  ? 'This number has more than one role. Open the workspace you need — only that role’s data is shown.'
                  : 'Same phone can be buyer, vendor, hub, agent, or hire driver. Pick the role after sign-in when needed.'}
              </p>

              {!pendingLogin ? (
                <>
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
                </>
              ) : (
                <label style={styles.roleLabel}>
                  <span>Login role</span>
                  <select
                    style={styles.roleSelect}
                    value={portalRole}
                    onChange={(e) => setPortalRole(e.target.value as PortalRole)}
                  >
                    {roleOptions.map((r) => (
                      <option key={r} value={r}>
                        {PORTAL_ROLE_LABEL[r]}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {flashNotice ? <Banner tone="success">{flashNotice}</Banner> : null}
              {error ? <Banner tone="danger">{error}</Banner> : null}
              {suggestActivate ? (
                <Banner tone="info">
                  This login needs phone verification.{' '}
                  <button type="button" style={styles.inlineLink} onClick={() => setMode('activate')}>
                    Activate account
                  </button>
                </Banner>
              ) : null}
              {resetInfo ? <Banner tone="success">{resetInfo}</Banner> : null}

              {pendingLogin ? (
                <>
                  <Button size="lg" fullWidth disabled={submitting} onClick={() => void confirmRole()}>
                    {submitting ? 'Opening…' : 'Continue'}
                  </Button>
                  <button type="button" style={styles.linkBtn} onClick={cancelRolePick}>
                    Back
                  </button>
                </>
              ) : (
                <>
                  <Button size="lg" fullWidth disabled={submitting} onClick={() => void submit()}>
                    {submitting ? 'Signing in…' : loginOtpStep ? 'Verify & sign in' : 'Sign in'}
                  </Button>
                  <button type="button" style={styles.linkBtn} onClick={() => setMode('forgot')}>
                    Forgot password?
                  </button>
                  <button type="button" style={styles.linkBtn} onClick={() => setMode('activate')}>
                    New login from hub? Activate phone
                  </button>
                </>
              )}
            </>
          ) : null}

          {mode === 'activate' ? (
            <>
              <h2 style={styles.title}>Activate account</h2>
              <p style={styles.sub}>
                Hub admin created your agent or hub login. Verify SMS, then sign in. Optional: set a new password.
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
                  disabled={resetBusy || activateOtpCooldown.onCooldown}
                  onClick={() => void onSendActivateOtp()}
                >
                  {otpSendButtonLabel({
                    sending: resetBusy,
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
              {resetError ? <Banner tone="danger">{resetError}</Banner> : null}
              {resetInfo ? <Banner tone="success">{resetInfo}</Banner> : null}
              <Button size="lg" fullWidth disabled={resetBusy} onClick={() => void onActivate()}>
                {resetBusy ? 'Working…' : 'Activate'}
              </Button>
              <button type="button" style={styles.linkBtn} onClick={() => setMode('login')}>
                Back to sign in
              </button>
            </>
          ) : null}

          {mode === 'forgot' ? (
            <>
              <h2 style={styles.title}>Forgot password</h2>
              <p style={styles.sub}>We send an OTP to your registered phone. Then set a new password.</p>
              <TextField
                label="Phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                inputMode="numeric"
              />
              {resetError ? <Banner tone="danger">{resetError}</Banner> : null}
              {resetInfo ? <Banner tone="success">{resetInfo}</Banner> : null}
              <Button
                size="lg"
                fullWidth
                disabled={resetBusy || forgotOtpCooldown.onCooldown}
                onClick={() => void onForgot()}
              >
                {otpSendButtonLabel({
                  sending: resetBusy,
                  onCooldown: forgotOtpCooldown.onCooldown,
                  remainingSec: forgotOtpCooldown.remainingSec,
                })}
              </Button>
              <button type="button" style={styles.linkBtn} onClick={() => setMode('login')}>
                Back to sign in
              </button>
            </>
          ) : null}

          {mode === 'reset' ? (
            <>
              <h2 style={styles.title}>Reset password</h2>
              <p style={styles.sub}>
                Enter the OTP from SMS and a new password (8+ chars, upper, lower, digit, special @$!%*?&).
              </p>
              <TextField label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="numeric" />
              <TextField label="OTP" value={otp} onChange={(e) => setOtp(e.target.value)} inputMode="numeric" />
              <TextField
                label="New password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
              />
              <TextField
                label="Confirm password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
              />
              {resetError ? <Banner tone="danger">{resetError}</Banner> : null}
              {resetInfo ? <Banner tone="success">{resetInfo}</Banner> : null}
              <Button size="lg" fullWidth disabled={resetBusy} onClick={() => void onReset()}>
                {resetBusy ? 'Updating…' : 'Reset password'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="md"
                fullWidth
                disabled={resetBusy || resetResendOtpCooldown.onCooldown}
                onClick={() => void onResendResetOtp()}
              >
                {otpSendButtonLabel({
                  sending: resetBusy,
                  onCooldown: resetResendOtpCooldown.onCooldown,
                  remainingSec: resetResendOtpCooldown.remainingSec,
                })}
              </Button>
              <button type="button" style={styles.linkBtn} onClick={() => setMode('login')}>
                Back to sign in
              </button>
            </>
          ) : null}

          <p style={styles.agree}>By signing in you agree to Terms, Privacy and Refund policies.</p>
          <Link to="/driver-register" style={styles.registerLink}>
            New hire driver? Register with KYC
          </Link>
          <LegalLinks
            backTo="/login"
            onLinkClick={() => {
              writeLoginDraft({ phone: phone.trim(), password });
            }}
          />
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
    background: 'linear-gradient(155deg, #064E16 0%, #009111 55%, #149A2C 100%)',
    color: 'var(--text-inverse)',
    borderRadius: 'var(--radius-xl)',
    padding: '2rem 1.75rem',
    display: 'grid',
    alignContent: 'end',
    gap: '0.5rem',
    minHeight: 260,
    boxShadow: 'var(--shadow-elevated)',
  },
  brand: { margin: 0, fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: '1.35rem' },
  heroTitle: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: 'clamp(1.7rem, 3.5vw, 2.2rem)',
    fontWeight: 800,
    lineHeight: 1.15,
  },
  heroSub: { margin: 0, opacity: 0.92, fontSize: '0.95rem', lineHeight: 1.4 },
  heroList: {
    margin: '0.75rem 0 0',
    paddingLeft: '1.1rem',
    display: 'grid',
    gap: '0.45rem',
    fontSize: '0.82rem',
    lineHeight: 1.35,
    opacity: 0.94,
  },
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
  roleLabel: {
    display: 'grid',
    gap: '0.35rem',
    fontSize: '0.88rem',
    color: 'var(--text-muted)',
    fontWeight: 600,
  },
  roleSelect: {
    width: '100%',
    padding: '0.75rem 0.95rem',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    fontSize: '1rem',
    minHeight: 'var(--touch-min)',
  },
  registerLink: {
    display: 'block',
    marginTop: '0.15rem',
    padding: '0.65rem 0.75rem',
    borderRadius: 10,
    border: '1px dashed color-mix(in srgb, var(--accent) 55%, var(--border))',
    background: 'color-mix(in srgb, var(--accent) 6%, var(--bg))',
    color: 'var(--accent-hover)',
    fontWeight: 800,
    fontSize: '0.88rem',
    textDecoration: 'none',
    textAlign: 'center',
  },
};
