import { apiRequest } from '@/shared/api/http';
import type { AuthSession } from '@/shared/auth/session';
import { loadTownPreference } from '@/shared/town/townPreference';
import { resolveLoginFlow } from '../../../../../shared/auth/resolveLoginFlow';
import { startLogin, verifyLoginOtp } from './loginOtpApi';

type AuthApi = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  userId: string;
  roles: string[];
};

function toSession(data: AuthApi, phone: string): AuthSession {
  const townId = loadTownPreference()?.townId ?? '';
  if (townId) {
    void apiRequest('/api/v1/users/me', {
      method: 'PATCH',
      token: data.accessToken,
      body: { defaultTownId: townId },
      timeoutMs: 8_000,
    }).catch(() => undefined);
  }
  return {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    expiresIn: data.expiresIn,
    userId: data.userId,
    roles: data.roles ?? [],
    phone,
    townId,
  };
}

export async function registerBuyer(input: {
  phone: string;
  password: string;
  firstName: string;
  lastName?: string;
  acceptedTerms: boolean;
  acceptedLegalVersion?: number;
  referralCode?: string;
  otp: string;
}): Promise<void> {
  await apiRequest<unknown>('/api/v1/auth/register', {
    method: 'POST',
    body: input,
  });
}

export async function forgotPassword(phone: string): Promise<void> {
  await apiRequest<null>('/api/v1/auth/forgot-password', {
    method: 'POST',
    body: { phone: phone.trim() },
  });
}

export async function resetPassword(phone: string, otp: string, newPassword: string): Promise<void> {
  await apiRequest<null>('/api/v1/auth/reset-password', {
    method: 'POST',
    body: { phone: phone.trim(), otp: otp.trim(), newPassword },
  });
}

export async function loginBuyerWithSmsOtp(
  phone: string,
  loginChallengeId: string,
  otp: string,
): Promise<AuthSession> {
  const data = await verifyLoginOtp(loginChallengeId, otp);
  return toSession(data, phone.trim());
}

export async function loginBuyer(
  phone: string,
  password: string,
  loginChallengeId?: string,
  otp?: string,
): Promise<AuthSession> {
  if (loginChallengeId && otp) {
    const data = await verifyLoginOtp(loginChallengeId, otp);
    return toSession(data, phone.trim());
  }
  const flow = resolveLoginFlow(await startLogin(phone.trim(), password));
  if (flow.step === 'ACTIVATION_REQUIRED') {
    throw new Error(flow.message ?? 'Activate your account with the SMS code first.');
  }
  if (flow.step === 'OTP_REQUIRED') {
    throw Object.assign(new Error('OTP_REQUIRED'), {
      loginChallengeId: flow.loginChallengeId,
      message: flow.message,
    });
  }
  if (!flow.auth) {
    throw new Error('Login failed');
  }
  return toSession(flow.auth, phone.trim());
}