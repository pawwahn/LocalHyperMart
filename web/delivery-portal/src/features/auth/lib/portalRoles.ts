import type { PortalRole } from '@/shared/auth/session';

const DELIVERY_PORTAL_ROLE_ORDER: PortalRole[] = [
  'HUB_ADMIN',
  'DELIVERY_AGENT',
  'HIRE_DRIVER',
  'SERVICE_TECHNICIAN',
];

export const PORTAL_ROLE_LABEL: Record<PortalRole, string> = {
  HUB_ADMIN: 'Hub admin',
  DELIVERY_AGENT: 'Delivery agent',
  HIRE_DRIVER: 'Hire driver',
  SERVICE_TECHNICIAN: 'Technician / InstaAssist',
};

export function deliveryPortalRoles(roles: string[]): PortalRole[] {
  return DELIVERY_PORTAL_ROLE_ORDER.filter((r) => roles.includes(r));
}

export function homePathForRole(role: PortalRole): string {
  if (role === 'HUB_ADMIN') return '/hub';
  if (role === 'HIRE_DRIVER') return '/hire-driver';
  if (role === 'SERVICE_TECHNICIAN') return '/tech';
  return '/agent';
}