/**
 * `AuthCookieService` — single source of truth for every cookie
 * attribute the auth module emits (task 8.4 + 8.5).
 *
 * Design refs: §1.7 — "Both cookies: HttpOnly, Secure, SameSite=Lax,
 * Path=/api." + "CSRF mitigation for mutating endpoints: double-submit
 * token (`X-CSRF-Token` header echoing `csrf` cookie value)."
 * Requirement refs: 1.4 — access + refresh cookies carry the
 * documented attributes. 1.11 / 23.3 — CSRF cookie is issued here
 * and consumed by `CsrfGuard`.
 *
 * Keeping every `setCookie` / `clearCookie` call funneled through this
 * one service is deliberate: a misconfigured cookie attribute is a
 * security bug that is easy to ship by accident (HttpOnly flipped
 * because of a code-review churn, SameSite silently dropped because a
 * helper was inlined). One audit point is worth the extra indirection.
 *
 * Path scoping:
 *   - Access cookie → `Path=/api` so every API route sees it.
 *   - Refresh cookie → `Path=/api/v1/auth` so it is only sent back on
 *     the auth endpoints that actually need it. Narrower path = lower
 *     leak surface (it never travels with unrelated route hits).
 *
 * `Secure`:
 *   - On in every non-`development` environment. The local dev server
 *     runs over plaintext HTTP, and `Secure` cookies never land on
 *     `http://localhost`, so we disable it there. `test` keeps it on
 *     so cookie-attribute assertions in unit tests reflect production.
 */

import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { FastifyReply } from 'fastify';

import { ConfigService } from '../../../infra/config/config.service';

/**
 * Cookie names emitted by the auth module. Exported as named constants
 * so tests (and any future middleware that reads them) can reference
 * the exact strings without string-literal drift.
 */
export const ACCESS_COOKIE_NAME = 'yadron_access';
export const REFRESH_COOKIE_NAME = 'yadron_refresh';

/**
 * CSRF double-submit cookie (task 8.5, design §1.7). The frontend reads
 * this value (the cookie is deliberately NOT HttpOnly) and echoes it
 * on every mutating request via the `X-CSRF-Token` header; `CsrfGuard`
 * then compares the two constant-time. Same origin = same cookie-set,
 * so an attacker site cannot forge matching header + cookie.
 */
export const CSRF_COOKIE_NAME = 'yadron_csrf';

/** Path the access cookie is scoped to — every `/api/*` route. */
export const ACCESS_COOKIE_PATH = '/api';

/**
 * Path the refresh cookie is scoped to — only the auth endpoints under
 * `/api/v1/auth/*` (login, logout, refresh). Keeping the path narrow
 * means the refresh token never rides along on unrelated API calls.
 */
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

/**
 * Path the CSRF cookie is scoped to — every `/api/*` route. The
 * frontend needs access to the value from any page that will call a
 * mutating endpoint, so keeping the path wide matches the cookie's
 * role as the "echo-me" counterpart to the `X-CSRF-Token` header.
 */
export const CSRF_COOKIE_PATH = '/api';

/**
 * Shape we pass into Fastify's cookie plugin. `@fastify/cookie`
 * accepts a superset of attributes; we only expose the ones the design
 * documents so reviewers can see the contract at the call site.
 */
export interface AuthCookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: 'lax';
  path: string;
  /**
   * TTL in seconds relative to issue time. Mirrors the
   * `Max-Age` cookie attribute the Set-Cookie header emits.
   */
  maxAge: number;
  /**
   * Cookies are not signed — the access token is already a signed JWT
   * and the refresh token is an opaque 256-bit random value that is
   * verified against a SHA-256 lookup in the DB. Signing at the cookie
   * layer would add no security and couple us to `COOKIE_SECRET`
   * rotation (design §1.20). Explicit `false` keeps reviewers from
   * wondering.
   */
  signed: false;
}

/**
 * Options shape for the CSRF cookie. Mirrors {@link AuthCookieOptions}
 * except `httpOnly` is `false` — the frontend MUST be able to read
 * the value via `document.cookie` to echo it into the `X-CSRF-Token`
 * header (design §1.7 double-submit pattern). Every other security
 * attribute stays as strict as the access + refresh cookies: `Secure`
 * in prod, `SameSite=Lax`, unsigned.
 */
export interface CsrfCookieOptions {
  httpOnly: false;
  secure: boolean;
  sameSite: 'lax';
  path: string;
  maxAge: number;
  signed: false;
}

@Injectable()
export class AuthCookieService {
  constructor(private readonly config: ConfigService) {}

  /**
   * Set the access-token cookie on the outbound reply.
   *
   * `maxAge` is sourced from `AUTH_JWT_ACCESS_TTL_SECONDS` so the
   * cookie expires exactly when the JWT `exp` claim does. If they
   * drifted, clients could hold a valid cookie with an expired JWT
   * (or vice-versa) and users would see confusing half-logged-in
   * states. Keeping both read from the same env variable forces
   * them to stay aligned.
   */
  setAccessCookie(reply: FastifyReply, token: string): void {
    reply.setCookie(ACCESS_COOKIE_NAME, token, this.accessCookieOptions());
  }

