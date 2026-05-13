/**
 * Unit tests for {@link EffectivePermissionsService} (task 22.5).
 *
 * Requirement refs: 5.3, 5.4, 20.3.
 *
 * Coverage:
 *   - Returns one entry per catalog code.
 *   - Cross-tenant preview rejected with `USER_NOT_FOUND`.
 *   - ALLOW decisions carry `dataScope`; DENY decisions omit it.
 *   - Resolver `null` (vanished user) surfaces as a total NO_GRANT
 *     map — matching the `/me/permissions` controller's contract.
 */

import { describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../../../infra/prisma/prisma.service';

import {
  PERMISSION_CATALOG,
  type PermissionCode,
} from '../../domain/permission-catalog';
import type { PermissionDecision } from '../../domain/permission-resolver';
import type { PermissionResolverService } from '../../services/permission-resolver.service';
import { EffectivePermissionsService } from '../../services/effective-permissions.service';
import { UserNotFoundError } from '../../../users/domain/errors';

// ---------------------------------------------------------------------------
// Fixture
// ---------------------------------------------------------------------------

const ACCOUNT_A = 'd1111111-1111-1111-1111-111111111111';
const ACCOUNT_B = 'd2222222-2222-2222-2222-222222222222';
const ADMIN = 'd3333333-3333-3333-3333-333333333333';
const USER_A = 'd4444444-4444-4444-4444-444444444444';
const USER_B = 'd5555555-5555-5555-5555-555555555555';

const ACTOR = { userId: ADMIN, accountId: ACCOUNT_A };

function makeFixture(opts: {
  users?: Map<
    string,
    { id: string; accountId: string; tenantRootId: string; permVersion: number }
  >;
  resolve?: (userId: string, code: PermissionCode) => PermissionDecision | null;
} = {}): {
  service: EffectivePermissionsService;
  resolveMock: ReturnType<typeof vi.fn>;
} {
  const users =
    opts.users ??
    new Map([
      [
        USER_A,
        {
          id: USER_A,
          accountId: ACCOUNT_A,
          tenantRootId: ACCOUNT_A,
          permVersion: 3,
        },
      ],
      [
        USER_B,
        {
          id: USER_B,
          accountId: ACCOUNT_B,
          tenantRootId: ACCOUNT_B,
          permVersion: 1,
        },
      ],
    ]);

  const prisma = {
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const row = users.get(where.id);
        return row === undefined ? null : { ...row };
      }),
    },
  } as unknown as PrismaService;

  const resolveMock = vi.fn(
    opts.resolve
      ? async (userId: string, code: PermissionCode) =>
          opts.resolve?.(userId, code) ?? null
      : async () =>
          ({
            effect: 'ALLOW',
            reason: 'ROLE',
            grantedDataScope: 'OWN',
            isDangerous: false,
          }) satisfies PermissionDecision,
  );
  const resolver = {
    resolve: resolveMock,
  } as unknown as PermissionResolverService;

  const service = new EffectivePermissionsService(prisma, resolver);
  return { service, resolveMock };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('EffectivePermissionsService.previewForUser', () => {
  it('returns one entry per catalog code', async () => {
    const fx = makeFixture();

    const res = await fx.service.previewForUser({
      actor: ACTOR,
      userId: USER_A,
    });

    expect(res.userId).toBe(USER_A);
    expect(res.accountId).toBe(ACCOUNT_A);
    expect(res.permVersion).toBe(3);
    expect(res.permissions).toHaveLength(PERMISSION_CATALOG.length);
    expect(fx.resolveMock).toHaveBeenCalledTimes(
      PERMISSION_CATALOG.length,
    );
  });

  it('emits dataScope on ALLOW and omits it on DENY', async () => {
    const fx = makeFixture({
      resolve: (_userId, code) => {
        if (code === 'shipment.label.purchase') {
          return {
            effect: 'ALLOW',
            reason: 'ROLE',
            grantedDataScope: 'OWN',
            isDangerous: false,
          };
        }
        return { effect: 'DENY', reason: 'NO_GRANT' };
      },
    });

    const res = await fx.service.previewForUser({
      actor: ACTOR,
      userId: USER_A,
    });

    const allow = res.permissions.find(
      (p) => p.code === 'shipment.label.purchase',
    );
    const deny = res.permissions.find(
      (p) => p.code === 'backoffice.rates.edit',
    );
    expect(allow?.effect).toBe('ALLOW');
    expect(allow?.dataScope).toBe('OWN');
    expect(deny?.effect).toBe('DENY');
    expect(
      Object.prototype.hasOwnProperty.call(deny, 'dataScope'),
    ).toBe(false);
  });

  it('surfaces vanished user as a total NO_GRANT map', async () => {
    const fx = makeFixture({ resolve: () => null });
    const res = await fx.service.previewForUser({
      actor: ACTOR,
      userId: USER_A,
    });
    for (const entry of res.permissions) {
      expect(entry.effect).toBe('DENY');
      expect(entry.reason).toBe('NO_GRANT');
    }
  });

  it('rejects a missing user with USER_NOT_FOUND', async () => {
    const fx = makeFixture();
    await expect(
      fx.service.previewForUser({
        actor: ACTOR,
        userId: 'd9999999-9999-9999-9999-999999999999',
      }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });

  it('rejects cross-tenant preview with USER_NOT_FOUND', async () => {
    const fx = makeFixture();
    await expect(
      fx.service.previewForUser({ actor: ACTOR, userId: USER_B }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });
});
