import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BrandMark } from '@hlm-brand';
import { LoginThemeCorner } from '@hlm-theme';
import { LegalLinks } from '@hlm-legal';
import { otpSendButtonLabel, useOtpSendCooldown } from '@hlm-otp';
import { Banner, Button, TextField } from '@/shared/ui';
import { login } from '@/features/auth/api/authApi';
import { saveSession } from '@/shared/auth/session';
import {
  fetchTownDriverHireRegisterSettings,
  registerDriver,
  requestDriverRegisterOtp,
  verifyDriverRegisterOtp,
  submitDriverTownRequest,
  updateDriverKyc,
  uploadKycPhoto,
  type DriverHireAcceptRechargePlanVm,
} from '../api/driverHireDriverApi';
import { DriverKycFilePick } from '../components/DriverKycFilePick';
import { listActiveTownsForRegistration, type PublicTownVm } from '@/features/towns/api/publicTownsApi';

type FormKey =
  | 'phone'
  | 'password'
  | 'townId'
  | 'displayName'
  | 'emergencyContactName'
  | 'emergencyContactPhone'
  | 'aadhaarNumber'
  | 'drivingLicenseNumber'
  | 'drivingLicenseValidUntil'
  | 'subscriptionPlan';

function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const STEPS = ['Account', 'Identity', 'Documents'] as const;
type Step = (typeof STEPS)[number];

/** Select value when the driver's town is not on the platform yet. */
export const TOWN_OTHER_VALUE = '__other__';

