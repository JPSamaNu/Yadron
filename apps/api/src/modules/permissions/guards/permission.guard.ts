/**
 * `PermissionGuard` — global Nest guard that enforces
 * `@RequirePermission(code)` metadata on every HTTP handler (task 9.6).
 *
 * Design refs:
 *   - §3.4 "Backend — three layers, all must agree. 1. Route guard
 *     (`PermissionGuard`): Global guard. Every controller method MUST
 *     declare `@RequirePermission('code')`."
 *   - §1.7 — JWT authentication via the `yadron_access` cookie; the
 *     guard parses the token through {@link TokenSignerService}.
 *   - §1.9 — the guard is the single authorization call-site for HTTP
 *     handlers; service-layer defensive checks (step 2 of §3.4)
 *     consume the same {@link PermissionResolverService}.
 *
 * Requirement refs:
 *   - 5.6 — the JWT's `permVersion` is compared against the current
 *     `User.permVersion`; a mismatch forces a 401 so the client
 *     re-authenticates. This is the documented staleness signal for
 *     a permission edit that happened between issuance and request.
 *   - 5.7 — every non-exempt HTTP handler is gated. A handler lacking
 *     the decorator is allowed through (the documented pattern for
 *     public endpoints like `/healthz` or `/auth/*`). Boot-time
 *     completeness checks are an orthogonal concern (task 9.6
 *     follow-up) and live in their own module.
 *   - 5.8 — on ALLOW, the resolved data scope is attached to
 *     `req.user.dataScope` so the repository layer can narrow queries
 *     consistently. On DENY, the guard throws
 *     {@link PermissionDeniedError} and the handler never runs.
 *
 * Failure modes surfaced as typed errors:
 *   - No cookie / empty token          → `AuthTokenInvalidError` (401)
 *   - JWT malformed / tampered / wrong
 *     algorithm / expired              → `AuthTokenInvalidError` (401)
 *   - JWT `permVersion` stale vs DB    → `AuthTokenInvalidError` (401)
 *   - User no longer exists            → `AuthTokenInvalidError` (401)
 *   - Resolver returns DENY            → `PermissionDeniedError` (403)
 *
 * The guard is wired as an `APP_GUARD` in {@link PermissionsModule}.
 * Non-HTTP contexts (RPC / WS dispatches) are allowed unconditionally
 * — those transports have no browser-origin exposure and use their
 * own auth layer.
 */

import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';

import { DomainError } from '../../../errors/domain-error';
import { ErrorCodes, type ErrorCode } from '../../../errors/error-codes';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  ACCESS_COOKIE_NAME,
  AuthTokenInvalidError,
  TokenSignerService,
  type AccessTokenPayload,
} from '../../auth';

import type { DataScope, PermissionCode } from '../domain/permission-catalog';
import type {
  PermissionDecision,
  PermissionReason,
} from '../domain/permission-resolver';
import type { UserContext } from '../decorators/current-user.decorator';
import { PERMISSION_METADATA_KEY } from '../decorators/require-permission.decorator';
import { REQUIRE_AUTH_METADATA_KEY } from '../decorators/require-auth.decorator';
import { PermissionResolverService } from '../services/permission-resolver.service';

/**
 * Thrown when the resolver returns a DENY verdict. HTTP 403 — the
 * request carried a valid session; the session simply cannot perform
 * this action. The `context` body echoes the resolver's `reason` so
 * the FE can render an accurate message (e.g. "your account is
 * disabled" for `USER_DISABLED`) without a second lookup.
 */
export class PermissionDeniedError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.FORBIDDEN;
  readonly httpStatus = 403;

  constructor(
    message: string,
    context: {
      readonly reason: PermissionReason;
      readonly permissionCode: PermissionCode;
    },
  ) {
    super(message, { ...context });
  }
}

/**
 * Fastify request with the cookie jar typed. `@fastify/cookie`
 * augments the interface globally but we re-declare the subset we
 * read so a missing plugin registration surfaces as a type error.
 */
