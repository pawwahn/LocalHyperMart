import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BrandMark } from '@hlm-brand';
import { ThemePicker } from '@hlm-theme';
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

const HERO_CHIPS = ['Hub', 'Agents', 'Hire drivers', 'InstaAssist'];

const LOGIN_FIT_CSS = `
.hlm-dlogin {
  position: relative;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  min-height: 100vh;
  min-height: 100dvh;
  min-height: 100svh;
  overflow-x: hidden;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  padding: max(0.55rem, env(safe-area-inset-top, 0px)) max(0.6rem, env(safe-area-inset-right, 0px)) max(0.55rem, env(safe-area-inset-bottom, 0px)) max(0.6rem, env(safe-area-inset-left, 0px));
}
.hlm-dlogin-panel {
  position: relative;
  flex: 0 1 auto;
  width: 100%;
  max-width: 26.5rem;
  min-width: 0;
  margin: auto;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.hlm-dlogin-hero {
  flex: 0 0 auto;
  min-height: 0;
  padding: 0.85rem 0.95rem 0.9rem;
  border-radius: 20px;
}
.hlm-dlogin-card {
  flex: 0 0 auto;
  border-radius: 20px !important;
}
.hlm-dlogin-field { min-width: 0; }
.hlm-dlogin-field input {
  min-width: 0 !important;
  min-height: 44px;
  padding: 0.58rem 0.75rem !important;
  background: #F4F8FF !important;
  border-color: #D7E3F4 !important;
}
.hlm-dlogin-field input.hlm-pw {
  padding-right: 3.35rem !important;
}
.hlm-dlogin-cta { min-height: 46px !important; }
.hlm-dlogin-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 0.4rem;
  min-width: 0;
}
@media (max-width: 360px) {
  .hlm-dlogin-row { grid-template-columns: 1fr; }
}
@media (min-width: 860px) and (min-height: 640px) {
  .hlm-dlogin-panel {
    max-width: 920px;
    flex-direction: row;
    align-items: stretch;
    gap: 0.7rem;
  }
  .hlm-dlogin-hero,
  .hlm-dlogin-card {
    flex: 1 1 0;
    min-height: 0;
  }
  .hlm-dlogin-hero { padding: 1.15rem 1.2rem 1.2rem; }
}
`;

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

  function onLoginSubmit(e: FormEvent) {
    e.preventDefault();
    if (pendingLogin) void confirmRole();
    else void submit();
  }

  return (
    <div className="hlm-dlogin" style={styles.shell}>
      <style>{LOGIN_FIT_CSS}</style>
      <div className="hlm-dlogin-panel">
        <div className="hlm-dlogin-hero" style={styles.hero}>
          <div style={styles.orbA} aria-hidden />
          <div style={styles.orbB} aria-hidden />
          <div style={styles.heroTop}>
            <BrandMark variant="login" fallbackName="KoyaKart" />
            <ThemePicker />
          </div>
          <p style={styles.heroKicker}>Town fulfillment</p>
          <h1 style={styles.heroTitle}>Hub, agents &amp; drivers</h1>
          <p style={styles.heroSub}>One login for queue, last-mile, trip hire, and home services.</p>
          <div style={styles.chipRow}>
            <span style={styles.heroChip}>Ops portal</span>
            {HERO_CHIPS.map((chip) => (
              <span key={chip} style={styles.pill}>
                {chip}
              </span>
            ))}
          </div>
        </div>

        <div className="hlm-dlogin-card" style={styles.card}>
          {mode === 'login' ? (
            <form onSubmit={onLoginSubmit} style={styles.form}>
              <div style={styles.cardHead}>
                <h2 style={styles.title}>{pendingLogin ? 'Choose login role' : 'Sign in'}</h2>
                <p style={styles.sub}>
                  {pendingLogin
                    ? 'This number has more than one role. Open only the workspace you need.'
                    : 'Same phone can be buyer, vendor, hub, agent, or hire driver.'}
                </p>
              </div>

              {!pendingLogin ? (
                <>
                  <div className="hlm-dlogin-field">
                    <TextField
                      compact
                      label="Phone"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      autoComplete="username"
                      inputMode="numeric"
                      placeholder="10-digit mobile"
                    />
                  </div>
                  <div className="hlm-dlogin-field">
                    <TextField
                      compact
                      label="Password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                    />
                  </div>
                  {loginOtpStep ? (
                    <div className="hlm-dlogin-field">
                      <TextField
                        compact
                        label="SMS login code"
                        value={loginOtp}
                        onChange={(e) => setLoginOtp(e.target.value)}
                        inputMode="numeric"
                        placeholder="6-digit OTP"
                      />
                    </div>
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
                  <Button className="hlm-dlogin-cta" type="submit" size="lg" fullWidth disabled={submitting} style={styles.cta}>
                    {submitting ? 'Opening…' : 'Continue'}
                  </Button>
                  <button type="button" style={styles.linkBtn} onClick={cancelRolePick}>
                    Back
                  </button>
                </>
              ) : (
                <>
                  <Button className="hlm-dlogin-cta" type="submit" size="lg" fullWidth disabled={submitting} style={styles.cta}>
                    {submitting ? 'Signing in…' : loginOtpStep ? 'Verify & sign in' : 'Sign in'}
                  </Button>
                  <div style={styles.actions}>
                    <button type="button" style={styles.linkBtn} onClick={() => setMode('forgot')}>
                      Forgot password?
                    </button>
                    <button type="button" style={styles.linkBtn} onClick={() => setMode('activate')}>
                      First login? Activate phone
                    </button>
                  </div>
                </>
              )}
            </form>
          ) : null}

          {mode === 'activate' ? (
            <form
              style={styles.form}
              onSubmit={(e) => {
                e.preventDefault();
                void onActivate();
              }}
            >
              <div style={styles.cardHead}>
                <h2 style={styles.title}>Activate account</h2>
                <p style={styles.sub}>
                  Admin already created this login. Verify the SMS on this phone, then sign in. A new password is optional.
                </p>
              </div>
              <div className="hlm-dlogin-field">
                <TextField
                  compact
                  label="Phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  inputMode="numeric"
                />
              </div>
              <div style={styles.otpRow}>
                <div className="hlm-dlogin-field">
                  <TextField
                    compact
                    label="SMS code"
                    value={activateOtp}
                    onChange={(e) => setActivateOtp(e.target.value)}
                    inputMode="numeric"
                  />
                </div>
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
              <div className="hlm-dlogin-field">
                <TextField
                  compact
                  label="New password (optional)"
                  type="password"
                  value={activateNewPassword}
                  onChange={(e) => setActivateNewPassword(e.target.value)}
                  autoComplete="new-password"
                />
              </div>
              {resetError ? <Banner tone="danger">{resetError}</Banner> : null}
              {resetInfo ? <Banner tone="success">{resetInfo}</Banner> : null}
              <Button className="hlm-dlogin-cta" type="submit" size="lg" fullWidth disabled={resetBusy} style={styles.cta}>
                {resetBusy ? 'Working…' : 'Activate'}
              </Button>
              <button type="button" style={styles.linkBtn} onClick={() => setMode('login')}>
                Back to sign in
              </button>
            </form>
          ) : null}

          {mode === 'forgot' ? (
            <form
              style={styles.form}
              onSubmit={(e) => {
                e.preventDefault();
                void onForgot();
              }}
            >
              <div style={styles.cardHead}>
                <h2 style={styles.title}>Forgot password</h2>
                <p style={styles.sub}>We send an OTP to your registered phone. Then set a new password.</p>
              </div>
              <div className="hlm-dlogin-field">
                <TextField
                  compact
                  label="Phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  inputMode="numeric"
                />
              </div>
              {resetError ? <Banner tone="danger">{resetError}</Banner> : null}
              {resetInfo ? <Banner tone="success">{resetInfo}</Banner> : null}
              <Button
                className="hlm-dlogin-cta"
                type="submit"
                size="lg"
                fullWidth
                disabled={resetBusy || forgotOtpCooldown.onCooldown}
                style={styles.cta}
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
            </form>
          ) : null}

          {mode === 'reset' ? (
            <form
              style={styles.form}
              onSubmit={(e) => {
                e.preventDefault();
                void onReset();
              }}
            >
              <div style={styles.cardHead}>
                <h2 style={styles.title}>Reset password</h2>
                <p style={styles.sub}>OTP from SMS, then a new password (8+ chars, upper, lower, digit, special).</p>
              </div>
              <div className="hlm-dlogin-row">
                <div className="hlm-dlogin-field">
                  <TextField compact label="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="numeric" />
                </div>
                <div className="hlm-dlogin-field">
                  <TextField compact label="OTP" value={otp} onChange={(e) => setOtp(e.target.value)} inputMode="numeric" />
                </div>
              </div>
              <div className="hlm-dlogin-row">
                <div className="hlm-dlogin-field">
                  <TextField
                    compact
                    label="New password"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                </div>
                <div className="hlm-dlogin-field">
                  <TextField
                    compact
                    label="Confirm"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                </div>
              </div>
              {resetError ? <Banner tone="danger">{resetError}</Banner> : null}
              {resetInfo ? <Banner tone="success">{resetInfo}</Banner> : null}
              <Button className="hlm-dlogin-cta" type="submit" size="lg" fullWidth disabled={resetBusy} style={styles.cta}>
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
            </form>
          ) : null}

          {mode === 'login' && !pendingLogin ? (
            <div className="hlm-dlogin-row">
              <Link to="/driver-register" style={styles.registerLink}>
                Hire driver? Register KYC
              </Link>
              <Link to="/tech-register" style={styles.registerLink}>
                Technician / InstaAssist
              </Link>
            </div>
          ) : null}

          <p style={styles.agree}>By signing in you agree to Terms, Privacy and Refund policies.</p>
          <LegalLinks
            compact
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
  shell: {
    background:
      'radial-gradient(1200px 520px at 8% -10%, #D8F5DE 0%, transparent 55%), radial-gradient(900px 480px at 110% 10%, #FFF3B0 0%, transparent 46%), #F3F6F4',
  },
  hero: {
    position: 'relative',
    overflow: 'hidden',
    background: 'linear-gradient(160deg, #064E16 0%, #009111 48%, #149A2C 78%, #C9A227 130%)',
    color: '#fff',
    display: 'grid',
    alignContent: 'end',
    gap: '0.28rem',
    boxShadow: '0 18px 40px rgba(6, 78, 22, 0.28)',
  },
  orbA: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: '50%',
    right: -40,
    top: -50,
    background: 'radial-gradient(circle, rgba(247,206,70,0.55) 0%, rgba(247,206,70,0) 70%)',
    pointerEvents: 'none',
  },
  orbB: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: '50%',
    left: -36,
    bottom: -40,
    background: 'radial-gradient(circle, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0) 70%)',
    pointerEvents: 'none',
  },
  heroTop: {
    position: 'relative',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '0.45rem',
    minWidth: 0,
  },
  heroChip: {
    flexShrink: 0,
    background: '#F7CE46',
    color: '#1A1C1A',
    fontSize: '0.66rem',
    fontWeight: 800,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    borderRadius: 999,
    padding: '0.18rem 0.48rem',
  },
  heroKicker: {
    position: 'relative',
    margin: '0.2rem 0 0',
    fontFamily: 'var(--font-display)',
    fontSize: '0.7rem',
    fontWeight: 700,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: '#F7CE46',
  },
  heroTitle: {
    position: 'relative',
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: 'clamp(1.35rem, 5.4vw, 1.85rem)',
    fontWeight: 800,
    lineHeight: 1.12,
    letterSpacing: '-0.03em',
  },
  heroSub: {
    position: 'relative',
    margin: 0,
    fontFamily: 'var(--font-body)',
    opacity: 0.92,
    fontSize: '0.8rem',
    fontWeight: 500,
    lineHeight: 1.35,
  },
  chipRow: { position: 'relative', display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginTop: '0.2rem' },
  pill: {
    fontSize: '0.68rem',
    fontWeight: 800,
    padding: '0.18rem 0.48rem',
    borderRadius: 999,
    border: '1px solid rgba(255,255,255,0.28)',
    background: 'rgba(255,255,255,0.12)',
  },
  card: {
    background: 'rgba(255,255,255,0.96)',
    border: '1px solid rgba(228,231,234,0.9)',
    boxShadow: '0 16px 40px rgba(16, 24, 16, 0.08)',
    padding: '0.85rem 0.9rem 0.8rem',
    display: 'grid',
    gap: '0.45rem',
    alignContent: 'start',
    minWidth: 0,
  },
  form: { display: 'grid', gap: '0.42rem', minWidth: 0 },
  cardHead: { display: 'grid', gap: '0.08rem' },
  title: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: '1.35rem',
    fontWeight: 800,
    letterSpacing: '-0.03em',
  },
  sub: { margin: 0, color: 'var(--text-muted)', fontSize: '0.8rem', fontWeight: 600, lineHeight: 1.35 },
  otpRow: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto',
    gap: '0.45rem',
    alignItems: 'end',
  },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: '0.25rem 0.75rem',
    alignItems: 'center',
  },
  linkBtn: {
    background: 'none',
    border: 'none',
    padding: 0,
    color: 'var(--accent-hover)',
    fontWeight: 700,
    fontSize: '0.82rem',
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
  agree: { margin: 0, color: 'var(--text-muted)', fontSize: '0.72rem', fontWeight: 600, lineHeight: 1.35 },
  roleLabel: {
    display: 'grid',
    gap: '0.28rem',
    fontSize: '0.78rem',
    color: 'var(--text-muted)',
    fontWeight: 600,
  },
  roleSelect: {
    width: '100%',
    padding: '0.5rem 0.7rem',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    fontSize: '0.95rem',
    minHeight: 'var(--touch-min)',
  },
  registerLink: {
    display: 'grid',
    placeItems: 'center',
    minHeight: 40,
    padding: '0.4rem 0.45rem',
    borderRadius: 10,
    border: '1px dashed color-mix(in srgb, var(--accent) 55%, var(--border))',
    background: 'color-mix(in srgb, var(--accent) 6%, var(--bg))',
    color: 'var(--accent-hover)',
    fontWeight: 800,
    fontSize: '0.78rem',
    textDecoration: 'none',
    textAlign: 'center',
    lineHeight: 1.25,
  },
  cta: {
    boxShadow: '0 10px 22px rgba(12, 131, 31, 0.28)',
  },
};
