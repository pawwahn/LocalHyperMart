import { apiRequest } from '@/shared/api/http';
import { isPlatformAdminLoginRole, resolvePlatformAdminAccess } from '@/shared/auth/platformAdminAccess';
import type { AuthSession } from '@/shared/auth/session';
import { resolveLoginFlow } from '../../../../../shared/auth/resolveLoginFlow';
import { startLogin, verifyLoginOtp } from './loginOtpApi';

type LoginApiResponse = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  userId: string;
  roles: string[];
};

export async function refreshAccessToken(refreshToken: string): Promise<LoginApiResponse> {
  return apiRequest<LoginApiResponse>('/api/v1/auth/refresh', {
    method: 'POST',
    body: { refreshToken },
    skipAuthRetry: true,
  });
}

export async function login(
  phone: string,
  password: string,
  loginChallengeId?: string,
  otp?: string,
): Promise<AuthSession> {
  let data: LoginApiResponse;
  if (loginChallengeId && otp) {
    data = await verifyLoginOtp(loginChallengeId, otp);
  } else {
    const flow = resolveLoginFlow(await startLogin(phone, password));
    if (flow.step === 'ACTIVATION_REQUIRED') {
      throw new Error(flow.message ?? 'Activate your account with the SMS code first.');
    }
    if (flow.step === 'OTP_REQUIRED') {
      throw Object.assign(new Error('OTP_REQUIRED'), { loginChallengeId: flow.loginChallengeId });
    }
    if (!flow.auth) {
      throw new Error('Login failed');
    }
    data = flow.auth;
  }

  return completeAdminSession(data, phone);
}

export async function completeAdminSession(data: LoginApiResponse, phone: string): Promise<AuthSession> {
  const roles = data.roles ?? [];
  if (!isPlatformAdminLoginRole(roles)) {
    throw new Error('This portal is for KoyaKart app admins only.');
  }

  const access = resolvePlatformAdminAccess(roles);

  return {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    expiresIn: data.expiresIn,
    userId: data.userId,
    roles,
    phone,
    displayName: access.roleLabel,
  };
}