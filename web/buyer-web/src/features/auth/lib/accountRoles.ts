import {
  handoffPayloadFromSession,
  portalForSwitchRole,
  sessionHandoffUrl,
  type SwitchableRole,
} from '../../../../../shared/auth/sessionHandoff';
import type { AuthSession } from '@/shared/auth/session';

export function navigateToSwitchRole(session: AuthSession, role: SwitchableRole): void {
  if (role === 'BUYER') return;
  const portal = portalForSwitchRole(role);
  const url = sessionHandoffUrl(
    portal,
    handoffPayloadFromSession(session, role === 'SUPER_ADMIN' ? undefined : role),
    window.location,
  );
  window.location.assign(url);
}

export function sameRoleList(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const left = [...a].map((r) => r.toUpperCase()).sort();
  const right = [...b].map((r) => r.toUpperCase()).sort();
  return left.every((v, i) => v === right[i]);
}
