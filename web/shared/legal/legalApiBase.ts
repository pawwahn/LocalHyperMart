/** Keep in sync with `web/shared/native/resolveApiBaseUrl.ts` (no Capacitor import — super-admin is web-only). */
const DEFAULT_EMULATOR_GATEWAY = 'http://10.0.2.2:8080';
const NATIVE_API_ORIGIN_PROD = 'https://www.koyakart.com';
const NATIVE_API_ORIGIN_QA = 'https://qa.koyakart.com';

function isNativeCapacitor(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

function legalApiBase(): string {
  const fromEnv = String(
    typeof import.meta !== 'undefined' ? import.meta.env?.VITE_API_BASE_URL ?? '' : '',
  ).replace(/\/$/, '');
  if (fromEnv) return fromEnv;
  if (!isNativeCapacitor()) return '';

  if (import.meta.env?.DEV) {
    return DEFAULT_EMULATOR_GATEWAY;
  }
  const tier = String(import.meta.env?.VITE_KOYAKART_TIER ?? '').trim().toLowerCase();
  if (tier === 'qa') return NATIVE_API_ORIGIN_QA;
  return NATIVE_API_ORIGIN_PROD;
}

/** `/api/...` on web dev (Vite proxy); full gateway origin on Capacitor. */
export function legalApiUrl(path: string): string {
  const base = legalApiBase();
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalized}`;
}