import { apiRequest } from '@/shared/api/http';
import type { AuthSession, PortalRole } from '@/shared/auth/session';
import { resolveTownDisplayName } from '@/features/towns/api/townsApi';
import { deliveryPortalRoles } from '../lib/portalRoles';
import { resolveLoginFlow } from '../../../../../shared/auth/resolveLoginFlow';
import { startLogin, verifyLoginOtp } from './loginOtpApi';

export type LoginApiResponse = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  userId: string;
  roles: string[];
};

type HubMeDto = {
  hubId: string;
  townId: string;
  hubName?: string;
};

type AgentMeDto = {
  agentId: string;
  townId: string;
  hubId?: string;
  name?: string;
  phone?: string;
};

/**
 * @deprecated Seed IDs only — login resolves hub/agent from API now.
 * Kept for docs/tests that reference pilot phones.
 */
export const PILOT = {
  hubAdminPhone: '9876500100',
  agentPhone: '9876500200',
  hubId: 'd1111111-1111-4111-8111-111111111111',
  townId: 'a1111111-1111-4111-8111-111111111111',
  agentId: 'e1111111-1111-4111-8111-111111111111',
} as const;

export async function loginWithPassword(
  phone: string,
  password: string,
  loginChallengeId?: string,
  otp?: string,
): Promise<LoginApiResponse> {
  if (loginChallengeId && otp) {
    return verifyLoginOtp(loginChallengeId, otp);
  }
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
  return flow.auth;
}

/** Roles this delivery portal can open — used when the account has more than one hat. */
export function portalRoleOptions(roles: string[]): PortalRole[] {
  return deliveryPortalRoles(roles);
}

export async function buildDeliverySession(
  data: LoginApiResponse,
  phone: string,
  portalRole: PortalRole,
): Promise<AuthSession> {
  const roles = data.roles ?? [];
  if (!roles.includes(portalRole)) {
    throw new Error('This account does not have the selected role.');
  }

  const session: AuthSession = {
    accessToken: data.accessToken,
    refreshToken: data.refreshToken,
    expiresIn: data.expiresIn,
    userId: data.userId,
    roles,
    portalRole,
    phone,
  };

  if (portalRole === 'HUB_ADMIN') {
    const me = await apiRequest<HubMeDto>('/api/v1/delivery/hubs/me', {
      token: data.accessToken,
    });
    session.hubId = me.hubId;
    session.townId = me.townId;
    if (me.hubName) session.hubName = me.hubName;
  } else if (portalRole === 'DELIVERY_AGENT') {
    const me = await apiRequest<AgentMeDto>('/api/v1/delivery/agents/me', {
      token: data.accessToken,
    });
    session.agentId = me.agentId;
    session.townId = me.townId;
    if (me.hubId) session.hubId = me.hubId;
    if (me.name?.trim()) session.agentName = me.name.trim();
    if (me.phone?.trim()) session.phone = me.phone.trim();
  } else if (portalRole === 'SERVICE_TECHNICIAN') {
    const me = await apiRequest<{ townId: string; displayName?: string }>('/api/v1/service-technicians/me', {
      token: data.accessToken,
    });
    session.townId = me.townId;
    if (me.displayName?.trim()) session.agentName = me.displayName.trim();
  } else {
    const me = await apiRequest<{ townId: string; displayName?: string }>('/api/v1/hire-drivers/me', {
      token: data.accessToken,
    });
    session.townId = me.townId;
    if (me.displayName?.trim()) session.agentName = me.displayName.trim();
  }

  if (session.townId) {
    try {
      const townName = await resolveTownDisplayName(session.townId);
      if (townName) session.townName = townName;
    } catch {
      // Town label is best-effort; chrome still shows role + phone.
    }
  }

  return session;
}

export async function switchPortalRole(session: AuthSession, portalRole: PortalRole): Promise<AuthSession> {
  const data: LoginApiResponse = {
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    expiresIn: session.expiresIn,
    userId: session.userId,
    roles: session.roles,
  };
  return buildDeliverySession(data, session.phone, portalRole);
}

/** Signs in; picks the only role automatically, or the preferred one when supplied. */
export async function login(
  phone: string,
  password: string,
  preferredPortalRole?: PortalRole,
): Promise<AuthSession> {
  const data = await loginWithPassword(phone, password);
  const options = portalRoleOptions(data.roles ?? []);
  if (options.length === 0) {
    throw new Error('This portal is for hub admins, delivery agents, hire drivers, and technicians only.');
  }
  const portalRole =
    preferredPortalRole && options.includes(preferredPortalRole)
      ? preferredPortalRole
      : options.length === 1
        ? options[0]
        : null;
  if (!portalRole) {
    throw new Error('MULTIPLE_PORTAL_ROLES');
  }
  return buildDeliverySession(data, phone, portalRole);
}

/** Backfill agent name for sessions saved before agentName was stored. */
export async function hydrateAgentSession(session: AuthSession): Promise<AuthSession> {
  if (session.portalRole !== 'DELIVERY_AGENT' || session.agentName || !session.accessToken) {
    return session;
  }
  try {
    const me = await apiRequest<AgentMeDto>('/api/v1/delivery/agents/me', {
      token: session.accessToken,
    });
    const next = { ...session };
    if (me.agentId) next.agentId = me.agentId;
    if (me.townId) next.townId = me.townId;
    if (me.hubId) next.hubId = me.hubId;
    if (me.name?.trim()) next.agentName = me.name.trim();
    if (me.phone?.trim()) next.phone = me.phone.trim();
    return next;
  } catch {
    return session;
  }
}

export async function forgotPassword(phone: string): Promise<void> {
  await apiRequest<null>('/api/v1/auth/forgot-password', {
    method: 'POST',
    body: { phone },
  });
}

export async function resetPassword(phone: string, otp: string, newPassword: string): Promise<void> {
  await apiRequest<null>('/api/v1/auth/reset-password', {
    method: 'POST',
    body: { phone, otp, newPassword },
  });
}
