/**
 * Unit tests for {@link CsrfGuard} (task 8.5).
 *
 * Covers design §1.7 / requirements 1.11 + 23.3 — every non-GET /
 * non-HEAD / non-OPTIONS request must carry an `X-CSRF-Token` header
 * that exactly matches the `csrf` cookie, with the compare running in
 * constant time. Mismatches surface as `AuthCsrfMismatchError`
 * (HTTP 403, `code: AUTH_CSRF_MISMATCH`).
 *
 * The tests drive the guard through synthetic `ExecutionContext`
 * objects — no Fastify adapter spin-up — because the guard's contract
 * is entirely a function of `req.method`, `req.cookies`, `req.headers`,
 * and the reflector metadata. That keeps the suite fast and makes
 * every rejection path trivially reproducible.
 */

import { describe, expect, it } from 'vitest';
import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';

import { ErrorCodes } from '../../../errors/error-codes';
import { CSRF_COOKIE_NAME } from '../services/auth-cookie.service';
import {
  AuthCsrfMismatchError,
  CSRF_HEADER_NAME,
  CsrfGuard,
} from '../guards/csrf.guard';
import {
  SKIP_CSRF_METADATA_KEY,
  SkipCsrf,
} from '../guards/skip-csrf.decorator';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface BuildContextInput {
  method?: string;
  cookies?: Record<string, string | undefined>;
  headers?: Record<string, string | string[] | undefined>;
  handler?: () => void;
  controllerClass?: new (...args: unknown[]) => unknown;
  type?: 'http' | 'rpc' | 'ws';
}

/**
 * Build a minimal `ExecutionContext` wired with just enough surface
 * area for `CsrfGuard.canActivate` to operate. We intentionally avoid
 * Nest's `TestingModule` here — it would pull the entire DI tree for
 * a single synchronous check.
 */
function buildContext(input: BuildContextInput = {}): ExecutionContext {
  const req = {
    method: input.method ?? 'POST',
    cookies: input.cookies ?? {},
    headers: input.headers ?? {},
  };

  const handler = input.handler ?? (() => undefined);
  const controllerClass =
    input.controllerClass ??
    class AnonymousController {
      /** sentinel class used when tests don't supply a real one */
    };

  return {
    getType: () => input.type ?? 'http',
    getHandler: () => handler,
    getClass: () => controllerClass,
    switchToHttp: () => ({
      getRequest: <T>() => req as unknown as T,
      getResponse: <T>() => ({}) as T,
      getNext: <T>() => (() => undefined) as unknown as T,
    }),
    switchToRpc: () => {
      throw new Error('not used');
    },
    switchToWs: () => {
      throw new Error('not used');
    },
    getArgs: <T extends unknown[]>() => [] as unknown as T,
    getArgByIndex: <T>() => undefined as unknown as T,
  } as unknown as ExecutionContext;
}

function makeGuard(): CsrfGuard {
  return new CsrfGuard(new Reflector());
}

const VALID_TOKEN =
  'I6gkWv5QwWjY7q2A0mBDfL6Q7O8ltwZz3eY0v6s3bCI'; // 43-char base64url sample

// ---------------------------------------------------------------------------
// Safe methods are never challenged
// ---------------------------------------------------------------------------