type RequestWithAuth = FastifyRequest & {
  cookies: Record<string, string | undefined>;
  user?: UserContext;
};

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenSignerService,
    private readonly prisma: PrismaService,
    private readonly resolver: PermissionResolverService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Non-HTTP transports (BullMQ workers, WS gateway) use their own
    // auth layer — the global guard is HTTP-only.
    if (context.getType() !== 'http') return true;

    const requiredCode = this.reflector.getAllAndOverride<
      PermissionCode | undefined
    >(PERMISSION_METADATA_KEY, [context.getHandler(), context.getClass()]);

    const requireAuthOnly = this.reflector.getAllAndOverride<
      boolean | undefined
    >(REQUIRE_AUTH_METADATA_KEY, [context.getHandler(), context.getClass()]);

    // No decorator → no enforcement. `/healthz`, `/auth/*`, and the
    // OpenAPI doc are the documented cases. Controllers that forget
    // the decorator are caught by the boot-time completeness check
    // (task 9.6 follow-up) rather than by silent 403s here.
    if (requiredCode === undefined && requireAuthOnly !== true) return true;

    const req = context.switchToHttp().getRequest<RequestWithAuth>();

    const principal = await this.extractPrincipal(req);
    await this.assertFreshPermVersion(principal);

    // `@RequireAuth()` without a `@RequirePermission(code)` — the
    // endpoint only needs a valid session + fresh permVersion. The
    // resolver is skipped; `req.user` is built from the JWT claims
    // alone, without a `dataScope` (no authorization decision = no
    // scope to pin).
    if (requiredCode === undefined) {
      req.user = this.buildUserContextFromPrincipal(principal);
      return true;
    }

    const decision = await this.resolver.resolve(
      principal.userId,
      requiredCode,
    );

    if (decision === null) {
      // User was deleted between token issue and now. Treat as a
      // re-auth signal rather than a bare 403.
      throw new AuthTokenInvalidError(
        'Access token subject no longer exists.',
      );
    }

    if (decision.effect === 'DENY') {
      throw new PermissionDeniedError(
        `Permission denied: ${requiredCode} (${decision.reason}).`,
        { reason: decision.reason, permissionCode: requiredCode },
      );
    }

    req.user = this.buildUserContext(principal, decision);
    return true;
  }

  // ------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------

  /**
   * Pull the access cookie, verify the JWT, and return the parsed
   * payload. Every failure mode is normalised into
   * {@link AuthTokenInvalidError} so the HTTP filter emits a
   * consistent 401 shape — the FE's retry logic keys off the single
   * `AUTH_TOKEN_INVALID` code.
   */
  private async extractPrincipal(
    req: RequestWithAuth,
  ): Promise<AccessTokenPayload> {
    const raw = req.cookies?.[ACCESS_COOKIE_NAME];
    if (typeof raw !== 'string' || raw.length === 0) {
      throw new AuthTokenInvalidError(
        'Access cookie missing from request.',
      );
    }
    // `verifyAccessToken` already normalises malformed / expired /
    // tampered tokens into `AuthTokenInvalidError`; we forward its
    // verdict untouched.
    return this.tokens.verifyAccessToken(raw);
  }

  /**
   * Compare the token's `permVersion` against the live DB value.
   * Requirement 5.6 — a stale token must force a refresh; we surface
   * that as an `AUTH_TOKEN_INVALID` so the FE's existing 401 handler
   * takes the request through `/auth/refresh` without a bespoke code
   * path.
   */
  private async assertFreshPermVersion(
    principal: AccessTokenPayload,
  ): Promise<void> {
    const row = await this.prisma.user.findUnique({
      where: { id: principal.userId },
      select: { permVersion: true },
    });
    if (row === null) {
      throw new AuthTokenInvalidError(
        'Access token subject no longer exists.',
      );
    }
    if (row.permVersion !== principal.permVersion) {
      throw new AuthTokenInvalidError(
        'Access token permVersion is stale; re-authenticate.',
      );
    }
  }

  /**
   * Build the read-only principal surface attached to `req.user`.
   * Kept as a dedicated helper so the omission of `undefined`
   * optional fields stays centralized (required by the
   * `exactOptionalPropertyTypes` compiler flag).
   */
  private buildUserContext(
    principal: AccessTokenPayload,
    decision: PermissionDecision,
  ): UserContext {
    const scope = principal.scope;
    const dataScope: DataScope | undefined = decision.grantedDataScope;

    const base = {
      userId: principal.userId,
      accountId: principal.accountId,
      permVersion: principal.permVersion,
    };
    return {
      ...base,
      ...(scope !== undefined ? { scope } : {}),
      ...(dataScope !== undefined ? { dataScope } : {}),
    };
  }

  /**
   * Build the principal surface for an `@RequireAuth()` route. The
   * resolver was not consulted, so there is no `dataScope` to
   * attach — handlers on these routes (e.g. `/me/permissions`) do
   * their own enumeration over the catalog via the resolver
   * service, without needing a pre-resolved scope on the request.
   */
  private buildUserContextFromPrincipal(
    principal: AccessTokenPayload,
  ): UserContext {
    const scope = principal.scope;
    const base = {
      userId: principal.userId,
      accountId: principal.accountId,
      permVersion: principal.permVersion,
    };
    return {
      ...base,
      ...(scope !== undefined ? { scope } : {}),
    };
  }
}
