import { apiRequest } from '@/shared/api/http';

export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  userId: string;
  roles: string[];
};

export type LoginFlowResponse = {
  step: 'COMPLETE' | 'OTP_REQUIRED' | 'ACTIVATION_REQUIRED';
  auth?: AuthTokens;
  loginChallengeId?: string;
  message?: string;
};

export async function startLogin(phone: string, password: string): Promise<LoginFlowResponse> {
  return apiRequest<LoginFlowResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: { phone, password },
    skipAuthRetry: true,
  });
}

export async function verifyLoginOtp(loginChallengeId: string, otp: string): Promise<AuthTokens> {
  return apiRequest<AuthTokens>('/api/v1/auth/login/verify-otp', {
    method: 'POST',
    body: { loginChallengeId, otp },
    skipAuthRetry: true,
  });
}

export async function requestActivateOtp(phone: string): Promise<void> {
  await apiRequest<null>('/api/v1/auth/phone-otp/request', {
    method: 'POST',
    body: { phone, purpose: 'ACTIVATE' },
    skipAuthRetry: true,
  });
}

export async function activateAccount(phone: string, otp: string, newPassword?: string): Promise<void> {
  await apiRequest<null>('/api/v1/auth/activate', {
    method: 'POST',
    body: { phone, otp, ...(newPassword ? { newPassword } : {}) },
    skipAuthRetry: true,
  });
}