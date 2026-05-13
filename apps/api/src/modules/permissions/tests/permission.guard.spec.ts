/**
 * Unit tests for {@link PermissionGuard} (task 9.6).
 *
 * Covers:
 *   - No decorator → handler runs unconditionally (public routes).
 *   - Missing / empty access cookie → `AuthTokenInvalidError` (401).
 *   - TokenSigner-rejected JWT → `AuthTokenInvalidError`.
 *   - Deleted user (Prisma miss) → `AuthTokenInvalidError`.
 *   - Stale `permVersion` vs DB → `AuthTokenInvalidError`.
 *   - DENY decision → {@link PermissionDeniedError} with the resolver's
 *     reason + the original permission code in `context`.
 *   - Resolver returns `null` (user vanished between probe + resolve)
 *     → `AuthTokenInvalidError`.
 *   - ALLOW decision → returns `true` and attaches the principal +
 *     resolved dataScope to `req.user`.
 *   - Non-HTTP contexts bypass the guard (BullMQ workers / WS).
 *
 * The guard is wired to four collaborators (Reflector, TokenSigner,
 * Prisma, Resolver); every one of them is a stub so the suite runs
 * in-process with no network or container dependencies.
 */

import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { ErrorCodes } from '../../../errors/error-codes';
import type { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  ACCESS_COOKIE_NAME,
  AuthTokenInvalidError,
  type AccessTokenPayload,
  type TokenSignerService,
} from '../../auth';
import type { PermissionDecision } from '../domain/permission-resolver';
import { PERMISSION_METADATA_KEY } from '../decorators/require-permission.decorator';
import { REQUIRE_AUTH_METADATA_KEY } from '../decorators/require-auth.decorator';
import {
  PermissionDeniedError,
  PermissionGuard,
} from '../guards/permission.guard';
import type { PermissionResolverService } from '../services/permission-resolver.service';

// ---------------------------------------------------------------------------
// Stubs
// ---------------------------------------------------------------------------

interface FakeTokenSigner {
  verifyAccessToken: Mock;
}
interface FakePrisma {
  user: { findUnique: Mock };
}
interface FakeResolver {
  resolve: Mock;
}

function makeStubs(): {
  reflector: Reflector;
  tokens: FakeTokenSigner;
  prisma: FakePrisma;
  resolver: FakeResolver;
} {
  return {
    reflector: new Reflector(),
    tokens: { verifyAccessToken: vi.fn() },
    prisma: { user: { findUnique: vi.fn() } },
    resolver: { resolve: vi.fn() },
  };
}

function makeGuard(stubs: ReturnType<typeof makeStubs>): PermissionGuard {
  return new PermissionGuard(
    stubs.reflector,
    stubs.tokens as unknown as TokenSignerService,
    stubs.prisma as unknown as PrismaService,
    stubs.resolver as unknown as PermissionResolverService,
  );
}

interface BuildCtxInput {
  cookies?: Record<string, string | undefined>;
  handler?: () => void;
  controllerClass?: new (...args: unknown[]) => unknown;
  type?: 'http' | 'rpc' | 'ws';
  /** Attach `@RequirePermission` metadata to the handler. */
  requiredCode?: string;
  /** Attach `@RequireAuth` metadata to the handler. */
  requireAuth?: boolean;
}

