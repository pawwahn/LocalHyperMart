import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { login } from '../api/authApi';
import { useAuth } from '@/shared/auth/AuthContext';
import { ApiError } from '@/shared/api/http';
import {
  ensureNotificationPermission,
  unlockOrderAlertAudio,
} from '@/features/orders/lib/orderAlertSound';

export function useLoginForm() {
  const { setSession } = useAuth();
  const navigate = useNavigate();
  const [phone, setPhone] = useState('9876500001');
  const [password, setPassword] = useState('password');
  const [loginOtp, setLoginOtp] = useState('111111');
  const [loginOtpStep, setLoginOtpStep] = useState(false);
  const [loginChallengeId, setLoginChallengeId] = useState<string | null>(null);
  const [suggestActivate, setSuggestActivate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    setError(null);
    setSuggestActivate(false);
    setSubmitting(true);
    void unlockOrderAlertAudio();
    void ensureNotificationPermission();
    try {
      if (loginOtpStep && loginChallengeId) {
        const session = await login(phone.trim(), password, loginChallengeId, loginOtp.trim());
        setSession(session);
        await unlockOrderAlertAudio();
        navigate('/dashboard', { replace: true });
        return;
      }
      try {
        const session = await login(phone.trim(), password);
        setSession(session);
        await unlockOrderAlertAudio();
        navigate('/dashboard', { replace: true });
      } catch (err: unknown) {
        if (err instanceof Error && err.message === 'OTP_REQUIRED') {
          const challengeId = (err as Error & { loginChallengeId?: string }).loginChallengeId;
          if (challengeId) {
            setLoginChallengeId(challengeId);
            setLoginOtpStep(true);
            setError('Enter the SMS code sent to your phone.');
            return;
          }
        }
        if (err instanceof Error && /activate/i.test(err.message)) {
          setSuggestActivate(true);
        }
        throw err;
      }
    } catch (err) {
      const message = err instanceof ApiError || err instanceof Error ? err.message : 'Login failed';
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return {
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
  };
}