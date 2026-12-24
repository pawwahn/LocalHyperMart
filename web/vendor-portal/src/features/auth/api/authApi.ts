import { apiRequest } from '@/shared/api/http';
import type { AuthSession } from '@/shared/auth/session';
import { resolveTownDisplayName } from '@/features/towns/api/townsApi';
import { catalogHiddenForVendor } from '@/features/shop/hooks/useHidesListings';
import { resolveLoginFlow } from '../../../../../shared/auth/resolveLoginFlow';
import { startLogin, verifyLoginOtp } from './loginOtpApi';

type LoginApiResponse = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  userId: string;
  roles: string[];
};

type VendorMeResponse = {
  vendorId: string;
  townId?: string;
  businessName?: string | null;
  phone?: string | null;
  shopName?: string | null;
  shopId?: string | null;
  status?: string | null;
  serviceName?: string | null;
  hidesListings?: boolean;
};

/**
 * @deprecated Seed IDs only — login resolves vendor from /vendors/me now.
 * Kept for docs/tests that reference pilot phones.
 */
export const PILOT_VENDOR_BY_PHONE: Record<string, string> = {
  '9876500001': 'b1111111-1111-4111-8111-111111111111',
  '9876500002': 'b2222222-2222-4222-8222-222222222222',
};

/** @deprecated Prefer live shopName from /vendors/me. Kept for docs/tests. */
export const PILOT_SHOP_NAME_BY_PHONE: Record<string, string> = {
  '9876500001': 'Ravi Kirana',
  '9876500002': 'Siva General Store',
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

  return completeVendorSession(data, phone);
}

export async function completeVendorSession(data: LoginApiResponse, phone: string): Promise<AuthSession> {
  const roles = data.roles ?? [];
  if (!roles.includes('VENDOR')) {
    throw new Error('This portal is for vendors. Use a vendor account.');
  }

  let me: VendorMeResponse;
  try {
    me = await apiRequest<VendorMeResponse>('/api/v1/vendors/me', {
      token: data.accessToken,
      timeoutMs: 25_000,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/timed out|failed to fetch|network/i.test(msg)) {
      throw new Error(
        'Signed in, but vendor service did not respond. Run stop-dev then start-dev, refresh, and try again.',
      );
    }
    throw err;
  }
  const vendorId = me.vendorId;
  const shopName = me.shopName ?? me.businessName ?? undefined;

  if (!vendorId) {
    throw new Error('No vendor shop linked to this login. Ask hub/admin to approve your registration.');
  }

  let townName: string | undefined;
  if (me.townId) {
    try {
      townName = (await resolveTownDisplayName(me.townId)) ?? undefined;
    } catch {
      townName = undefined;
    }
  }

  return {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    expiresIn: data.expiresIn,
    userId: data.userId,
    roles,
    vendorId,
    phone,
    shopName: shopName ?? 'Your shop',
    townName,
    serviceName: me.serviceName ?? undefined,
    hidesListings: catalogHiddenForVendor(me),
  };
}

export async function forgotPassword(phone: string): Promise<void> {
  await apiRequest<null>('/api/v1/auth/forgot-password', {
    method: 'POST',
    body: { phone },
    skipAuthRetry: true,
  });
}

export async function resetPassword(phone: string, otp: string, newPassword: string): Promise<void> {
  await apiRequest<null>('/api/v1/auth/reset-password', {
    method: 'POST',
    body: { phone, otp, newPassword },
    skipAuthRetry: true,
  });
}

export async function changePassword(
  token: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  await apiRequest<null>('/api/v1/auth/change-password', {
    method: 'POST',
    token,
    body: { currentPassword, newPassword },
  });
}