  /**
   * Set the refresh-token cookie. The cookie's `Max-Age` mirrors the
   * DB-side absolute expiry (`AUTH_REFRESH_TTL_DAYS`) so a stolen
   * cookie is useless after the same wall-clock window the server
   * accepts it.
   */
  setRefreshCookie(reply: FastifyReply, token: string): void {
    reply.setCookie(REFRESH_COOKIE_NAME, token, this.refreshCookieOptions());
  }

  /**
   * Set the CSRF double-submit cookie (task 8.5, design §1.7).
   *
   * Unlike the access / refresh cookies, this one is NOT HttpOnly —
   * the frontend reads the value to echo it on every mutating request
   * through the `X-CSRF-Token` header. `CsrfGuard` then compares the
   * two constant-time. Same origin = same cookie-set, so an attacker
   * site cannot mint a header that matches the victim's cookie.
   *
   * The cookie lifetime tracks the access-token TTL, not the refresh
   * window: a CSRF value that outlives an expired session has no
   * practical purpose, and rotating it on every login + refresh (see
   * `AuthController.login` / `AuthController.refresh`) keeps the
   * token fresh without a dedicated endpoint.
   *
   * @param reply Fastify reply the cookie is attached to.
   * @param token Optional pre-minted token. Callers typically omit it
   *   and let this method generate a fresh 32-byte / base64url value
   *   via `crypto.randomBytes`; the parameter is exposed for tests
   *   that want deterministic values.
   * @returns The token that was written to the cookie — the controller
   *   forwards it to the caller (or logs it for audit correlation) as
   *   needed. This is NOT a secret per se (it goes on the wire in
   *   both the cookie and the header), so returning it is fine.
   */
  setCsrfCookie(reply: FastifyReply, token?: string): string {
    const value =
      token !== undefined && token.length > 0
        ? token
        : randomBytes(32).toString('base64url');
    reply.setCookie(CSRF_COOKIE_NAME, value, this.csrfCookieOptions());
    return value;
  }

  /**
   * Clear both cookies. Called on logout and on any refresh failure
   * (theft detection, revoked / expired token) so the browser drops
   * its copies immediately. `clearCookie` emits `Max-Age=0` + an
   * epoch `Expires`, and MUST carry the same `Path` as the original
   * set — otherwise the browser treats it as a different cookie and
   * the old value lingers. We rebuild the options the same way the
   * set methods do to guarantee the paths match.
   *
   * The CSRF cookie is cleared alongside the session cookies so the
   * browser does not keep echoing a stale token on any post-logout
   * request that happens to be in-flight.
   */
  clearAuthCookies(reply: FastifyReply): void {
    reply.clearCookie(ACCESS_COOKIE_NAME, {
      path: ACCESS_COOKIE_PATH,
      httpOnly: true,
      secure: this.isSecure(),
      sameSite: 'lax',
      signed: false,
    });
    reply.clearCookie(REFRESH_COOKIE_NAME, {
      path: REFRESH_COOKIE_PATH,
      httpOnly: true,
      secure: this.isSecure(),
      sameSite: 'lax',
      signed: false,
    });
    reply.clearCookie(CSRF_COOKIE_NAME, {
      path: CSRF_COOKIE_PATH,
      httpOnly: false,
      secure: this.isSecure(),
      sameSite: 'lax',
      signed: false,
    });
  }

  /**
   * Expose the resolved access-cookie options. Primarily here so
   * unit tests can assert the attribute tree without reaching into
   * private state.
   */
  accessCookieOptions(): AuthCookieOptions {
    return {
      httpOnly: true,
      secure: this.isSecure(),
      sameSite: 'lax',
      path: ACCESS_COOKIE_PATH,
      maxAge: this.config.authJwtAccessTtlSeconds,
      signed: false,
    };
  }

  /** Expose the resolved refresh-cookie options — same reasoning as above. */
  refreshCookieOptions(): AuthCookieOptions {
    return {
      httpOnly: true,
      secure: this.isSecure(),
      sameSite: 'lax',
      path: REFRESH_COOKIE_PATH,
      maxAge: this.config.authRefreshTtlDays * 24 * 60 * 60,
      signed: false,
    };
  }

  /**
   * Expose the resolved CSRF-cookie options. Note `httpOnly: false` —
   * the frontend needs to read the value to echo it into the
   * `X-CSRF-Token` header (design §1.7 double-submit pattern). The
   * `Max-Age` tracks the access-token TTL so the CSRF token rotates
   * on the same cadence as the access session.
   */
  csrfCookieOptions(): CsrfCookieOptions {
    return {
      httpOnly: false,
      secure: this.isSecure(),
      sameSite: 'lax',
      path: CSRF_COOKIE_PATH,
      maxAge: this.config.authJwtAccessTtlSeconds,
      signed: false,
    };
  }

  /**
   * `Secure` is on everywhere except `development`. The local dev
   * server runs HTTP on `localhost` where the browser drops `Secure`
   * cookies entirely; flipping it off in that one environment keeps
   * dev ergonomic without compromising test / prod.
   */
  private isSecure(): boolean {
    return !this.config.isDevelopment;
  }
}
