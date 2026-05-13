/**
 * Unit tests for {@link AuthCookieService} (task 8.4).
 *
 * The cookie contract is the one place every security attribute from
 * design §1.7 must be emitted exactly right — HttpOnly, Secure,
 * SameSite=Lax, narrow Path, matching Max-Age. These tests fix the
 * attributes at the service boundary so a later change to the helper
 * cannot silently loosen any of them.
 *
 * We intentionally do NOT spin up Fastify — every assertion is made
 * against the options tree passed to `reply.setCookie` /
 * `reply.clearCookie`. That keeps the suite synchronous and fast while
 * still covering what actually lands in the Set-Cookie header.
 */

import { describe, expect, it, vi } from 'vitest';
import type { FastifyReply } from 'fastify';

import { ConfigService } from '../../../infra/config/config.service';
import { loadEnv } from '../../../infra/config/env';
import {
  ACCESS_COOKIE_NAME,
  ACCESS_COOKIE_PATH,
  AuthCookieService,
  CSRF_COOKIE_NAME,
  CSRF_COOKIE_PATH,
  REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_PATH,
} from '../services/auth-cookie.service';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeConfig(
  overrides: Record<string, string> = {},
): ConfigService {
  return new ConfigService(loadEnv({ NODE_ENV: 'test', ...overrides }));
}

function makeReply(): {
  reply: FastifyReply;
  setCookie: ReturnType<typeof vi.fn>;
  clearCookie: ReturnType<typeof vi.fn>;
} {
  const setCookie = vi.fn();
  const clearCookie = vi.fn();
  const reply = {
    setCookie,
    clearCookie,
  } as unknown as FastifyReply;
  return { reply, setCookie, clearCookie };
}

// ---------------------------------------------------------------------------
// setAccessCookie
// ---------------------------------------------------------------------------

describe('AuthCookieService.setAccessCookie', () => {
  it('emits the documented attributes (HttpOnly, Secure, SameSite=lax, Path=/api)', () => {
    const service = new AuthCookieService(makeConfig());
    const { reply, setCookie } = makeReply();

    service.setAccessCookie(reply, 'the-access-jwt');

    expect(setCookie).toHaveBeenCalledTimes(1);
    const [name, token, options] = setCookie.mock.calls[0] ?? [];
    expect(name).toBe(ACCESS_COOKIE_NAME);
    expect(name).toBe('yadron_access');
    expect(token).toBe('the-access-jwt');
    expect(options).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: ACCESS_COOKIE_PATH,
      signed: false,
    });
    expect(options.path).toBe('/api');
  });

  it('Max-Age tracks AUTH_JWT_ACCESS_TTL_SECONDS exactly', () => {
    const service = new AuthCookieService(
      makeConfig({ AUTH_JWT_ACCESS_TTL_SECONDS: '123' }),
    );
    const { reply, setCookie } = makeReply();

    service.setAccessCookie(reply, 'jwt');

    const options = setCookie.mock.calls[0]?.[2];
    expect(options.maxAge).toBe(123);
  });

  it('drops Secure in development so plaintext localhost still receives the cookie', () => {
    const service = new AuthCookieService(
      makeConfig({ NODE_ENV: 'development' }),
    );
    const { reply, setCookie } = makeReply();

    service.setAccessCookie(reply, 'jwt');

    const options = setCookie.mock.calls[0]?.[2];
    expect(options.secure).toBe(false);
    // Everything else must stay locked down.
    expect(options.httpOnly).toBe(true);
    expect(options.sameSite).toBe('lax');
    expect(options.path).toBe('/api');
  });

  it('keeps Secure on in production', () => {
    const service = new AuthCookieService(
      makeConfig({
        NODE_ENV: 'production',
        COOKIE_SECRET:
          'production-cookie-secret-that-is-at-least-32-chars-long',
      }),
    );
    const { reply, setCookie } = makeReply();

    service.setAccessCookie(reply, 'jwt');
    expect(setCookie.mock.calls[0]?.[2].secure).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// setRefreshCookie
// ---------------------------------------------------------------------------

describe('AuthCookieService.setRefreshCookie', () => {
  it('emits the documented attributes with Path scoped to /api/v1/auth', () => {
    const service = new AuthCookieService(makeConfig());
    const { reply, setCookie } = makeReply();

    service.setRefreshCookie(reply, 'raw-refresh-token');

    const [name, token, options] = setCookie.mock.calls[0] ?? [];
    expect(name).toBe(REFRESH_COOKIE_NAME);
    expect(name).toBe('yadron_refresh');
    expect(token).toBe('raw-refresh-token');
    expect(options).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: REFRESH_COOKIE_PATH,
      signed: false,
    });
    expect(options.path).toBe('/api/v1/auth');
  });

  it('Max-Age mirrors AUTH_REFRESH_TTL_DAYS converted to seconds', () => {
    const service = new AuthCookieService(
      makeConfig({ AUTH_REFRESH_TTL_DAYS: '7' }),
    );
    const { reply, setCookie } = makeReply();

    service.setRefreshCookie(reply, 'rt');

    const options = setCookie.mock.calls[0]?.[2];
    expect(options.maxAge).toBe(7 * 24 * 60 * 60);
  });
});

// ---------------------------------------------------------------------------
// clearAuthCookies
// ---------------------------------------------------------------------------

