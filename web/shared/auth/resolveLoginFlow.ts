/** Tokens returned when login completes without SMS OTP step. */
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

/**
 * Older user-service builds returned tokens directly in `data` instead of `{ step, auth }`.
 */
export function resolveLoginFlow(raw: LoginFlowResponse | AuthTokens): LoginFlowResponse {
  if ('accessToken' in raw && typeof raw.accessToken === 'string' && !('step' in raw)) {
    return { step: 'COMPLETE', auth: raw };
  }
  return raw as LoginFlowResponse;
}