/** Cross-portal role switch: shop ↔ hub/agent/tech ↔ vendor ↔ admin. */

export type SiblingPortal = 'buyer' | 'delivery' | 'vendor' | 'admin';

export type SwitchableRole =
  | 'BUYER'
  | 'HUB_ADMIN'
  | 'DELIVERY_AGENT'
  | 'HIRE_DRIVER'
  | 'SERVICE_TECHNICIAN'
  | 'VENDOR'
  | 'SUPER_ADMIN';

export type SessionHandoffPayload = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  userId: string;
  roles: string[];
  phone: string;
  portalRole?: string;
};

export type LocationLike = {
  protocol: string;
  hostname: string;
  origin: string;
};

const DEV_PORTS: Record<SiblingPortal, number> = {
  buyer: 5175,
  vendor: 5173,
  delivery: 5174,
  admin: 5176,
};

/** QA/prod nginx prefixes (see docs/12_HOSTINGER_VPS_HOSTING.md). */
const HOSTED_PREFIX: Record<SiblingPortal, string> = {
  buyer: '',
  vendor: '/vendor',
  delivery: '/hub',
  admin: '/admin',
};

export const SWITCH_ROLE_LABEL: Record<SwitchableRole, string> = {
  BUYER: 'Shop',
  HUB_ADMIN: 'Hub',
  DELIVERY_AGENT: 'Agent',
  HIRE_DRIVER: 'Driver',
  SERVICE_TECHNICIAN: 'Tech',
  VENDOR: 'Store',
  SUPER_ADMIN: 'Admin',
};

const SWITCH_ROLE_ORDER: SwitchableRole[] = [
  'BUYER',
  'HUB_ADMIN',
  'SERVICE_TECHNICIAN',
  'DELIVERY_AGENT',
  'HIRE_DRIVER',
  'VENDOR',
  'SUPER_ADMIN',
];

export function switchableRoles(roles: string[] | null | undefined): SwitchableRole[] {
  const set = new Set((roles ?? []).map((r) => r.trim().toUpperCase()).filter(Boolean));
  const out: SwitchableRole[] = [];
  for (const role of SWITCH_ROLE_ORDER) {
    if (role === 'SUPER_ADMIN') {
      if (set.has('SUPER_ADMIN') || set.has('APP_ADMIN_WRITE') || set.has('APP_ADMIN_READ')) {
        out.push('SUPER_ADMIN');
      }
      continue;
    }
    if (set.has(role)) out.push(role);
  }
  return out;
}

export function portalForSwitchRole(role: SwitchableRole): SiblingPortal {
  if (role === 'BUYER') return 'buyer';
  if (role === 'VENDOR') return 'vendor';
  if (role === 'SUPER_ADMIN') return 'admin';
  return 'delivery';
}

export function displayAccountPhone(phone?: string | null): string {
  const raw = (phone ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  if (digits.length === 10) return digits;
  return digits || raw;
}

export function siblingPortalOrigin(kind: SiblingPortal, loc: LocationLike): string {
  const host = loc.hostname;
  if (host === 'localhost' || host === '127.0.0.1') {
    return `${loc.protocol}//${host}:${DEV_PORTS[kind]}`;
  }
  return `${loc.origin}${HOSTED_PREFIX[kind]}`;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(raw: string): Uint8Array {
  const pad = raw.length % 4 === 0 ? '' : '='.repeat(4 - (raw.length % 4));
  const b64 = raw.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export function encodeSessionHandoff(payload: SessionHandoffPayload): string {
  const json = JSON.stringify(payload);
  return bytesToBase64Url(new TextEncoder().encode(json));
}

export function decodeSessionHandoff(raw: string): SessionHandoffPayload | null {
  try {
    const json = new TextDecoder().decode(base64UrlToBytes(raw.trim()));
    const data = JSON.parse(json) as SessionHandoffPayload;
    if (!data?.accessToken || !data?.userId || !data?.phone) return null;
    return {
      accessToken: String(data.accessToken),
      refreshToken: String(data.refreshToken ?? ''),
      expiresIn: Number(data.expiresIn) || 0,
      userId: String(data.userId),
      roles: Array.isArray(data.roles) ? data.roles.map(String) : [],
      phone: String(data.phone),
      portalRole: data.portalRole ? String(data.portalRole) : undefined,
    };
  } catch {
    return null;
  }
}

export function readHandoffFromHash(hash: string): SessionHandoffPayload | null {
  const trimmed = hash.startsWith('#') ? hash.slice(1) : hash;
  const params = new URLSearchParams(trimmed);
  const raw = params.get('h');
  if (!raw) return null;
  return decodeSessionHandoff(raw);
}

const HANDOFF_STORE = 'hlm.role.handoff';

function peekStoredHandoff(): SessionHandoffPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(HANDOFF_STORE);
    if (!raw) return null;
    const data = JSON.parse(raw) as SessionHandoffPayload;
    if (!data?.accessToken || !data?.userId || !data?.phone) return null;
    return data;
  } catch {
    return null;
  }
}

/** Stash then strip the hash so React Strict Mode can retry without losing tokens. */
export function consumeHandoffFromWindow(): SessionHandoffPayload | null {
  if (typeof window === 'undefined') return null;
  const fromHash = readHandoffFromHash(window.location.hash);
  if (fromHash) {
    try {
      sessionStorage.setItem(HANDOFF_STORE, JSON.stringify(fromHash));
    } catch {
      /* private mode */
    }
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    return fromHash;
  }
  return peekStoredHandoff();
}

export function clearConsumedHandoff(): void {
  try {
    sessionStorage.removeItem(HANDOFF_STORE);
  } catch {
    /* ignore */
  }
}

export function sessionHandoffUrl(
  kind: SiblingPortal,
  payload: SessionHandoffPayload,
  loc: LocationLike,
): string {
  const origin = siblingPortalOrigin(kind, loc).replace(/\/$/, '');
  return `${origin}/handoff#h=${encodeSessionHandoff(payload)}`;
}

export function handoffPayloadFromSession(session: {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  userId: string;
  roles: string[];
  phone: string;
}, portalRole?: string): SessionHandoffPayload {
  return {
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
    expiresIn: session.expiresIn,
    userId: session.userId,
    roles: session.roles ?? [],
    phone: session.phone,
    portalRole,
  };
}
