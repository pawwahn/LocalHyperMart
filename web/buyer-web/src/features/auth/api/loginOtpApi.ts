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
  otpExpiresInSeconds?: number;
  message?: string;
};

export type AuthLoginConfig = {
  passwordlessLogin: boolean;
  loginRequiresOtp: boolean;
};

export async function getAuthLoginConfig(): Promise<AuthLoginConfig> {
  return apiRequest<AuthLoginConfig>('/api/v1/auth/login-config', { timeoutMs: 8_000 });
}

export async function requestLoginOtp(phone: string): Promise<LoginFlowResponse> {
  return apiRequest<LoginFlowResponse>('/api/v1/auth/login/request-otp', {
    method: 'POST',
    body: { phone: phone.trim() },
    timeoutMs: 12_000,
  });
}

export async function startLogin(phone: string, password: string): Promise<LoginFlowResponse> {
  return apiRequest<LoginFlowResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: { phone, password },
    timeoutMs: 12_000,
  });
}

export async function verifyLoginOtp(loginChallengeId: string, otp: string): Promise<AuthTokens> {
  return apiRequest<AuthTokens>('/api/v1/auth/login/verify-otp', {
    method: 'POST',
    body: { loginChallengeId, otp },
    timeoutMs: 12_000,
  });
}

export async function requestRegisterOtp(phone: string, referralCode?: string): Promise<void> {
  await apiRequest<null>('/api/v1/auth/phone-otp/request', {
    method: 'POST',
    body: { phone, purpose: 'REGISTER', referralCode },
  });
}

export async function requestActivateOtp(phone: string): Promise<void> {
  await apiRequest<null>('/api/v1/auth/phone-otp/request', {
    method: 'POST',
    body: { phone, purpose: 'ACTIVATE' },
  });
}

export async function activateAccount(phone: string, otp: string, newPassword?: string): Promise<void> {
  await apiRequest<null>('/api/v1/auth/activate', {
    method: 'POST',
    body: { phone, otp, newPassword },
  });
}