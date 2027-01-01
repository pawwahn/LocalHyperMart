import { legalApiUrl } from './legalApiBase';

export type LegalDocKey = 'terms' | 'privacy' | 'refund';

export type PublicLegal = {
  termsText: string;
  privacyText: string;
  refundText: string;
  legalVersion: number;
  legalUpdatedAt: string;
  termsUrl: string;
  privacyUrl: string;
  refundUrl: string;
  grievanceOfficer: string;
  supportPhone: string;
};

export function legalTitle(key: LegalDocKey): string {
  if (key === 'privacy') return 'Privacy policy';
  if (key === 'refund') return 'Refund, wallet & membership';
  return 'Terms & conditions';
}

export function legalBody(legal: PublicLegal, key: LegalDocKey): string {
  if (key === 'privacy') return legal.privacyText;
  if (key === 'refund') return legal.refundText;
  return legal.termsText;
}

export function formatLegalStamp(legal: Pick<PublicLegal, 'legalVersion' | 'legalUpdatedAt'>): string {
  const ver = legal.legalVersion > 0 ? `v${legal.legalVersion}` : '';
  if (!legal.legalUpdatedAt) return ver || 'Current';
  try {
    const d = new Date(legal.legalUpdatedAt);
    if (Number.isNaN(d.getTime())) return ver;
    return `${ver} · ${d.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  } catch {
    return ver;
  }
}

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function asNumber(v: unknown, fallback: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

export function mapPublicLegal(data: Record<string, unknown> | null | undefined): PublicLegal {
  return {
    termsText: asString(data?.termsText),
    privacyText: asString(data?.privacyText),
    refundText: asString(data?.refundText),
    legalVersion: asNumber(data?.legalVersion, 1),
    legalUpdatedAt: asString(data?.legalUpdatedAt),
    termsUrl: asString(data?.termsUrl),
    privacyUrl: asString(data?.privacyUrl),
    refundUrl: asString(data?.refundUrl),
    grievanceOfficer: asString(data?.grievanceOfficer),
    supportPhone: asString(data?.supportPhone),
  };
}

export async function fetchPublicLegal(): Promise<PublicLegal> {
  let response: Response;
  try {
    response = await fetch(legalApiUrl('/api/v1/platform/settings/public'), {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
  } catch {
    throw new Error(
      'Network error reaching /api (is Vite dev server proxying to localhost:8080? Is api-gateway up?).',
    );
  }
  const text = await response.text();
  let payload: { data?: Record<string, unknown>; message?: string } | Record<string, unknown> = {};
  if (text) {
    try {
      payload = JSON.parse(text) as { data?: Record<string, unknown> };
    } catch {
      throw new Error(text || 'Could not load policies');
    }
  }
  if (!response.ok) {
    const rawMsg =
      payload && typeof payload === 'object' && 'message' in payload
        ? String((payload as { message?: string }).message ?? 'Could not load policies')
        : 'Could not load policies';
    if (response.status === 502 || response.status === 503 || response.status === 504) {
      throw new Error(
        'API not ready yet (often right after a deploy while town-service starts). Wait ~1 minute and tap Retry.',
      );
    }
    const msg =
      response.status >= 500 && rawMsg === 'Internal server error'
        ? 'Internal server error (town-service or database — restart backend stack)'
        : rawMsg;
    throw new Error(msg);
  }
  const data: Record<string, unknown> =
    payload && typeof payload === 'object' && 'data' in payload && payload.data
      ? (payload.data as Record<string, unknown>)
      : payload && typeof payload === 'object'
        ? (payload as Record<string, unknown>)
        : {};
  return mapPublicLegal(data);
}
