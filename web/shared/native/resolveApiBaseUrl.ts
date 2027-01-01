import { isNativeApp } from './platform';

/** Android emulator loopback to host machine gateway (local dev only). */
const DEFAULT_EMULATOR_GATEWAY = 'http://10.0.2.2:8080';

export const NATIVE_API_ORIGIN_PROD = 'https://www.koyakart.com';
export const NATIVE_API_ORIGIN_QA = 'https://qa.koyakart.com';

/**
 * Browser dev: empty string → Vite proxy `/api` to gateway.
 * Native release: baked `VITE_API_BASE_URL` or tier default (never ship Play builds pointing at 10.0.2.2).
 */
export function resolveApiBaseUrl(viteApiBase: string | undefined): string {
  const fromEnv = String(viteApiBase ?? '').replace(/\/$/, '');
  if (fromEnv) return fromEnv;
  if (!isNativeApp()) return '';

  if (import.meta.env.DEV) {
    return DEFAULT_EMULATOR_GATEWAY;
  }

  const tier = String(import.meta.env.VITE_KOYAKART_TIER ?? '').trim().toLowerCase();
  if (tier === 'qa') return NATIVE_API_ORIGIN_QA;
  return NATIVE_API_ORIGIN_PROD;
}