export function DriverRegisterPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>('Account');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aadhaarFile, setAadhaarFile] = useState<File | null>(null);
  const [dlFile, setDlFile] = useState<File | null>(null);
  const [towns, setTowns] = useState<PublicTownVm[]>([]);
  const [townsLoading, setTownsLoading] = useState(true);
  const [townsError, setTownsError] = useState<string | null>(null);
  const [requestedTownName, setRequestedTownName] = useState('');
  const [registerOtp, setRegisterOtp] = useState('');
  const [registerOtpSent, setRegisterOtpSent] = useState(false);
  const [registerOtpVerified, setRegisterOtpVerified] = useState(false);
  const [registerChallengeId, setRegisterChallengeId] = useState<string | null>(null);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const registerOtpCooldown = useOtpSendCooldown();
  const [townHireBilling, setTownHireBilling] = useState<{
    subscriptionModeEnabled: boolean;
    acceptRechargePlans: DriverHireAcceptRechargePlanVm[];
    monthly: number;
    yearly: number;
  } | null>(null);
  const [townHireBillingLoading, setTownHireBillingLoading] = useState(false);
  const [form, setForm] = useState<Record<FormKey, string>>({
    phone: '',
    password: '',
    townId: '',
    displayName: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    aadhaarNumber: '',
    drivingLicenseNumber: '',
    drivingLicenseValidUntil: '',
    subscriptionPlan: 'MONTHLY',
  });

  function setField(key: FormKey, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  useEffect(() => {
    let cancelled = false;
    setTownsLoading(true);
    setTownsError(null);
    void (async () => {
      try {
        const items = await listActiveTownsForRegistration();
        if (!cancelled) {
          setTowns(items);
          setForm((f) => {
            if (f.townId && items.some((t) => t.id === f.townId)) return f;
            if (items.length === 1) return { ...f, townId: items[0].id };
            return f;
          });
        }
      } catch (err) {
        if (!cancelled) {
          setTowns([]);
          setTownsError(err instanceof Error ? err.message : 'Could not load towns');
        }
      } finally {
        if (!cancelled) setTownsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!form.townId || form.townId === TOWN_OTHER_VALUE) {
      setTownHireBilling(null);
      return;
    }
    let cancelled = false;
    setTownHireBillingLoading(true);
    void (async () => {
      try {
        const billing = await fetchTownDriverHireRegisterSettings(form.townId);
        if (!cancelled) setTownHireBilling(billing);
      } catch {
        if (!cancelled) setTownHireBilling(null);
      } finally {
        if (!cancelled) setTownHireBillingLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [form.townId]);

  const stepIndex = STEPS.indexOf(step);
  const subscriptionRegisterMode = townHireBilling?.subscriptionModeEnabled === true;
  const isOtherTown = form.townId === TOWN_OTHER_VALUE;

  function validateStep(current: Step): string | null {
    if (current === 'Account') {
      if (!/^[6-9]\d{9}$/.test(form.phone.trim())) return 'Enter a valid 10-digit mobile';
      if (!isOtherTown && form.password.length < 8) return 'Password must be at least 8 characters';
      if (!form.townId.trim()) return 'Select your town';
      if (isOtherTown) {
        if (requestedTownName.trim().length < 2) return 'Enter your town or city name';
      } else if (!towns.some((t) => t.id === form.townId)) {
        return 'Select a valid town';
      }
      if (!form.displayName.trim()) return 'Enter your name';
      if (!isOtherTown) {
        if (!registerOtpVerified) return 'Send OTP, then tap Verify before continuing';
        if (registerOtp.trim().length < 4) return 'Enter the SMS code sent to your phone';
      }
    }
    if (current === 'Identity') {
      if (!form.emergencyContactName.trim()) return 'Emergency contact name required';
      if (!/^[6-9]\d{9}$/.test(form.emergencyContactPhone.trim())) return 'Valid emergency mobile required';
      if (!/^\d{12}$/.test(form.aadhaarNumber.trim())) return 'Aadhaar must be 12 digits';
      if (!form.drivingLicenseNumber.trim()) return 'Driving licence number required';
      if (!form.drivingLicenseValidUntil.trim()) return 'Enter licence valid-to date';
      if (form.drivingLicenseValidUntil < todayIso()) {
        return 'Licence valid-to date cannot be in the past';
      }
    }
    if (current === 'Documents' && !isOtherTown) {
      if (!registerOtpVerified || !registerChallengeId) return 'Phone verification expired — go back and verify OTP';
      if (!aadhaarFile || !dlFile) return 'Upload both ID photos';
    }
    return null;
  }

  function goNext() {
    const msg = validateStep(step);
    if (msg) {
      setError(msg);
      return;
    }
    setError(null);
    const next = STEPS[stepIndex + 1];
    if (next) setStep(next);
  }

  function goBack() {
    setError(null);
    const prev = STEPS[stepIndex - 1];
    if (prev) setStep(prev);
    else navigate('/login');
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const msg = validateStep('Documents');
    if (msg) {
      setError(msg);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (isOtherTown) {
        await submitDriverTownRequest({
          requestedTownName: requestedTownName.trim(),
          phone: form.phone.trim(),
          displayName: form.displayName.trim(),
          emergencyContactName: form.emergencyContactName.trim(),
          emergencyContactPhone: form.emergencyContactPhone.trim(),
          aadhaarNumber: form.aadhaarNumber.trim(),
          drivingLicenseNumber: form.drivingLicenseNumber.trim(),
          drivingLicenseValidUntil: form.drivingLicenseValidUntil,
          subscriptionPlan: form.subscriptionPlan,
        });
        navigate('/login', {
          replace: true,
          state: {
            notice: `Request received for ${requestedTownName.trim()}. We will contact you when driver hire opens there.`,
          },
        });
        return;
      }
      await registerDriver({
        ...form,
        registerChallengeId,
      });
      const session = await login(form.phone, form.password, 'HIRE_DRIVER');
      const token = session.accessToken;
      const [aadhaarMediaId, dlMediaId] = await Promise.all([
        uploadKycPhoto(token, aadhaarFile!),
        uploadKycPhoto(token, dlFile!),
      ]);
      await updateDriverKyc(token, aadhaarMediaId, dlMediaId);
      saveSession(session);
      navigate('/hire-driver', {
        replace: true,
        state: { notice: 'Registered — wait for admin approval before going online.' },
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Registration failed';
      setError(
        message.includes('Photo') || message.includes('upload') || message.includes('KYC')
          ? `${message} Your driver profile may already exist — sign in and upload ID photos from the driver home page.`
          : message,
      );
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
          <h1 style={styles.heroTitle}>Become a hire driver</h1>
          <p style={styles.heroSub}>
            Buyer trip hire · Admin verifies KYC · Subscription before going online
          </p>
        </div>

        <div style={styles.card}>
          <StepRail active={step} />

          <form
            onSubmit={(e) => {
              if (step === 'Documents') void submit(e);
              else {
                e.preventDefault();
                goNext();
              }
            }}
            style={styles.form}
          >
            {step === 'Account' ? (
              <>
                <h2 style={styles.stepTitle}>Create login</h2>
                <TextField
                  label="Mobile number"
                  value={form.phone}
                  onChange={(e) => {
                    setField('phone', e.target.value);
                    setRegisterOtpSent(false);
                    setRegisterOtpVerified(false);
                    setRegisterChallengeId(null);
                    setRegisterOtp('');
                    registerOtpCooldown.reset();
                  }}
                  maxLength={10}
                  inputMode="numeric"
                  autoComplete="tel"
                />
                {!isOtherTown ? (
                  <>
                    <TextField
                      label="Password"
                      type="password"
                      value={form.password}
                      onChange={(e) => setField('password', e.target.value)}
                      minLength={8}
                      autoComplete="current-password"
                    />
                    <div style={styles.otpRow}>
                      <TextField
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
                          !/^[6-9]\d{9}$/.test(form.phone.trim())
                        }
                        onClick={() => {
                          if (registerOtpCooldown.onCooldown) return;
                          setSendingOtp(true);
                          void requestDriverRegisterOtp(form.phone.trim())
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
                          !/^[6-9]\d{9}$/.test(form.phone.trim())
                        }
                        onClick={() => {
                          setVerifyingOtp(true);
                          setError(null);
                          void verifyDriverRegisterOtp(form.phone.trim(), registerOtp.trim())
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
                      <Banner tone="success">Phone verified — you can continue with KYC at your pace.</Banner>
                    ) : null}
                    <p style={styles.otherHint}>
                      Already on KoyaKart with this number (buyer, vendor, hub, agent)? Use your existing password —
                      we add hire-driver to the same login; choose <strong>Hire driver</strong> at sign-in.
                    </p>
                  </>
                ) : (
                  <p style={styles.otherHint}>
                    No account yet — you&apos;ll set a password when we launch hire-a-driver in your town.
                  </p>
                )}
                <label style={styles.selectLabel}>
                  <span>Town</span>
                  <select
                    style={{
                      ...styles.select,
                      ...(townsLoading ? { opacity: 0.7 } : null),
                    }}
                    value={form.townId}
                    disabled={townsLoading}
                    onChange={(e) => setField('townId', e.target.value)}
                    required
                  >
                    <option value="">
                      {townsLoading ? 'Loading towns…' : 'Select your town'}
                    </option>
                    {towns.map((town) => (
                      <option key={town.id} value={town.id}>
                        {town.displayName}
                      </option>
                    ))}
                    <option value={TOWN_OTHER_VALUE}>Other — my town is not listed</option>
                  </select>
                </label>
                {isOtherTown ? (
                  <TextField
                    label="Town or city name"
                    value={requestedTownName}
                    onChange={(e) => setRequestedTownName(e.target.value)}
                    placeholder="e.g. Tenali, Ongole"
                  />
                ) : null}
                {townsError ? <Banner tone="danger">{townsError}</Banner> : null}
                <TextField
                  label="Full name"
                  value={form.displayName}
                  onChange={(e) => setField('displayName', e.target.value)}
                  autoComplete="name"
                />
              </>
            ) : null}

            {step === 'Identity' ? (
              <>
                <h2 style={styles.stepTitle}>Identity &amp; safety</h2>
                <TextField
                  label="Emergency contact name"
                  value={form.emergencyContactName}
                  onChange={(e) => setField('emergencyContactName', e.target.value)}
                />
                <TextField
                  label="Emergency mobile"
                  value={form.emergencyContactPhone}
                  onChange={(e) => setField('emergencyContactPhone', e.target.value)}
                  maxLength={10}
                  inputMode="numeric"
                />
                <TextField
                  label="Aadhaar number"
                  value={form.aadhaarNumber}
                  onChange={(e) => setField('aadhaarNumber', e.target.value)}
                  maxLength={12}
                  inputMode="numeric"
                />
                <TextField
                  label="Driving licence number"
                  value={form.drivingLicenseNumber}
                  onChange={(e) => setField('drivingLicenseNumber', e.target.value)}
                />
                <label style={styles.selectLabel}>
                  <span>Licence valid to</span>
                  <input
                    type="date"
                    style={styles.select}
                    value={form.drivingLicenseValidUntil}
                    min={todayIso()}
                    onChange={(e) => setField('drivingLicenseValidUntil', e.target.value)}
                    required
                  />
                </label>
              </>
            ) : null}

            {step === 'Documents' ? (
              <>
                <h2 style={styles.stepTitle}>{isOtherTown ? 'Plan preference' : 'Photos & plan'}</h2>
                {isOtherTown ? (
                  <Banner tone="success">
                    ID photos and full registration happen when we enable driver hire in {requestedTownName.trim() || 'your town'}.
                  </Banner>
                ) : (
                  <>
                    <DriverKycFilePick
                      label="Aadhaar photo"
                      hint="Clear photo of front"
                      file={aadhaarFile}
                      onPick={setAadhaarFile}
                      idPrefix="reg"
                    />
                    <DriverKycFilePick
                      label="Driving licence photo"
                      hint="Clear photo of licence"
                      file={dlFile}
                      onPick={setDlFile}
                      idPrefix="reg"
                    />
                  </>
                )}
                {townHireBillingLoading ? (
                  <p style={styles.mutedInline}>Loading town billing…</p>
                ) : subscriptionRegisterMode ? (
                  <label style={styles.selectLabel}>
                    <span>Subscription plan</span>
                    <select
                      style={styles.select}
                      value={form.subscriptionPlan}
                      onChange={(e) => setField('subscriptionPlan', e.target.value)}
                    >
                      <option value="MONTHLY">
                        Monthly
                        {townHireBilling && townHireBilling.monthly > 0
                          ? ` — ₹${townHireBilling.monthly.toLocaleString('en-IN')} after approval`
                          : ' (pay after approval)'}
                      </option>
                      <option value="YEARLY">
                        Yearly
                        {townHireBilling && townHireBilling.yearly > 0
                          ? ` — ₹${townHireBilling.yearly.toLocaleString('en-IN')} after approval`
                          : ' (pay after approval)'}
                      </option>
                    </select>
                  </label>
                ) : (
                  <section style={styles.packSection} aria-label="Accept top-up packs">
                    <Banner tone="info">
                      This town does not use monthly/yearly subscription. After admin approves you, top up{' '}
                      <strong>accept credits</strong> (1 credit per trip you accept) from the packs below.
                    </Banner>
                    {(townHireBilling?.acceptRechargePlans.length ?? 0) > 0 ? (
                      <table style={styles.packTable}>
                        <thead>
                          <tr>
                            <th style={styles.packTh}>Pack</th>
                            <th style={styles.packTh}>Pay</th>
                            <th style={styles.packTh}>Credits</th>
                          </tr>
                        </thead>
                        <tbody>
                          {townHireBilling!.acceptRechargePlans.map((plan) => (
                            <tr key={plan.id || `${plan.amountInr}-${plan.acceptCredits}`}>
                              <td style={styles.packTd}>{plan.label?.trim() || 'Accept pack'}</td>
                              <td style={styles.packTd}>₹{plan.amountInr.toLocaleString('en-IN')}</td>
                              <td style={styles.packTd}>{plan.acceptCredits}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <p style={styles.mutedInline}>
                        Top-up packs are not configured yet — hub or admin will share pricing after approval.
                      </p>
                    )}
                    <p style={styles.mutedInline}>
                      You pay for packs in the driver app after approval (in-app purchase coming soon; hub can top up
                      meanwhile).
                    </p>
                  </section>
                )}
              </>
            ) : null}

            {error ? (
              <Banner tone="danger">
                <div>{error}</div>
                {error.includes('buyer account') || error.toLowerCase().includes('wrong password') ? (
                  <p style={styles.resetHint}>
                    <Link
                      to="/login"
                      state={{ openForgot: true, phone: form.phone.trim() }}
                      style={styles.resetLink}
                    >
                      Reset password with OTP
                    </Link>
                    , then come back and start from step Account with the new password.
                  </p>
                ) : null}
              </Banner>
            ) : null}

            <div style={styles.actions}>
              <Button type="button" variant="ghost" onClick={goBack} disabled={busy}>
                {stepIndex === 0 ? 'Cancel' : 'Back'}
              </Button>
              {step === 'Documents' ? (
                <Button size="lg" disabled={busy} type="submit">
                  {busy ? 'Submitting…' : isOtherTown ? 'Submit town request' : 'Submit registration'}
                </Button>
              ) : (
                <Button size="lg" type="submit">
                  Continue
                </Button>
              )}
            </div>
          </form>

          <p style={styles.agree}>By registering you agree to Terms, Privacy and Refund policies.</p>
          <LegalLinks />
        </div>
      </div>
    </div>
  );
}

function StepRail({ active }: { active: Step }) {
  return (
    <div style={styles.rail} role="tablist" aria-label="Registration steps">
      {STEPS.map((name, i) => {
        const idx = STEPS.indexOf(active);
        const done = i < idx;
        const current = name === active;
        return (
          <div key={name} style={styles.railItem} aria-current={current ? 'step' : undefined}>
            <span
              style={{
                ...styles.railDot,
                ...(done || current ? styles.railDotOn : null),
              }}
            >
              {done ? '✓' : i + 1}
            </span>
            <span style={{ ...styles.railLabel, ...(current ? styles.railLabelOn : null) }}>{name}</span>
          </div>
        );
      })}
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  page: {
    minHeight: '100dvh',
    padding: '0 1rem 2rem',
    background:
      'linear-gradient(180deg, color-mix(in srgb, var(--accent) 6%, var(--bg)) 0%, var(--bg) 12rem)',
  },
  topBar: {
    maxWidth: 540,
    margin: '0 auto',
    padding: '0.85rem 0 0.25rem',
  },
  back: {
    fontSize: '0.88rem',
    fontWeight: 700,
    color: 'var(--accent-hover)',
    textDecoration: 'none',
  },
  stack: {
    maxWidth: 540,
    margin: '0 auto',
    display: 'grid',
    gap: '1rem',
  },
  hero: {
    background: 'linear-gradient(155deg, #064E16 0%, #009111 55%, #149A2C 100%)',
    color: 'var(--text-inverse)',
    borderRadius: 'var(--radius-xl)',
    padding: '1.5rem 1.35rem',
    boxShadow: 'var(--shadow-elevated)',
    display: 'grid',
    gap: '0.35rem',
  },
  heroTitle: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: '1.65rem',
    fontWeight: 800,
    lineHeight: 1.2,
  },
  heroSub: { margin: 0, opacity: 0.92, fontSize: '0.9rem', lineHeight: 1.45 },
  card: {
    background: 'var(--bg-elevated)',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius-xl)',
    boxShadow: 'var(--shadow-soft)',
    padding: '1.35rem 1.25rem 1.5rem',
    display: 'grid',
    gap: '1rem',
  },
  rail: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: '0.35rem',
    padding: '0.35rem',
    borderRadius: 12,
    background: 'color-mix(in srgb, var(--border) 35%, var(--bg))',
  },
  railItem: { display: 'grid', justifyItems: 'center', gap: '0.25rem', textAlign: 'center' },
  railDot: {
    width: 28,
    height: 28,
    borderRadius: 999,
    display: 'grid',
    placeItems: 'center',
    fontSize: '0.8rem',
    fontWeight: 800,
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text-muted)',
  },
  railDotOn: {
    background: 'var(--accent)',
    borderColor: 'var(--accent)',
    color: '#fff',
  },
  railLabel: { fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)' },
  railLabelOn: { color: 'var(--text)', fontWeight: 800 },
  form: { display: 'grid', gap: '0.85rem' },
  otpRow: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto auto',
    gap: '0.5rem',
    alignItems: 'end',
  },
  stepTitle: {
    margin: 0,
    fontFamily: 'var(--font-display)',
    fontSize: '1.2rem',
    fontWeight: 800,
  },
  selectLabel: {
    display: 'grid',
    gap: '0.35rem',
    fontSize: '0.88rem',
    color: 'var(--text-muted)',
    fontWeight: 600,
  },
  select: {
    width: '100%',
    padding: '0.75rem 0.95rem',
    borderRadius: 'var(--radius-md)',
    border: '1px solid var(--border)',
    background: 'var(--bg-elevated)',
    color: 'var(--text)',
    fontSize: '1rem',
    minHeight: 'var(--touch-min)',
    boxSizing: 'border-box',
  },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '0.65rem',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: '0.25rem',
  },
  agree: { margin: 0, color: 'var(--text-muted)', fontSize: '0.78rem', fontWeight: 600 },
  resetHint: {
    margin: '0.55rem 0 0',
    fontSize: '0.82rem',
    lineHeight: 1.45,
    fontWeight: 600,
  },
  resetLink: {
    fontWeight: 800,
    color: 'var(--accent-hover)',
  },
  otherHint: {
    margin: 0,
    padding: '0.55rem 0.65rem',
    borderRadius: 10,
    background: 'color-mix(in srgb, var(--accent) 8%, var(--bg))',
    border: '1px solid color-mix(in srgb, var(--accent) 25%, var(--border))',
    fontSize: '0.82rem',
    color: 'var(--text-muted)',
    lineHeight: 1.4,
  },
  mutedInline: {
    margin: 0,
    fontSize: '0.82rem',
    color: 'var(--text-muted)',
    lineHeight: 1.45,
  },
  packSection: { display: 'grid', gap: '0.65rem' },
  packTable: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: '0.88rem',
  },
  packTh: {
    textAlign: 'left',
    padding: '0.45rem 0.5rem',
    borderBottom: '1px solid var(--border)',
    color: 'var(--text-muted)',
    fontWeight: 700,
  },
  packTd: {
    padding: '0.5rem 0.5rem',
    borderBottom: '1px solid color-mix(in srgb, var(--border) 70%, transparent)',
  },
};