import { isNativeApp } from '@hlm-native';
import { siblingPortalOrigin } from '../../../../../shared/auth/sessionHandoff';

const APK_PATHS = ['/downloads/KoyaKart-OPS.apk', '/downloads/koyakart-ops.apk'] as const;

function trimSlash(value: string): string {
  return value.replace(/\/$/, '');
}

function envUrl(name: 'VITE_OPS_PORTAL_URL' | 'VITE_OPS_PORTAL_APK_URL' | 'VITE_OPS_PORTAL_STORE_URL'): string {
  return String(import.meta.env[name] ?? '').trim();
}

/** Hosted OPS Portal origin, including `/hub` on QA/prod. */
export function opsPortalOrigin(): string {
  const explicit = trimSlash(envUrl('VITE_OPS_PORTAL_URL'));
  if (explicit) return explicit;
  if (typeof window === 'undefined') return '';

  if (!isNativeApp()) {
    return trimSlash(siblingPortalOrigin('delivery', window.location));
  }

  const api = trimSlash(String(import.meta.env.VITE_API_BASE_URL ?? ''));
  if (api) {
    try {
      const parsed = new URL(api);
      if (parsed.port === '8080') {
        return `${parsed.protocol}//${parsed.hostname}:5174`;
      }
      return `${parsed.origin}/hub`;
    } catch {
      /* fall through */
    }
  }
  return '';
}

export function opsPortalUrl(path = '/login'): string {
  const origin = opsPortalOrigin();
  const suffix = path.startsWith('/') ? path : `/${path}`;
  return origin ? `${origin}${suffix}` : suffix;
}

export function openOpsPortal(path = '/login'): void {
  const url = opsPortalUrl(path);
  if (!url || url.startsWith('/')) return;
  if (isNativeApp()) {
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }
  window.location.assign(url);
}

function isBinaryDownload(res: Response): boolean {
  if (!res.ok) return false;
  const type = (res.headers.get('content-type') || '').toLowerCase();
  if (!type || type.includes('text/html') || type.includes('application/json') || type.includes('text/plain')) {
    return false;
  }
  return (
    type.includes('android.package-archive') ||
    type.includes('octet-stream') ||
    type.includes('application/zip') ||
    type.includes('application/apk')
  );
}

async function urlLooksDownloadable(url: string): Promise<boolean> {
  try {
    const head = await fetch(url, { method: 'HEAD' });
    if (isBinaryDownload(head)) return true;
    if (head.ok && (head.headers.get('content-type') || '').toLowerCase().includes('text/html')) return false;
    if (head.status !== 405 && head.status !== 501 && head.status !== 404) {
      const get = await fetch(url, { method: 'GET', headers: { Range: 'bytes=0-0' } });
      return isBinaryDownload(get);
    }
    return false;
  } catch {
    return false;
  }
}

/** Play Store / APK URL when configured or hosted under `/downloads`. */
export async function resolveOpsDownloadUrl(): Promise<string | null> {
  const store = envUrl('VITE_OPS_PORTAL_STORE_URL');
  if (store) return store;
  const apk = envUrl('VITE_OPS_PORTAL_APK_URL');
  if (apk) return apk;
  if (typeof window === 'undefined') return null;

  const bases = [window.location.origin, opsPortalOrigin()].filter(Boolean);
  for (const base of bases) {
    for (const path of APK_PATHS) {
      const url = `${trimSlash(base)}${path}`;
      if (await urlLooksDownloadable(url)) return url;
    }
  }
  return null;
}

export function startOpsDownload(url: string): void {
  if (isNativeApp()) {
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }
  const link = document.createElement('a');
  link.href = url;
  link.rel = 'noopener noreferrer';
  if (/\.apk($|\?)/i.test(url)) link.download = 'KoyaKart-OPS.apk';
  document.body.appendChild(link);
  link.click();
  link.remove();
}
