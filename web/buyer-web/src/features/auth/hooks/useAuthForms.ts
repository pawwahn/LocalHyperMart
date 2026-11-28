import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { clearRegisterDraft, readRegisterDraft, writeRegisterDraft } from '../registerDraft';
import { loginBuyer, loginBuyerWithSmsOtp, registerBuyer } from '../api/authApi';
import { getAuthLoginConfig, requestLoginOtp, requestRegisterOtp } from '../api/loginOtpApi';
import {
  getPublicPlatformSettings,
  type PublicPlatformSettingsVm,
} from '../api/platformSettingsApi';
import { useAuth } from '@/shared/auth/AuthContext';
import { ApiError } from '@/shared/api/http';

const OTP_RESEND_COOLDOWN_MS = 30_000;

export const BUYER_REGISTER_FLOW_KEY = 'hlm.buyer.registerFlow';

function readRegisterFlow(): boolean {
  try {
    return sessionStorage.getItem(BUYER_REGISTER_FLOW_KEY) === '1';
  } catch {
    return false;
  }
}

function writeRegisterFlow(on: boolean) {
  try {
    if (on) sessionStorage.setItem(BUYER_REGISTER_FLOW_KEY, '1');
    else sessionStorage.removeItem(BUYER_REGISTER_FLOW_KEY);
  } catch {
    /* storage blocked */
  }
}

function initialAuthMode(searchParams: URLSearchParams): 'login' | 'register' {
  if (searchParams.get('ref')?.trim()) return 'register';
  if (searchParams.get('mode') === 'register') return 'register';
  if (readRegisterFlow()) return 'register';
  return 'login';
}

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
  const registerOnMount = initialAuthMode(searchParams) === 'register';
  const savedDraft = registerOnMount ? readRegisterDraft() : null;
  const [mode, setModeState] = useState<'login' | 'register'>(() => initialAuthMode(searchParams));
  const [referralCode, setReferralCode] = useState(
    () => searchParams.get('ref')?.trim() || savedDraft?.referralCode || '',
  );
  const [phone, setPhone] = useState(() => savedDraft?.phone ?? '');
  const [password, setPassword] = useState(() => savedDraft?.password ?? '');
  const [firstName, setFirstName] = useState(() => savedDraft?.firstName ?? '');
  const [lastName, setLastName] = useState(() => savedDraft?.lastName ?? '');
  const [acceptedTerms, setAcceptedTerms] = useState(() => savedDraft?.acceptedTerms ?? false);
  const [termsRead, setTermsRead] = useState(() => savedDraft?.termsRead ?? false);
  const [legalVersion, setLegalVersion] = useState(1);
  const [publicSettings, setPublicSettings] = useState<PublicPlatformSettingsVm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [otp, setOtp] = useState(() => savedDraft?.otp ?? '');
  const [otpStep, setOtpStep] = useState(false);
  const [loginChallengeId, setLoginChallengeId] = useState<string | null>(null);
  const [registerOtpSent, setRegisterOtpSent] = useState(() => savedDraft?.registerOtpSent ?? false);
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

  const applyRegisterDraft = useCallback(() => {
    const d = readRegisterDraft();
    if (!d) return;
    setFirstName(d.firstName);
    setLastName(d.lastName);
    setPhone(d.phone);
    setPassword(d.password);
    setReferralCode((prev) => prev || d.referralCode);
    setOtp(d.otp);
    setAcceptedTerms(d.acceptedTerms);
    setTermsRead(d.termsRead);
    setRegisterOtpSent(d.registerOtpSent);
  }, []);

  const setMode = useCallback(
    (next: 'login' | 'register') => {
      writeRegisterFlow(next === 'register');
      setModeState(next);
      if (next === 'register') {
        applyRegisterDraft();
      }
      if (searchParams.has('mode')) {
        navigate('/login', { replace: true });
      }
    },
    [applyRegisterDraft, navigate, searchParams],
  );

  const draftRef = useRef({
    firstName: '',
    lastName: '',
    phone: '',
    password: '',
    referralCode: '',
    otp: '',
    acceptedTerms: false,
    termsRead: false,
    registerOtpSent: false,
  });

  draftRef.current = {
    firstName,
    lastName,
    phone,
    password,
    referralCode,
    otp,
    acceptedTerms,
    termsRead,
    registerOtpSent,
  };

  const persistRegisterDraft = useCallback(() => {
    writeRegisterDraft(draftRef.current);
  }, []);

  const stampRegisterFlow = useCallback(() => {
    writeRegisterFlow(true);
    writeRegisterDraft({ ...draftRef.current, termsRead: true });
  }, []);

  useEffect(() => {
    if (mode !== 'register') return;
    persistRegisterDraft();
  }, [
    mode,
    firstName,
    lastName,
    phone,
    password,
    referralCode,
    otp,
    acceptedTerms,
    termsRead,
    registerOtpSent,
    persistRegisterDraft,
  ]);

  useEffect(() => {
    const ref = searchParams.get('ref')?.trim();
    if (ref) {
      setReferralCode(ref);
      setModeState('register');
      writeRegisterFlow(true);
      return;
    }
    if (searchParams.get('mode') === 'register') {
      writeRegisterFlow(true);
      setModeState('register');
      navigate('/login', { replace: true });
      return;
    }
    if (readRegisterFlow()) {
      setModeState('register');
    }
  }, [searchParams, navigate]);

  const prevPhone = useRef<string | null>(null);
  useEffect(() => {
    if (prevPhone.current === null) {
      prevPhone.current = phone;
      return;
    }
    if (prevPhone.current === phone) return;
    prevPhone.current = phone;
    registerOtpCooldown.reset();
    setRegisterOtpSent(false);
    loginOtpCooldown.reset();
    setLoginOtpSent(false);
    setLoginChallengeId(null);
    setOtpStep(false);
  }, [phone, registerOtpCooldown, loginOtpCooldown]);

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
        writeRegisterFlow(false);
        clearRegisterDraft();
        setModeState('login');
        setRegisterOtpSent(false);
        setOtp('');
        setTermsRead(false);
        setAcceptedTerms(false);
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
    stampRegisterFlow,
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
    termsRead,
    setTermsRead,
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