describe('AuthCookieService.clearAuthCookies', () => {
  it('clears all three cookies carrying the same Path + attributes as the setters', () => {
    const service = new AuthCookieService(makeConfig());
    const { reply, clearCookie } = makeReply();

    service.clearAuthCookies(reply);

    expect(clearCookie).toHaveBeenCalledTimes(3);
    const calls = clearCookie.mock.calls;
    const accessCall = calls.find(
      (c) => c[0] === ACCESS_COOKIE_NAME,
    );
    const refreshCall = calls.find(
      (c) => c[0] === REFRESH_COOKIE_NAME,
    );
    const csrfCall = calls.find(
      (c) => c[0] === CSRF_COOKIE_NAME,
    );

    expect(accessCall?.[1]).toMatchObject({
      path: ACCESS_COOKIE_PATH,
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      signed: false,
    });
    expect(refreshCall?.[1]).toMatchObject({
      path: REFRESH_COOKIE_PATH,
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      signed: false,
    });
    // CSRF cookie MUST clear with `httpOnly: false` — the browser
    // matches cookies by (name, domain, path) but the test pins the
    // whole options tree to keep the attribute contract visible.
    expect(csrfCall?.[1]).toMatchObject({
      path: CSRF_COOKIE_PATH,
      httpOnly: false,
      secure: true,
      sameSite: 'lax',
      signed: false,
    });
  });
});

// ---------------------------------------------------------------------------
// setCsrfCookie
// ---------------------------------------------------------------------------

describe('AuthCookieService.setCsrfCookie', () => {
  it('emits a non-HttpOnly cookie with SameSite=lax and Path=/api', () => {
    const service = new AuthCookieService(makeConfig());
    const { reply, setCookie } = makeReply();

    const token = service.setCsrfCookie(reply, 'fixed-token');

    expect(setCookie).toHaveBeenCalledTimes(1);
    const [name, value, options] = setCookie.mock.calls[0] ?? [];
    expect(name).toBe(CSRF_COOKIE_NAME);
    expect(name).toBe('yadron_csrf');
    expect(value).toBe('fixed-token');
    expect(token).toBe('fixed-token');
    expect(options).toMatchObject({
      httpOnly: false,
      secure: true,
      sameSite: 'lax',
      path: CSRF_COOKIE_PATH,
      signed: false,
    });
    expect(options.path).toBe('/api');
  });

  it('generates a fresh base64url token when none is provided', () => {
    const service = new AuthCookieService(makeConfig());
    const { reply, setCookie } = makeReply();

    const a = service.setCsrfCookie(reply);
    const b = service.setCsrfCookie(reply);

    // 32 bytes of entropy base64url-encode to 43 chars without padding.
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(b).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // Distinct values on repeated calls — randomBytes is doing its job.
    expect(a).not.toBe(b);
    expect(setCookie).toHaveBeenCalledTimes(2);
    expect(setCookie.mock.calls[0]?.[1]).toBe(a);
    expect(setCookie.mock.calls[1]?.[1]).toBe(b);
  });

  it('Max-Age tracks AUTH_JWT_ACCESS_TTL_SECONDS so the CSRF value rotates on the access cadence', () => {
    const service = new AuthCookieService(
      makeConfig({ AUTH_JWT_ACCESS_TTL_SECONDS: '777' }),
    );
    const { reply, setCookie } = makeReply();

    service.setCsrfCookie(reply);

    const options = setCookie.mock.calls[0]?.[2];
    expect(options.maxAge).toBe(777);
  });

  it('drops Secure in development so plaintext localhost still receives the cookie', () => {
    const service = new AuthCookieService(
      makeConfig({ NODE_ENV: 'development' }),
    );
    const { reply, setCookie } = makeReply();

    service.setCsrfCookie(reply, 'x');

    const options = setCookie.mock.calls[0]?.[2];
    expect(options.secure).toBe(false);
    // Every other attribute stays locked down — `httpOnly` still false
    // (frontend must read it), `sameSite` still lax, path still `/api`.
    expect(options.httpOnly).toBe(false);
    expect(options.sameSite).toBe('lax');
    expect(options.path).toBe('/api');
  });

  it('keeps Secure on in production', () => {
    const service = new AuthCookieService(
      makeConfig({
        NODE_ENV: 'production',
        COOKIE_SECRET:
          'production-cookie-secret-that-is-at-least-32-chars-long',
      }),
    );
    const { reply, setCookie } = makeReply();

    service.setCsrfCookie(reply, 'x');
    expect(setCookie.mock.calls[0]?.[2].secure).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Options accessors (convenience for other module tests)
// ---------------------------------------------------------------------------

describe('AuthCookieService option accessors', () => {
  it('accessCookieOptions surfaces the same tree setAccessCookie uses', () => {
    const service = new AuthCookieService(makeConfig());
    const opts = service.accessCookieOptions();

    expect(opts).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/api',
      maxAge: 900,
      signed: false,
    });
  });

  it('refreshCookieOptions surfaces the same tree setRefreshCookie uses', () => {
    const service = new AuthCookieService(makeConfig());
    const opts = service.refreshCookieOptions();

    expect(opts).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/api/v1/auth',
      maxAge: 30 * 24 * 60 * 60,
      signed: false,
    });
  });

  it('csrfCookieOptions surfaces the same tree setCsrfCookie uses', () => {
    const service = new AuthCookieService(makeConfig());
    const opts = service.csrfCookieOptions();

    expect(opts).toEqual({
      httpOnly: false,
      secure: true,
      sameSite: 'lax',
      path: '/api',
      maxAge: 900,
      signed: false,
    });
  });
});
