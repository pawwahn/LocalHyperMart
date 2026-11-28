import { isNativeApp, resolveApiBaseUrl } from '@hlm-native';

export type ApiEnvelope<T> = {
  success: boolean;
  message?: string;
  data: T;
  timestamp?: string;
  correlationId?: string;
};

export type PageData<T> = {
  items: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  token?: string | null;
  vendorId?: string | null;
  shopId?: string | null;
  townId?: string | null;
  headers?: Record<string, string>;
  timeoutMs?: number;
  /** Internal: do not attempt refresh retry (auth endpoints). */
  skipAuthRetry?: boolean;
  /** Internal: set when retrying after refresh. */
  authRetried?: boolean;
};

/** Fired when refresh fails or a protected call is rejected as unauthorized. */
export const AUTH_UNAUTHORIZED_EVENT = 'hlm:vendor:unauthorized';

type TokenRefreshHandler = () => Promise<string | null>;

let tokenRefreshHandler: TokenRefreshHandler | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export function setTokenRefreshHandler(handler: TokenRefreshHandler | null): void {
  tokenRefreshHandler = handler;
}

async function refreshAccessTokenOnce(): Promise<string | null> {
  if (!tokenRefreshHandler) return null;
  if (!refreshInFlight) {
    refreshInFlight = tokenRefreshHandler().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

function notifyUnauthorized(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AUTH_UNAUTHORIZED_EVENT));
  }
}

const API_BASE = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);
const DEFAULT_TIMEOUT_MS = 45_000;

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers ?? {}),
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.vendorId) {
    headers['X-Vendor-Id'] = options.vendorId;
  }
  if (options.shopId) {
    headers['X-Shop-Id'] = options.shopId;
  }
  if (options.townId) {
    headers['X-Town-Id'] = options.townId;
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? (options.body !== undefined ? 'POST' : 'GET'),
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiError('Request timed out. Check services are running, then refresh.', 408);
    }
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (/failed to fetch|networkerror|load failed/i.test(msg)) {
      throw new ApiError(
        isNativeApp()
          ? 'Cannot reach KoyaKart server. Keep gateway running and retry.'
          : 'Cannot reach KoyaKart server. Check your connection and retry.',
        0,
      );
    }
    throw err;
  }
  clearTimeout(timer);

  let payload: ApiEnvelope<T> | null = null;
  const text = await response.text();
  if (text) {
    try {
      payload = JSON.parse(text) as ApiEnvelope<T>;
    } catch {
      throw new ApiError(text || response.statusText, response.status);
    }
  }

  if (!response.ok) {
    if (
      response.status === 401 &&
      options.token &&
      !options.skipAuthRetry &&
      !options.authRetried &&
      tokenRefreshHandler
    ) {
      const nextToken = await refreshAccessTokenOnce();
      if (nextToken) {
        return apiRequest<T>(path, { ...options, token: nextToken, authRetried: true });
      }
    }
    if (response.status === 401 && options.token) {
      notifyUnauthorized();
    }
    const body = payload as (ApiEnvelope<T> & { error?: string }) | null;
    let message = body?.message?.trim() || body?.error?.trim() || response.statusText || 'Request failed';
    if (response.status >= 502 && response.status <= 504) {
      message =
        'Backend service unavailable. Run .\\scripts\\health-check.ps1 or .\\scripts\\start-dev.ps1, then refresh.';
    } else if (
      response.status >= 500 &&
      /internal server error/i.test(message) &&
      !body?.message?.trim()
    ) {
      const authPath = /^\/api\/v1\/auth\//.test(path);
      const vendorMe = path.startsWith('/api/v1/vendors/me');
      if (authPath || vendorMe) {
        message =
          'Sign-in backend error — user-service (8081) or vendor-service (8083) may be stopped or out of date. Run start-dev, then try again.';
      } else if (path.includes('/api/v1/orders/')) {
        message =
          'Orders backend error — order-service (port 8086) may be stopped. Restart it or run start-dev, then refresh.';
      } else {
        message =
          'Backend error — run start-dev or check service logs, then refresh.';
      }
    }
    throw new ApiError(message, response.status);
  }

  if (payload == null) {
    throw new ApiError('Empty response', response.status);
  }

  return payload.data;
}