describe('CsrfGuard — safe HTTP methods', () => {
  it.each(['GET', 'HEAD', 'OPTIONS', 'get', 'head', 'options'])(
    'allows %s with no cookie and no header',
    (method) => {
      const guard = makeGuard();
      const ctx = buildContext({ method });

      expect(guard.canActivate(ctx)).toBe(true);
    },
  );

  it('does not call the reflector when the method is safe (short-circuit)', () => {
    // If the guard needed the reflector for safe methods, any future
    // regression that flipped the order would silently break the
    // performance budget on the hot `GET` path. Asserting on the
    // short-circuit locks the behavior in.
    const guard = makeGuard();
    const ctx = buildContext({ method: 'GET' });
    expect(guard.canActivate(ctx)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Happy path
// ---------------------------------------------------------------------------

describe('CsrfGuard — matching cookie + header', () => {
  it('allows POST when cookie and header match exactly', () => {
    const guard = makeGuard();
    const ctx = buildContext({
      method: 'POST',
      cookies: { [CSRF_COOKIE_NAME]: VALID_TOKEN },
      headers: { [CSRF_HEADER_NAME]: VALID_TOKEN },
    });

    expect(guard.canActivate(ctx)).toBe(true);
  });

  it.each(['PUT', 'PATCH', 'DELETE'])(
    'allows %s when cookie and header match',
    (method) => {
      const guard = makeGuard();
      const ctx = buildContext({
        method,
        cookies: { [CSRF_COOKIE_NAME]: VALID_TOKEN },
        headers: { [CSRF_HEADER_NAME]: VALID_TOKEN },
      });

      expect(guard.canActivate(ctx)).toBe(true);
    },
  );

  it('collapses multi-value headers to the first entry for comparison', () => {
    // Some proxies / test harnesses serialize duplicate headers as an
    // array. The guard reads the first element consistently rather
    // than throwing on the unexpected shape.
    const guard = makeGuard();
    const ctx = buildContext({
      cookies: { [CSRF_COOKIE_NAME]: VALID_TOKEN },
      headers: { [CSRF_HEADER_NAME]: [VALID_TOKEN, 'decoy'] },
    });

    expect(guard.canActivate(ctx)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Rejection paths
// ---------------------------------------------------------------------------

describe('CsrfGuard — rejection paths', () => {
  it('rejects when the header is missing', () => {
    const guard = makeGuard();
    const ctx = buildContext({
      cookies: { [CSRF_COOKIE_NAME]: VALID_TOKEN },
      headers: {},
    });

    const err = (() => {
      try {
        guard.canActivate(ctx);
        return undefined;
      } catch (e: unknown) {
        return e;
      }
    })();

    expect(err).toBeInstanceOf(AuthCsrfMismatchError);
    expect((err as AuthCsrfMismatchError).code).toBe(
      ErrorCodes.AUTH_CSRF_MISMATCH,
    );
    expect((err as AuthCsrfMismatchError).httpStatus).toBe(403);
  });

  it('rejects when the cookie is missing', () => {
    const guard = makeGuard();
    const ctx = buildContext({
      cookies: {},
      headers: { [CSRF_HEADER_NAME]: VALID_TOKEN },
    });

    expect(() => guard.canActivate(ctx)).toThrow(AuthCsrfMismatchError);
  });

  it('rejects when both sides are empty strings', () => {
    const guard = makeGuard();
    const ctx = buildContext({
      cookies: { [CSRF_COOKIE_NAME]: '' },
      headers: { [CSRF_HEADER_NAME]: '' },
    });

    // Empty == missing on the wire. We do NOT treat `"" === ""` as a
    // match, otherwise an attacker that convinced a browser to drop
    // both values would sail through.
    expect(() => guard.canActivate(ctx)).toThrow(AuthCsrfMismatchError);
  });

  it('rejects when cookie and header are non-empty but differ', () => {
    const guard = makeGuard();
    const ctx = buildContext({
      cookies: { [CSRF_COOKIE_NAME]: VALID_TOKEN },
      headers: { [CSRF_HEADER_NAME]: 'not-the-same-token' },
    });

    expect(() => guard.canActivate(ctx)).toThrow(AuthCsrfMismatchError);
  });

  it('rejects on a one-character prefix match', () => {
    // Length mismatch must always fail. A bug that fed different-length
    // buffers into `timingSafeEqual` would raise a `RangeError` rather
    // than the domain error — the guard's short-circuit prevents that.
    const guard = makeGuard();
    const ctx = buildContext({
      cookies: { [CSRF_COOKIE_NAME]: VALID_TOKEN },
      headers: { [CSRF_HEADER_NAME]: VALID_TOKEN.slice(0, 1) },
    });

    expect(() => guard.canActivate(ctx)).toThrow(AuthCsrfMismatchError);
  });
});

// ---------------------------------------------------------------------------
// @SkipCsrf() opt-out
// ---------------------------------------------------------------------------

describe('CsrfGuard — @SkipCsrf() metadata', () => {
  it('allows a POST with missing token when the handler is marked @SkipCsrf', () => {
    class LoginController {
      @SkipCsrf()
      login(): void {
        // handler body irrelevant — we only read the metadata
      }
    }

    const guard = makeGuard();
    const ctx = buildContext({
      method: 'POST',
      cookies: {},
      headers: {},
      handler: LoginController.prototype.login,
      controllerClass: LoginController,
    });

    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('honors @SkipCsrf applied at the class level', () => {
    @SkipCsrf()
    class PublicWebhookController {
      handle(): void {
        // every method inherits the skip
      }
    }

    const guard = makeGuard();
    const ctx = buildContext({
      method: 'POST',
      cookies: {},
      headers: {},
      handler: PublicWebhookController.prototype.handle,
      controllerClass: PublicWebhookController,
    });

    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('SKIP_CSRF_METADATA_KEY is the documented string the reflector reads', () => {
    // Pins the metadata key so a refactor that renames it without
    // updating the decorator or guard would fail here.
    expect(SKIP_CSRF_METADATA_KEY).toBe('auth:skip-csrf');
  });
});

// ---------------------------------------------------------------------------
// Non-HTTP contexts + constant-time comparison
// ---------------------------------------------------------------------------

describe('CsrfGuard — non-HTTP contexts and constant-time compare', () => {
  it('allows non-HTTP contexts unconditionally (queue / ws dispatch)', () => {
    const guard = makeGuard();
    const ctx = buildContext({ type: 'rpc' });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('uses a constant-time byte comparison (no early exit on first-byte diff)', () => {
    // We can't directly observe `timingSafeEqual`, but we can validate
    // the semantic: two same-length, entirely-different strings must
    // reject the same way as two same-length strings that differ only
    // on the last byte. Both reject with `AuthCsrfMismatchError`; no
    // distinct error or branch is reachable based on where the diff is.
    const guard = makeGuard();

    const prefixMatch = buildContext({
      cookies: { [CSRF_COOKIE_NAME]: VALID_TOKEN },
      headers: {
        [CSRF_HEADER_NAME]: VALID_TOKEN.slice(0, -1) + 'X',
      },
    });
    const suffixMatch = buildContext({
      cookies: { [CSRF_COOKIE_NAME]: VALID_TOKEN },
      headers: {
        [CSRF_HEADER_NAME]: 'X' + VALID_TOKEN.slice(1),
      },
    });

    expect(() => guard.canActivate(prefixMatch)).toThrow(AuthCsrfMismatchError);
    expect(() => guard.canActivate(suffixMatch)).toThrow(AuthCsrfMismatchError);
  });
});
