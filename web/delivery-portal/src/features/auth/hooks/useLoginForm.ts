import { useEffect, useState } from 'react';
import { clearLoginDraft, readLoginDraft, writeLoginDraft } from '../lib/loginDraft';
import { useNavigate } from 'react-router-dom';
import {
  buildDeliverySession,
  loginWithPassword,
  portalRoleOptions,
  type LoginApiResponse,
} from '../api/authApi';
import { homePathForRole } from '../lib/portalRoles';
import { useAuth } from '@/shared/auth/AuthContext';
import type { PortalRole } from '@/shared/auth/session';
import { ApiError } from '@/shared/api/http';
import {
  ensureNotificationPermission,
  unlockAssignmentAlertAudio,
} from '@/features/agent/lib/assignmentAlertSound';

export function useLoginForm() {
  const { setSession } = useAuth();
  const navigate = useNavigate();
  const [phone, setPhone] = useState(() => readLoginDraft()?.phone ?? '');
  const [password, setPassword] = useState(() => readLoginDraft()?.password ?? '');
  const [loginOtp, setLoginOtp] = useState('111111');
  const [loginOtpStep, setLoginOtpStep] = useState(false);
  const [loginChallengeId, setLoginChallengeId] = useState<string | null>(null);
  const [suggestActivate, setSuggestActivate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingLogin, setPendingLogin] = useState<LoginApiResponse | null>(null);
  const [portalRole, setPortalRole] = useState<PortalRole>('HIRE_DRIVER');
  const roleOptions = pendingLogin ? portalRoleOptions(pendingLogin.roles ?? []) : [];

  useEffect(() => {
    if (!phone.trim() && !password) return;
    writeLoginDraft({ phone, password });
  }, [phone, password]);

  async function finishLogin(data: LoginApiResponse, role: PortalRole) {
    clearLoginDraft();
    const session = await buildDeliverySession(data, phone.trim(), role);
    setSession(session);
    if (role === 'DELIVERY_AGENT') {
      await unlockAssignmentAlertAudio();
      void ensureNotificationPermission();
    }
    navigate(homePathForRole(role), { replace: true });
  }

  async function submit() {
    setError(null);
    setSuggestActivate(false);
    setSubmitting(true);
    void unlockAssignmentAlertAudio();
    void ensureNotificationPermission();
    try {
      let data: LoginApiResponse;
      try {
        data = await loginWithPassword(
          phone.trim(),
          password,
          loginOtpStep && loginChallengeId ? loginChallengeId : undefined,
          loginOtpStep ? loginOtp.trim() : undefined,
        );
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
      const options = portalRoleOptions(data.roles ?? []);
      if (options.length === 0) {
        throw new Error('This portal is for hub admins, delivery agents, and hire drivers only.');
      }
      if (options.length === 1) {
        await finishLogin(data, options[0]);
        return;
      }
      setPendingLogin(data);
      setPortalRole(options[0]);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Login failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmRole() {
    if (!pendingLogin) return;
    setError(null);
    setSubmitting(true);
    try {
      await finishLogin(pendingLogin, portalRole);
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not open that role');
    } finally {
      setSubmitting(false);
    }
  }

  function cancelRolePick() {
    setPendingLogin(null);
    setError(null);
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
    pendingLogin,
    portalRole,
    setPortalRole,
    roleOptions,
    confirmRole,
    cancelRolePick,
  };
}