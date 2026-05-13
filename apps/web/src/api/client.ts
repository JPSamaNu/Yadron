/**
 * Minimal fetch wrapper (task 10.3).
 *
 * Shared responsibilities:
 *   - Prefix every request with `/api/v1` so feature code stays free of
 *     the base URL.
 *   - Send cookies (`credentials: 'include'`) so the browser-managed
 *     `yadron_access` / `yadron_refresh` / `yadron_csrf` cookies land
 *     on every call.
 *   - Echo the CSRF cookie into the `X-CSRF-Token` header on every
 *     mutating method. The backend's `CsrfGuard` compares the two
 *     constant-time; same origin ⇒ same cookie-set, so no attacker
 *     site can forge a matching pair. Design refs: §1.7.
 *   - Translate the API error envelope (`{ ok: false, error: {…} }`)
 *     into a typed `ApiError` so callers can `instanceof`-check for it.
 *
 * The generated typed client from task 10.6 will wrap this helper
 * instead of calling `fetch` directly so CSRF + cookie handling stay in
 * exactly one place.
 */

import type { ApiErrorEnvelope } from '@/types/global';

const API_PREFIX = '/api/v1';

/**
 * Methods that need CSRF protection (design §1.7). GET/HEAD/OPTIONS
 * are safe and therefore bypass the header echo.
 */
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Name of the CSRF double-submit cookie (mirror of backend). */
export const CSRF_COOKIE_NAME = 'yadron_csrf';
export const CSRF_HEADER_NAME = 'X-CSRF-Token';

/**
 * Structured error thrown on non-2xx responses. Carries the full
 * envelope from the server so UIs can branch on `error.code`.
 */
export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(status: number, envelope: ApiErrorEnvelope['error']) {
    super(envelope.message);
    this.name = 'ApiError';
    this.status = status;
    this.code = envelope.code;
    if (envelope.details !== undefined) {
      this.details = envelope.details;
    }
  }
}

/** Read a cookie value by name from `document.cookie`. `null` if absent. */
export function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const prefix = `${name}=`;
  const pairs = document.cookie.split(';');
  for (const raw of pairs) {
    const pair = raw.trim();
    if (pair.startsWith(prefix)) {
      return decodeURIComponent(pair.slice(prefix.length));
    }
  }
  return null;
}

export interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  /**
   * Skip the CSRF header echo. Only the initial `POST /auth/login`
   * / `/auth/register` flows need this, because the cookie does not
   * exist yet — `SkipCsrf` on the backend mirrors the same decision.
   */
  skipCsrf?: boolean;
  signal?: AbortSignal;
}

/**
 * Perform an API request. Returns the parsed JSON body on success.
 * Throws `ApiError` on any non-2xx response that matches the platform
 * error envelope; throws a plain `Error` on transport failures.
 */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const url = path.startsWith('/') ? `${API_PREFIX}${path}` : `${API_PREFIX}/${path}`;

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.headers ?? {}),
  };

  let body: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  if (MUTATING_METHODS.has(method) && options.skipCsrf !== true) {
    const csrf = readCookie(CSRF_COOKIE_NAME);
    if (csrf !== null) {
      headers[CSRF_HEADER_NAME] = csrf;
    }
  }

  const init: RequestInit = {
    method,
    headers,
    credentials: 'include',
  };
  if (body !== undefined) init.body = body;
  if (options.signal !== undefined) init.signal = options.signal;

  const response = await fetch(url, init);

  // 204 No Content — nothing to parse.
  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  const payload: unknown = text.length > 0 ? safeParseJson(text) : undefined;

  if (!response.ok) {
    if (isErrorEnvelope(payload)) {
      throw new ApiError(response.status, payload.error);
    }
    throw new ApiError(response.status, {
      code: 'INTERNAL_ERROR',
      message: `Request failed with status ${response.status}`,
    });
  }

  return payload as T;
}

function safeParseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function isErrorEnvelope(value: unknown): value is ApiErrorEnvelope {
  if (typeof value !== 'object' || value === null) return false;
  const env = value as Record<string, unknown>;
  if (env['ok'] !== false) return false;
  const err = env['error'];
  if (typeof err !== 'object' || err === null) return false;
  const e = err as Record<string, unknown>;
  return typeof e['code'] === 'string' && typeof e['message'] === 'string';
}

/**
 * Convenience object mirroring `fetch` but with the wrapper's defaults.
 * Expand with new verbs as feature code needs them.
 */
export const api = {
  get: <T>(path: string, opts: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> =>
    request<T>(path, { ...opts, method: 'GET' }),
  post: <T>(path: string, body?: unknown, opts: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> =>
    request<T>(path, { ...opts, method: 'POST', body }),
  put: <T>(path: string, body?: unknown, opts: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> =>
    request<T>(path, { ...opts, method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown, opts: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> =>
    request<T>(path, { ...opts, method: 'PATCH', body }),
  delete: <T>(path: string, opts: Omit<RequestOptions, 'method' | 'body'> = {}): Promise<T> =>
    request<T>(path, { ...opts, method: 'DELETE' }),
};
