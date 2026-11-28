import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { loginBuyer, loginBuyerWithSmsOtp, registerBuyer } from '../api/authApi';
import { getAuthLoginConfig, requestLoginOtp, requestRegisterOtp } from '../api/loginOtpApi';
import {
  getPublicPlatformSettings,
  type PublicPlatformSettingsVm,
} from '../api/platformSettingsApi';
import { useAuth } from '@/shared/auth/AuthContext';
import { ApiError } from '@/shared/api/http';

const OTP_RESEND_COOLDOWN_MS = 30_000;

function useOtpResendCooldown() {
  const [untilMs, setUntilMs] = useState(0);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (untilMs <= Date.now()) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [untilMs]);

  const remainingSec = useMemo(() => {
    if (untilMs <= Date.now()) return 0;
    return Math.max(1, Math.ceil((untilMs - Date.now()) / 1000));
  }, [untilMs, tick]);
  const onCooldown = remainingSec > 0;

  const start = useCallback(() => {
    setUntilMs(Date.now() + OTP_RESEND_COOLDOWN_MS);
  }, []);

  const reset = useCallback(() => {
    setUntilMs(0);
  }, []);

  return { remainingSec, onCooldown, start, reset };
}

export function useAuthForms() {
  const { setSession } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [referralCode, setReferralCode] = useState(() => searchParams.get('ref')?.trim() ?? '');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [legalVersion, setLegalVersion] = useState(1);
  const [publicSettings, setPublicSettings] = useState<PublicPlatformSettingsVm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [otp, setOtp] = useState('');
  const [otpStep, setOtpStep] = useState(false);
  const [loginChallengeId, setLoginChallengeId] = useState<string | null>(null);
  const [registerOtpSent, setRegisterOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [passwordlessLogin, setPasswordlessLogin] = useState(false);
  const [loginOtpSent, setLoginOtpSent] = useState(false);
  const registerOtpCooldown = useOtpResendCooldown();
  const loginOtpCooldown = useOtpResendCooldown();

  useEffect(() => {
    void getPublicPlatformSettings()
      .then(setPublicSettings)
      .catch(() => setPublicSettings(null));
    void getAuthLoginConfig()
      .then((cfg) => setPasswordlessLogin(cfg.passwordlessLogin === true))
      .catch(() => setPasswordlessLogin(false));
  }, []);

  useEffect(() => {
    const ref = searchParams.get('ref')?.trim();
    if (ref) {
      setReferralCode(ref);
      setMode('register');
    }
  }, [searchParams]);

  useEffect(() => {
    registerOtpCooldown.reset();
    setRegisterOtpSent(false);
  }, [phone]);

  useEffect(() => {
    loginOtpCooldown.reset();
    setLoginOtpSent(false);
    setLoginChallengeId(null);
    setOtpStep(false);
  }, [phone]);

  async function sendLoginOtp() {
    if (loginOtpCooldown.onCooldown) return;
    setError(null);
    setSendingOtp(true);
    try {
      const flow = await requestLoginOtp(phone.trim());
      if (flow.step === 'ACTIVATION_REQUIRED') {
        setError(flow.message ?? 'Activate your account first.');
        return;
      }
      if (flow.step === 'OTP_REQUIRED' && flow.loginChallengeId) {
        setLoginChallengeId(flow.loginChallengeId);
        setOtpStep(true);
        setLoginOtpSent(true);
        setError(null);
        loginOtpCooldown.start();
        return;
      }
      setError(flow.message ?? 'Could not send SMS code');
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not send SMS code');
    } finally {
      setSendingOtp(false);
    }
  }

  async function sendRegisterOtp() {
    if (registerOtpCooldown.onCooldown) return;
    setError(null);
    setSendingOtp(true);
    try {
      await requestRegisterOtp(phone.trim(), referralCode.trim() || undefined);
      setRegisterOtpSent(true);
      registerOtpCooldown.start();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not send OTP');
    } finally {
      setSendingOtp(false);
    }
  }

  async function submit() {
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'register') {
        if (!acceptedTerms) {
          setError('Read and accept Terms, Privacy, and Refund policy to register');
          return;
        }
        if (!registerOtpSent) {
          setError('Send SMS code to your phone before registering');
          return;
        }
        await registerBuyer({
          phone: phone.trim(),
          password,
          firstName,
          lastName,
          acceptedTerms: true,
          acceptedLegalVersion: legalVersion,
          referralCode: referralCode.trim() || undefined,
          otp: otp.trim(),
        });
        setMode('login');
        setRegisterOtpSent(false);
        setOtp('');
        setError('Account created. Sign in with your phone and password.');
        return;
      }
      if (mode !== 'login') {
        return;
      }
      if (passwordlessLogin) {
        if (!loginOtpSent || !loginChallengeId) {
          setError('Tap Send code to get an SMS login OTP');
          return;
        }
        if (!otp.trim()) {
          setError('Enter the SMS code sent to your phone');
          return;
        }
        const session = await loginBuyerWithSmsOtp(phone.trim(), loginChallengeId, otp.trim());
        setSession(session);
        navigate('/welcome', { replace: true });
        return;
      }
      if (otpStep && loginChallengeId) {
        const session = await loginBuyer(phone.trim(), password, loginChallengeId, otp.trim());
        setSession(session);
        navigate('/welcome', { replace: true });
        return;
      }
      try {
        const session = await loginBuyer(phone.trim(), password);
        setSession(session);
        navigate('/welcome', { replace: true });
      } catch (err: unknown) {
        if (err instanceof Error && err.message === 'OTP_REQUIRED') {
          const challengeId = (err as Error & { loginChallengeId?: string }).loginChallengeId;
          if (challengeId) {
            setLoginChallengeId(challengeId);
            setOtpStep(true);
            setError('Enter the SMS code sent to your phone.');
            return;
          }
        }
        throw err;
      }
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Auth failed');
    } finally {
      setSubmitting(false);
    }
  }

  return {
    mode,
    setMode,
    phone,
    setPhone,
    password,
    setPassword,
    firstName,
    setFirstName,
    lastName,
    setLastName,
    acceptedTerms,
    setAcceptedTerms,
    setLegalVersion,
    publicSettings,
    referralCode,
    setReferralCode,
    error,
    setError,
    submitting,
    submit,
    otp,
    setOtp,
    otpStep,
    setOtpStep,
    sendRegisterOtp,
    sendLoginOtp,
    sendingOtp,
    registerOtpSent,
    loginOtpSent,
    passwordlessLogin,
    registerOtpCooldownSec: registerOtpCooldown.remainingSec,
    registerOtpOnCooldown: registerOtpCooldown.onCooldown,
    loginOtpCooldownSec: loginOtpCooldown.remainingSec,
    loginOtpOnCooldown: loginOtpCooldown.onCooldown,
  };
}