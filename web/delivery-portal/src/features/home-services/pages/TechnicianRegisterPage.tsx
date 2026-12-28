import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BrandMark } from '@hlm-brand';
import { LoginThemeCorner } from '@hlm-theme';
import { LegalLinks } from '@hlm-legal';
import { otpSendButtonLabel, useOtpSendCooldown } from '@hlm-otp';
import { Banner, Button, TextField } from '@/shared/ui';
import { listActiveTownsForRegistration, type PublicTownVm } from '@/features/towns/api/publicTownsApi';
import {
  applyAsTechnician,
  HOME_SERVICE_SKILLS,
  requestTechnicianRegisterOtp,
  UPI_APPS,
  verifyTechnicianRegisterOtp,
} from '../api/technicianApi';

export function TechnicianRegisterPage() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [towns, setTowns] = useState<PublicTownVm[]>([]);
  const [townsLoading, setTownsLoading] = useState(true);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [townId, setTownId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [skills, setSkills] = useState<string[]>(['INSTA_ASSIST']);
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [bankAccount, setBankAccount] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [upiPhone, setUpiPhone] = useState('');
  const [upiApps, setUpiApps] = useState<string[]>([]);
  const [addressText, setAddressText] = useState('');
  const [registerOtp, setRegisterOtp] = useState('');
  const [registerOtpSent, setRegisterOtpSent] = useState(false);
  const [registerOtpVerified, setRegisterOtpVerified] = useState(false);
  const [registerChallengeId, setRegisterChallengeId] = useState<string | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const registerOtpCooldown = useOtpSendCooldown(60_000);

  useEffect(() => {
    let cancelled = false;
    void listActiveTownsForRegistration()
      .then((items) => {
        if (cancelled) return;
        setTowns(items);
        setTownId((prev) => prev || (items.length === 1 ? items[0].id : ''));
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load towns');
      })
      .finally(() => {
        if (!cancelled) setTownsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function toggleSkill(code: string) {
    setSkills((prev) => (prev.includes(code) ? prev.filter((s) => s !== code) : [...prev, code]));
  }

  function toggleUpiApp(code: string) {
    setUpiApps((prev) => (prev.includes(code) ? prev.filter((s) => s !== code) : [...prev, code]));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!/^[6-9]\d{9}$/.test(phone.trim())) {
      setError('Enter a valid 10-digit mobile');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    if (!townId) {
      setError('Select your town');
      return;
    }
    if (!displayName.trim()) {
      setError('Enter your name');
      return;
    }
    if (skills.length === 0) {
      setError('Pick at least one skill');
      return;
    }
    if (!/^[0-9]{12}$/.test(aadhaarNumber.trim())) {
      setError('Aadhaar must be 12 digits');
      return;
    }
    const bank = bankAccount.trim();
    const ifscCode = ifsc.trim().toUpperCase();
    if (bank && !/^\d{9,18}$/.test(bank)) {
      setError('Bank account must be 9 to 18 digits');
      return;
    }
    if (ifscCode && !/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(ifscCode)) {
      setError('Enter a valid IFSC');
      return;
    }
    if (Boolean(bank) !== Boolean(ifscCode)) {
      setError('Enter both bank account and IFSC, or leave both blank');
      return;
    }
    const upiDigits = upiPhone.replace(/\D/g, '').slice(-10);
    if (upiPhone.trim() && !/^[6-9]\d{9}$/.test(upiDigits)) {
      setError('UPI phone must be a 10-digit mobile');
      return;
    }
    if (upiDigits && upiApps.length === 0) {
      setError('Pick at least one UPI app');
      return;
    }
    if (!upiDigits && upiApps.length > 0) {
      setError('Enter the UPI phone number');
      return;
    }
    if (!bank && !upiDigits) {
      setError('Add UPI phone and an app, or bank account and IFSC');
      return;
    }
    if (!registerOtpVerified || !registerChallengeId) {
      setError('Send OTP, verify your mobile, then submit');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await applyAsTechnician({
        phone: phone.trim(),
        password,
        townId,
        displayName: displayName.trim(),
        skills,
        aadhaarNumber: aadhaarNumber.trim(),
        bankAccount: bank || undefined,
        ifsc: ifscCode || undefined,
        upiPhone: upiDigits || undefined,
        upiApps: upiApps.length ? upiApps : undefined,
        addressText: addressText.trim() || undefined,
        registerChallengeId,
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit application');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={styles.page}>
      <LoginThemeCorner />
      <header style={styles.topBar}>
        <Link to="/login" style={styles.back}>
          ← Sign in
        </Link>
      </header>
      <div style={styles.stack}>
        <div style={styles.hero}>
          <BrandMark variant="login" fallbackName="KoyaKart" />
          <h1 style={styles.heroTitle}>Technician / InstaAssist</h1>
          <p style={styles.heroSub}>Share KYC and payout details. App admin (and hub, if enabled) reviews before jobs.</p>
        </div>
        {done ? (
          <div style={styles.card}>
            <Banner tone="success">
              Application sent. App admin will approve or reject. If hub approval is on, your town hub can also act.
            </Banner>
            <Button size="lg" onClick={() => navigate('/login')}>
              Go to sign in
            </Button>
          </div>
        ) : (
          <form onSubmit={(e) => void submit(e)} style={styles.card}>
            {error ? <Banner tone="danger">{error}</Banner> : null}
            <div style={styles.grid}>
              <TextField
                compact
                label="Mobile"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                maxLength={10}
                inputMode="numeric"
                autoComplete="tel"
              />
              <TextField
                compact
                label="Password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                autoComplete="new-password"
              />
            </div>
            <div style={styles.otpRow}>
              <TextField
                compact
                label="SMS code"
                value={registerOtp}
                onChange={(e) => {
                  setRegisterOtp(e.target.value);
                  setRegisterOtpVerified(false);
                  setRegisterChallengeId(null);
                }}
                inputMode="numeric"
                maxLength={8}
                placeholder="6-digit code"
                autoComplete="one-time-code"
              />
              <Button
                type="button"
                size="md"
                disabled={
                  sendingOtp ||
                  registerOtpCooldown.onCooldown ||
                  !/^[6-9]\d{9}$/.test(phone.trim())
                }
                onClick={() => {
                  if (registerOtpCooldown.onCooldown) return;
                  setSendingOtp(true);
                  setError(null);
                  void requestTechnicianRegisterOtp(phone.trim())
                    .then(() => {
                      setRegisterOtpSent(true);
                      setRegisterOtpVerified(false);
                      setRegisterChallengeId(null);
                      registerOtpCooldown.start();
                    })
                    .catch((err) =>
                      setError(err instanceof Error ? err.message : 'Could not send OTP'),
                    )
                    .finally(() => setSendingOtp(false));
                }}
              >
                {otpSendButtonLabel({
                  sending: sendingOtp,
                  onCooldown: registerOtpCooldown.onCooldown,
                  remainingSec: registerOtpCooldown.remainingSec,
                })}
              </Button>
              <Button
                type="button"
                size="md"
                variant="secondary"
                disabled={
                  verifyingOtp ||
                  !registerOtpSent ||
                  registerOtp.trim().length < 4 ||
                  registerOtpVerified ||
                  !/^[6-9]\d{9}$/.test(phone.trim())
                }
                onClick={() => {
                  setVerifyingOtp(true);
                  setError(null);
                  void verifyTechnicianRegisterOtp(phone.trim(), registerOtp.trim())
                    .then((res) => {
                      setRegisterChallengeId(res.registerChallengeId);
                      setRegisterOtpVerified(true);
                    })
                    .catch((err) =>
                      setError(err instanceof Error ? err.message : 'OTP verification failed'),
                    )
                    .finally(() => setVerifyingOtp(false));
                }}
              >
                {verifyingOtp ? 'Verifying…' : registerOtpVerified ? 'Verified ✓' : 'Verify'}
              </Button>
            </div>
            {registerOtpVerified ? (
              <Banner tone="success">Phone verified — finish KYC and submit.</Banner>
            ) : null}
            <div style={styles.grid}>
              <label style={styles.selectLabel}>
                <span>Town</span>
                <select
                  style={styles.select}
                  value={townId}
                  disabled={townsLoading}
                  onChange={(e) => setTownId(e.target.value)}
                  required
                >
                  <option value="">{townsLoading ? 'Loading…' : 'Select town'}</option>
                  {towns.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.displayName}
                    </option>
                  ))}
                </select>
              </label>
              <TextField
                compact
                label="Full name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                autoComplete="name"
              />
            </div>
            <fieldset style={styles.skills}>
              <legend style={styles.legend}>Skills</legend>
              <div style={styles.skillRow}>
                {HOME_SERVICE_SKILLS.map((s) => (
                  <label key={s.code} style={styles.skillChip}>
                    <input
                      type="checkbox"
                      checked={skills.includes(s.code)}
                      onChange={() => toggleSkill(s.code)}
                    />
                    {s.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <div style={styles.grid}>
              <TextField
                compact
                label="Aadhaar (12 digits)"
                value={aadhaarNumber}
                onChange={(e) => setAadhaarNumber(e.target.value.replace(/\D/g, '').slice(0, 12))}
                maxLength={12}
                inputMode="numeric"
              />
              <TextField
                compact
                label="Bank account (optional)"
                value={bankAccount}
                onChange={(e) => setBankAccount(e.target.value.replace(/\D/g, '').slice(0, 18))}
                inputMode="numeric"
              />
              <TextField
                compact
                label="IFSC (optional)"
                value={ifsc}
                onChange={(e) => setIfsc(e.target.value.toUpperCase())}
                maxLength={11}
              />
              <TextField
                compact
                label="UPI phone"
                value={upiPhone}
                onChange={(e) => setUpiPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                maxLength={10}
                inputMode="numeric"
              />
              <TextField
                compact
                label="Address (optional)"
                value={addressText}
                onChange={(e) => setAddressText(e.target.value)}
              />
            </div>
            <fieldset style={styles.skills}>
              <legend style={styles.legend}>UPI apps</legend>
              <div style={styles.skillRow}>
                {UPI_APPS.map((app) => (
                  <label key={app.code} style={styles.skillChip}>
                    <input
                      type="checkbox"
                      checked={upiApps.includes(app.code)}
                      onChange={() => toggleUpiApp(app.code)}
                    />
                    {app.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <p style={styles.hint}>Bank is optional. Add UPI phone and apps, or bank account and IFSC.</p>
            <Button size="lg" disabled={busy} type="submit">
              {busy ? 'Submitting…' : 'Submit application'}
            </Button>
            <LegalLinks backTo="/login" />
          </form>
        )}
      </div>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  page: {
    minHeight: '100dvh',
    padding: '0 1rem 1.5rem',
    background:
      'linear-gradient(180deg, color-mix(in srgb, var(--accent) 6%, var(--bg)) 0%, var(--bg) 12rem)',
  },
  topBar: { maxWidth: 720, margin: '0 auto', padding: '0.7rem 0 0.2rem' },
  back: { fontSize: '0.88rem', fontWeight: 700, color: 'var(--accent-hover)', textDecoration: 'none' },
  stack: { maxWidth: 720, margin: '0 auto', display: 'grid', gap: '0.7rem' },
  hero: {
    background: 'linear-gradient(155deg, #064E16 0%, #009111 55%, #149A2C 100%)',
    color: 'var(--text-inverse)',
    borderRadius: 'var(--radius-xl)',
    padding: '1.05rem 1.1rem',
    display: 'grid',
    gap: '0.2rem',
  },
  heroTitle: { margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.45rem', fontWeight: 800 },
  heroSub: { margin: 0, opacity: 0.92, fontSize: '0.86rem', lineHeight: 1.4 },
  card: {
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-xl)',
    padding: '0.9rem 0.95rem 1rem',
    display: 'grid',
    gap: '0.55rem',
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: '0.45rem',
  },
  selectLabel: { display: 'grid', gap: '0.28rem', fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 600 },
  select: {
    width: '100%',
    padding: '0.7rem 0.85rem',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    fontSize: '1rem',
    minHeight: 'var(--touch-min)',
    boxSizing: 'border-box',
  },
  skills: { margin: 0, padding: '0.4rem 0.5rem 0.5rem', border: '1px solid var(--border)', borderRadius: 12 },
  legend: { fontSize: '0.78rem', fontWeight: 800, padding: '0 0.25rem' },
  skillRow: { display: 'flex', flexWrap: 'wrap', gap: '0.35rem' },
  skillChip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.3rem',
    padding: '0.28rem 0.5rem',
    borderRadius: 999,
    border: '1px solid var(--border)',
    fontSize: '0.8rem',
    fontWeight: 700,
  },
  hint: { margin: 0, fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 },
  otpRow: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto auto',
    gap: '0.45rem',
    alignItems: 'end',
  },
};