function buildContext(input: BuildCtxInput = {}): {
  ctx: ExecutionContext;
  request: {
    cookies: Record<string, string | undefined>;
    user?: unknown;
  };
} {
  const handler = input.handler ?? (() => undefined);
  const controllerClass =
    input.controllerClass ?? class AnonymousController {};

  if (input.requiredCode !== undefined) {
    Reflect.defineMetadata(
      PERMISSION_METADATA_KEY,
      input.requiredCode,
      handler,
    );
  }

  if (input.requireAuth === true) {
    Reflect.defineMetadata(REQUIRE_AUTH_METADATA_KEY, true, handler);
  }

  const request: {
    cookies: Record<string, string | undefined>;
    user?: unknown;
  } = {
    cookies: input.cookies ?? {},
  };

  const ctx: ExecutionContext = {
    getType: () => input.type ?? 'http',
    getHandler: () => handler,
    getClass: () => controllerClass,
    switchToHttp: () => ({
      getRequest: <T>() => request as unknown as T,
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

  return { ctx, request };
}

const VALID_JWT = 'header.payload.signature';

function validPayload(
  overrides: Partial<AccessTokenPayload> = {},
): AccessTokenPayload {
  return {
    userId: '00000000-0000-0000-0000-000000000001',
    accountId: '00000000-0000-0000-0000-0000000000a1',
    permVersion: 7,
    ...overrides,
  };
}

function allowDecision(
  overrides: Partial<PermissionDecision> = {},
): PermissionDecision {
  return {
    effect: 'ALLOW',
    reason: 'ROLE',
    grantedDataScope: 'OWN',
    isDangerous: false,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('PermissionGuard — bypass paths', () => {
  it('allows the request when no @RequirePermission metadata is set', async () => {
    const stubs = makeStubs();
    const guard = makeGuard(stubs);
    const { ctx } = buildContext({});

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    // No downstream collaborator was consulted — short-circuit proved.
    expect(stubs.tokens.verifyAccessToken).not.toHaveBeenCalled();
    expect(stubs.prisma.user.findUnique).not.toHaveBeenCalled();
    expect(stubs.resolver.resolve).not.toHaveBeenCalled();
  });

  it('allows non-HTTP contexts unconditionally (queue / ws dispatch)', async () => {
    const stubs = makeStubs();
    const guard = makeGuard(stubs);
    const { ctx } = buildContext({
      type: 'rpc',
      requiredCode: 'shipment.label.purchase',
    });

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(stubs.tokens.verifyAccessToken).not.toHaveBeenCalled();
  });
});

describe('PermissionGuard — authentication failures', () => {
  let stubs: ReturnType<typeof makeStubs>;
  let guard: PermissionGuard;

  beforeEach(() => {
    stubs = makeStubs();
    guard = makeGuard(stubs);
  });

  it('rejects when the access cookie is missing', async () => {
    const { ctx } = buildContext({
      requiredCode: 'shipment.label.purchase',
      cookies: {},
    });

    const err = await guard
      .canActivate(ctx)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AuthTokenInvalidError);
    expect((err as AuthTokenInvalidError).code).toBe(
      ErrorCodes.AUTH_TOKEN_INVALID,
    );
    expect((err as AuthTokenInvalidError).httpStatus).toBe(401);
  });

  it('rejects when the access cookie is an empty string', async () => {
    const { ctx } = buildContext({
      requiredCode: 'shipment.label.purchase',
      cookies: { [ACCESS_COOKIE_NAME]: '' },
    });

    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      AuthTokenInvalidError,
    );
  });

  it('rejects when TokenSigner rejects the JWT', async () => {
    stubs.tokens.verifyAccessToken.mockRejectedValueOnce(
      new AuthTokenInvalidError('bad sig'),
    );
    const { ctx } = buildContext({
      requiredCode: 'shipment.label.purchase',
      cookies: { [ACCESS_COOKIE_NAME]: VALID_JWT },
    });

    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      AuthTokenInvalidError,
    );
    expect(stubs.prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('rejects when the token sub no longer exists in the DB', async () => {
    stubs.tokens.verifyAccessToken.mockResolvedValueOnce(validPayload());
    stubs.prisma.user.findUnique.mockResolvedValueOnce(null);
    const { ctx } = buildContext({
      requiredCode: 'shipment.label.purchase',
      cookies: { [ACCESS_COOKIE_NAME]: VALID_JWT },
    });

    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      AuthTokenInvalidError,
    );
  });

  it('rejects when the token permVersion is stale vs the DB (requirement 5.6)', async () => {
    stubs.tokens.verifyAccessToken.mockResolvedValueOnce(
      validPayload({ permVersion: 6 }),
    );
    stubs.prisma.user.findUnique.mockResolvedValueOnce({ permVersion: 7 });
    const { ctx } = buildContext({
      requiredCode: 'shipment.label.purchase',
      cookies: { [ACCESS_COOKIE_NAME]: VALID_JWT },
    });

    const err = await guard
      .canActivate(ctx)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AuthTokenInvalidError);
    expect(stubs.resolver.resolve).not.toHaveBeenCalled();
  });

  it('rejects when the resolver signals the user no longer exists', async () => {
    stubs.tokens.verifyAccessToken.mockResolvedValueOnce(validPayload());
    stubs.prisma.user.findUnique.mockResolvedValueOnce({ permVersion: 7 });
    stubs.resolver.resolve.mockResolvedValueOnce(null);
    const { ctx } = buildContext({
      requiredCode: 'shipment.label.purchase',
      cookies: { [ACCESS_COOKIE_NAME]: VALID_JWT },
    });

    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      AuthTokenInvalidError,
    );
  });
});

describe('PermissionGuard — decision handling', () => {
  let stubs: ReturnType<typeof makeStubs>;
  let guard: PermissionGuard;

  beforeEach(() => {
    stubs = makeStubs();
    guard = makeGuard(stubs);
    stubs.tokens.verifyAccessToken.mockResolvedValue(validPayload());
    stubs.prisma.user.findUnique.mockResolvedValue({ permVersion: 7 });
  });

  it('throws PermissionDeniedError with the resolver reason on DENY', async () => {
    stubs.resolver.resolve.mockResolvedValueOnce({
      effect: 'DENY',
      reason: 'NO_GRANT',
    });
    const { ctx } = buildContext({
      requiredCode: 'backoffice.rates.edit',
      cookies: { [ACCESS_COOKIE_NAME]: VALID_JWT },
    });

    const err = await guard
      .canActivate(ctx)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PermissionDeniedError);
    expect((err as PermissionDeniedError).code).toBe(ErrorCodes.FORBIDDEN);
    expect((err as PermissionDeniedError).httpStatus).toBe(403);
    // Context echoes the resolver reason + permission code so the FE can
    // render an accurate message without a second round trip.
    expect((err as PermissionDeniedError).details).toEqual({
      reason: 'NO_GRANT',
      permissionCode: 'backoffice.rates.edit',
    });
  });

  it('surfaces USER_DISABLED as the denial reason when the user is deactivated', async () => {
    stubs.resolver.resolve.mockResolvedValueOnce({
      effect: 'DENY',
      reason: 'USER_DISABLED',
    });
    const { ctx } = buildContext({
      requiredCode: 'shipment.label.purchase',
      cookies: { [ACCESS_COOKIE_NAME]: VALID_JWT },
    });

    const err = await guard
      .canActivate(ctx)
      .catch((e: unknown) => e);
    expect((err as PermissionDeniedError).details).toMatchObject({
      reason: 'USER_DISABLED',
      permissionCode: 'shipment.label.purchase',
    });
  });

  it('returns true and attaches the principal + dataScope to req.user on ALLOW', async () => {
    stubs.resolver.resolve.mockResolvedValueOnce(
      allowDecision({ grantedDataScope: 'SUBTREE' }),
    );
    const { ctx, request } = buildContext({
      requiredCode: 'shipment.label.purchase',
      cookies: { [ACCESS_COOKIE_NAME]: VALID_JWT },
    });

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(request.user).toEqual({
      userId: '00000000-0000-0000-0000-000000000001',
      accountId: '00000000-0000-0000-0000-0000000000a1',
      permVersion: 7,
      dataScope: 'SUBTREE',
    });
  });

  it('omits optional scope / dataScope when the decision did not grant them', async () => {
    // Resolver returns ALLOW without a dataScope (catalog default was
    // undefined for the permission). The principal still attaches, and
    // `dataScope` is simply absent — no `undefined` assignment, matching
    // `exactOptionalPropertyTypes: true`.
    stubs.resolver.resolve.mockResolvedValueOnce({
      effect: 'ALLOW',
      reason: 'ROLE',
    });
    const { ctx, request } = buildContext({
      requiredCode: 'shipment.label.purchase',
      cookies: { [ACCESS_COOKIE_NAME]: VALID_JWT },
    });

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(request.user).toEqual({
      userId: '00000000-0000-0000-0000-000000000001',
      accountId: '00000000-0000-0000-0000-0000000000a1',
      permVersion: 7,
    });
    expect(
      Object.prototype.hasOwnProperty.call(request.user, 'dataScope'),
    ).toBe(false);
  });

  it('carries OAuth scope onto req.user when the JWT included a scope claim', async () => {
    stubs.tokens.verifyAccessToken.mockReset();
    stubs.tokens.verifyAccessToken.mockResolvedValueOnce(
      validPayload({ scope: ['read:tracking'] }),
    );
    stubs.resolver.resolve.mockResolvedValueOnce(
      allowDecision({ grantedDataScope: 'OWN' }),
    );
    const { ctx, request } = buildContext({
      requiredCode: 'shipment.tracking.read',
      cookies: { [ACCESS_COOKIE_NAME]: VALID_JWT },
    });

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(request.user).toMatchObject({
      scope: ['read:tracking'],
      dataScope: 'OWN',
    });
  });

  it('invokes the resolver with the exact user id and permission code', async () => {
    stubs.resolver.resolve.mockResolvedValueOnce(allowDecision());
    const { ctx } = buildContext({
      requiredCode: 'backoffice.rates.edit',
      cookies: { [ACCESS_COOKIE_NAME]: VALID_JWT },
    });

    await guard.canActivate(ctx);

    expect(stubs.resolver.resolve).toHaveBeenCalledWith(
      '00000000-0000-0000-0000-000000000001',
      'backoffice.rates.edit',
    );
  });
});

describe('PermissionGuard — @RequireAuth bypass (authentication-only routes)', () => {
  let stubs: ReturnType<typeof makeStubs>;
  let guard: PermissionGuard;

  beforeEach(() => {
    stubs = makeStubs();
    guard = makeGuard(stubs);
    stubs.tokens.verifyAccessToken.mockResolvedValue(validPayload());
    stubs.prisma.user.findUnique.mockResolvedValue({ permVersion: 7 });
  });

  it('runs the token + permVersion check but skips the resolver on @RequireAuth()', async () => {
    const { ctx, request } = buildContext({
      requireAuth: true,
      cookies: { [ACCESS_COOKIE_NAME]: VALID_JWT },
    });

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(stubs.tokens.verifyAccessToken).toHaveBeenCalledTimes(1);
    expect(stubs.prisma.user.findUnique).toHaveBeenCalledTimes(1);
    // Resolver is never consulted — there is no permission code to
    // authorize on @RequireAuth() endpoints.
    expect(stubs.resolver.resolve).not.toHaveBeenCalled();
    expect(request.user).toEqual({
      userId: '00000000-0000-0000-0000-000000000001',
      accountId: '00000000-0000-0000-0000-0000000000a1',
      permVersion: 7,
    });
    // `dataScope` is absent because no permission was resolved.
    expect(
      Object.prototype.hasOwnProperty.call(request.user, 'dataScope'),
    ).toBe(false);
  });

  it('rejects a stale permVersion on @RequireAuth() routes (requirement 5.6)', async () => {
    stubs.tokens.verifyAccessToken.mockReset();
    stubs.tokens.verifyAccessToken.mockResolvedValueOnce(
      validPayload({ permVersion: 6 }),
    );
    stubs.prisma.user.findUnique.mockReset();
    stubs.prisma.user.findUnique.mockResolvedValueOnce({ permVersion: 7 });

    const { ctx } = buildContext({
      requireAuth: true,
      cookies: { [ACCESS_COOKIE_NAME]: VALID_JWT },
    });

    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      AuthTokenInvalidError,
    );
    expect(stubs.resolver.resolve).not.toHaveBeenCalled();
  });

  it('still requires a valid access cookie on @RequireAuth() routes', async () => {
    const { ctx } = buildContext({
      requireAuth: true,
      cookies: {},
    });

    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      AuthTokenInvalidError,
    );
  });

  it('lets @RequirePermission take precedence when both markers are present', async () => {
    stubs.resolver.resolve.mockResolvedValueOnce(
      allowDecision({ grantedDataScope: 'ACCOUNT' }),
    );
    const { ctx, request } = buildContext({
      requireAuth: true,
      requiredCode: 'shipment.label.purchase',
      cookies: { [ACCESS_COOKIE_NAME]: VALID_JWT },
    });

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    // Resolver was consulted — the permission path wins and attaches
    // the granted `dataScope`.
    expect(stubs.resolver.resolve).toHaveBeenCalledTimes(1);
    expect(request.user).toMatchObject({ dataScope: 'ACCOUNT' });
  });
});
