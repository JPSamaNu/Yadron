/**
 * Unit tests for `useAuthStore` (task 10.3).
 *
 * `fetch` is stubbed with `vi.fn()` so the tests exercise the store's
 * action flow without booting a network stack.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

import { useAuthStore } from '../auth.store';

function mockFetch(status: number, body: unknown): ReturnType<typeof vi.fn> {
  const text = body === undefined ? '' : JSON.stringify(body);
  const fn = vi.fn(async () =>
    new Response(text, { status, headers: { 'content-type': 'application/json' } }),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('useAuthStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    // Strip cookies between tests so CSRF echo is deterministic.
    document.cookie = 'yadron_csrf=; Max-Age=0; path=/';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('login on success populates userId + accountId + isAuthenticated', async () => {
    mockFetch(200, {
      ok: true,
      user: { userId: 'u1', accountId: 'a1' },
    });

    const auth = useAuthStore();
    const result = await auth.login('owner@example.mx', 'password123');

    expect(result.status).toBe('ok');
    expect(auth.userId).toBe('u1');
    expect(auth.accountId).toBe('a1');
    expect(auth.isAuthenticated).toBe(true);
  });

  it('login returns mfa_required when the server surfaces AUTH_MFA_REQUIRED', async () => {
    mockFetch(401, {
      ok: false,
      error: { code: 'AUTH_MFA_REQUIRED', message: 'MFA required' },
    });

    const auth = useAuthStore();
    const result = await auth.login('owner@example.mx', 'password123');

    expect(result.status).toBe('mfa_required');
    expect(auth.isAuthenticated).toBe(false);
  });

  it('login returns a typed error on invalid credentials', async () => {
    mockFetch(401, {
      ok: false,
      error: { code: 'AUTH_INVALID_CREDENTIALS', message: 'invalid' },
    });

    const auth = useAuthStore();
    const result = await auth.login('owner@example.mx', 'nope');

    expect(result.status).toBe('error');
    if (result.status === 'error') {
      expect(result.code).toBe('AUTH_INVALID_CREDENTIALS');
    }
    expect(auth.isAuthenticated).toBe(false);
  });

  it('logout clears local state even when the request succeeds', async () => {
    mockFetch(200, { ok: true });
    const auth = useAuthStore();
    auth.hydrate({ userId: 'u1', accountId: 'a1' }, 3);

    await auth.logout();

    expect(auth.isAuthenticated).toBe(false);
    expect(auth.userId).toBeNull();
  });

  it('refresh resets state on failure', async () => {
    mockFetch(401, {
      ok: false,
      error: { code: 'AUTH_REFRESH_REVOKED', message: 'revoked' },
    });

    const auth = useAuthStore();
    auth.hydrate({ userId: 'u1', accountId: 'a1' }, 3);

    const ok = await auth.refresh();

    expect(ok).toBe(false);
    expect(auth.isAuthenticated).toBe(false);
  });

  it('login sends cookies and skips the CSRF header (SkipCsrf on backend)', async () => {
    document.cookie = 'yadron_csrf=abc; path=/';
    const fetchMock = mockFetch(200, {
      ok: true,
      user: { userId: 'u1', accountId: 'a1' },
    });

    const auth = useAuthStore();
    await auth.login('owner@example.mx', 'password123');

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.credentials).toBe('include');
    const headers = init.headers as Record<string, string>;
    // Login explicitly skips CSRF — the cookie exists but we must not echo it.
    expect(headers['X-CSRF-Token']).toBeUndefined();
  });

  it('logout echoes the CSRF cookie in the X-CSRF-Token header', async () => {
    document.cookie = 'yadron_csrf=token-xyz; path=/';
    const fetchMock = mockFetch(200, { ok: true });

    const auth = useAuthStore();
    await auth.logout();

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['X-CSRF-Token']).toBe('token-xyz');
  });
});
