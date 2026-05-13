/**
 * `CsrfGuard` — global double-submit CSRF validator (task 8.5).
 *
 * Design refs: §1.7 — "CSRF mitigation for mutating endpoints:
 * double-submit token (`X-CSRF-Token` header echoing `csrf` cookie
 * value) on all non-GET routes."
 * Requirement refs: 1.11 (reject mismatches with `AUTH_CSRF_MISMATCH`),
 * 23.3 (enforce double-submit on every mutating request).
 *
 * Behavior:
 *   - Skip GET, HEAD, OPTIONS — RFC 7231 declares them "safe", and
 *     a form-submission CSRF attack cannot rely on them to mutate
 *     state. Our API also never produces Set-Cookie on them, so the
 *     carve-out is lossless.
 *   - Skip handlers marked with {@link SkipCsrf}. The auth module
 *     uses this for `POST /auth/login` + `POST /auth/register`:
 *     those requests have no session yet, so the client cannot echo
 *     a cookie it does not own. Every other mutating route must
 *     present the token.
 *   - Read the `csrf` cookie (name {@link CSRF_COOKIE_NAME}) and the
 *     `x-csrf-token` request header. Both must be non-empty strings
 *     of equal byte length; otherwise reject.
 *   - Compare constant-time via `crypto.timingSafeEqual` so a
 *     partial-match attack cannot leak the expected token byte by
 *     byte through response-timing oracles.
 *   - On any failure throw {@link AuthCsrfMismatchError}; the global
 *     `HttpExceptionFilter` maps it to
 *     `{ ok: false, error: { code: 'AUTH_CSRF_MISMATCH', ... } }`
 *     at HTTP 403.
 *
 * The guard is registered globally in `AppModule` via `APP_GUARD` so
 * the opt-out is explicit (decorator) rather than the opt-in being
 * implicit (remembering to attach the guard to each controller). A
 * route that forgets `@SkipCsrf` on a login endpoint surfaces as a
 * clear 403 in the first smoke test; the inverse — forgetting to
 * attach the guard to a new mutating endpoint — would be a silent
 * security bug.
 */

import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { timingSafeEqual } from 'node:crypto';
import type { FastifyRequest } from 'fastify';

import { DomainError } from '../../../errors/domain-error';
import { ErrorCodes, type ErrorCode } from '../../../errors/error-codes';
import { CSRF_COOKIE_NAME } from '../services/auth-cookie.service';
import { SKIP_CSRF_METADATA_KEY } from './skip-csrf.decorator';

/**
 * HTTP header the frontend echoes the `csrf` cookie value through.
 * Exported so the DX documentation and any future middleware can
 * reference the exact string without literal drift.
 */
export const CSRF_HEADER_NAME = 'x-csrf-token';

/** Set of HTTP methods that do NOT require a CSRF token. */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Thrown when the double-submit validation fails — missing cookie,
 * missing header, length mismatch, or byte-level mismatch. The HTTP
 * filter renders it as
 * `{ ok: false, error: { code: 'AUTH_CSRF_MISMATCH', ... } }` with
 * status 403 (Forbidden).
 *
 * 403 (not 401) is deliberate: the request may carry a perfectly
 * valid session cookie — it just failed the CSRF check. The client
 * should not retry by re-authenticating; it should refresh the CSRF
 * cookie + header and retry the original call.
 */
export class AuthCsrfMismatchError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.AUTH_CSRF_MISMATCH;
  readonly httpStatus = 403;
}

/**
 * Fastify's request type gets `cookies` / `headers` populated by
 * `@fastify/cookie` and the core parser respectively. We re-declare
 * the subset we read so a missing plugin registration surfaces as
 * a type error rather than an ambient any at call time.
 */
type RequestWithCookies = FastifyRequest & {
  cookies: Record<string, string | undefined>;
  headers: Record<string, string | string[] | undefined>;
  method: string;
};

@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    // Only HTTP contexts run through CSRF — microservice / queue
    // dispatches have no browser-origin exposure. Returning `true`
    // defers to the transport-specific auth layer for those.
    if (context.getType() !== 'http') return true;

    const req = context.switchToHttp().getRequest<RequestWithCookies>();
    const method = (req.method ?? 'GET').toUpperCase();

    if (SAFE_METHODS.has(method)) return true;

    // Reflection-based opt-out. Reading both handler and class scopes
    // lets a whole controller (e.g. a public webhook controller) opt
    // out without spraying the decorator on every method.
    const skip = this.reflector.getAllAndOverride<boolean | undefined>(
      SKIP_CSRF_METADATA_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (skip === true) return true;

    const cookieValue = readCookie(req, CSRF_COOKIE_NAME);
    const headerValue = readHeader(req, CSRF_HEADER_NAME);

    // Missing / empty either side is a mismatch. Surfacing the same
    // error code for every failure mode keeps the wire contract
    // simple (client flow: "re-fetch the cookie, retry the call");
    // an attacker already knows they don't have the token.
    if (cookieValue.length === 0 || headerValue.length === 0) {
      throw new AuthCsrfMismatchError(
        'CSRF token missing — cookie or X-CSRF-Token header is absent.',
      );
    }

    if (!constantTimeEqualStrings(cookieValue, headerValue)) {
      throw new AuthCsrfMismatchError(
        'CSRF token mismatch — X-CSRF-Token header does not match csrf cookie.',
      );
    }

    return true;
  }
}

/**
 * Pull a cookie value off the Fastify request, normalizing to an
 * empty string when absent. The guard treats "missing" and "empty"
 * as the same failure mode.
 */
function readCookie(req: RequestWithCookies, name: string): string {
  const raw = req.cookies?.[name];
  return typeof raw === 'string' ? raw : '';
}

/**
 * Pull an HTTP header value, treating multi-value arrays as the first
 * element (Node's `IncomingMessage` collapses most headers itself;
 * `Cookie` is the notable exception and isn't relevant here).
 */
function readHeader(req: RequestWithCookies, name: string): string {
  const raw = req.headers?.[name];
  if (typeof raw === 'string') return raw;
  if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'string') {
    return raw[0];
  }
  return '';
}

/**
 * Constant-time string comparison. `crypto.timingSafeEqual` REQUIRES
 * both buffers to have the same byte length — passing different
 * lengths throws a `RangeError`. We short-circuit on length mismatch
 * so differently-sized inputs fall through as "unequal" without a
 * side-channel leak.
 *
 * The length short-circuit itself is not a timing leak worth worrying
 * about: the length of a CSRF token is fixed by the issuer
 * (`AuthCookieService.setCsrfCookie` emits 32 bytes of entropy as a
 * 43-char base64url string), so every legitimate request has the
 * same shape and a length mismatch is always an attack payload.
 */
function constantTimeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}
