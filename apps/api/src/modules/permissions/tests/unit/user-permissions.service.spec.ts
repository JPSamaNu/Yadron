/**
 * Unit tests for {@link UserPermissionsService} (task 22.4).
 *
 * Requirement refs: 5.3.2, 5.3.3, 5.6, 17.1, 20.2, 20.4.
 *
 * Coverage:
 *   - Upsert creates a new override, bumps `permVersion`, and
 *     audits `user_permission.created`.
 *   - A second upsert on the same code replaces the row and
 *     audits `user_permission.updated` with the before snapshot.
 *   - Delete returns 404 when the row is missing; when present it
 *     bumps `permVersion` and audits.
 *   - Unknown permission codes surface as `PERMISSION_CODE_UNKNOWN`.
 *   - Past expiry rejected with `USER_PERMISSION_EXPIRY_INVALID`.
 *   - Cross-tenant users surface as `USER_NOT_FOUND`.
 */

import { describe, expect, it, vi } from 'vitest';

import type { AuditLoggerService } from '../../../../audit/audit-logger.service';
import { FixedClock } from '../../../../core/clock/clock';
import type { PrismaService } from '../../../../infra/prisma/prisma.service';

import {
  PermissionCodeUnknownError,
  UserPermissionExpiryInvalidError,
  UserPermissionNotFoundError,
} from '../../domain/admin-errors';
import type { UserPermissionOverride } from '../../domain/admin-types';
import type {
  DataScope,
  PermissionCode,
} from '../../domain/permission-catalog';
import type { PermissionEffect } from '../../domain/permission-resolver';
import type { UserPermissionRepository } from '../../repositories/user-permission.repository';
import { UserPermissionsService } from '../../services/user-permissions.service';
import { UserNotFoundError } from '../../../users/domain/errors';

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

class FakeUserPermissionsRepo {
  readonly rows = new Map<string, UserPermissionOverride>();

  keyOf(userId: string, code: string): string {
    return `${userId}:${code}`;
  }

  async listForUser(
    userId: string,
  ): Promise<readonly UserPermissionOverride[]> {
    return [...this.rows.values()].filter((r) => r.userId === userId);
  }

  async findOne(input: {
    userId: string;
    permissionCode: PermissionCode;
  }): Promise<UserPermissionOverride | null> {
    const row = this.rows.get(
      this.keyOf(input.userId, input.permissionCode),
    );
    return row === undefined ? null : { ...row };
  }

  async upsert(input: {
    userId: string;
    permissionCode: PermissionCode;
    effect: PermissionEffect;
    dataScope: DataScope | null;
    expiresAt: Date | null;
    grantedByUserId: string | null;
  }): Promise<UserPermissionOverride> {
    const row: UserPermissionOverride = {
      userId: input.userId,
      permissionCode: input.permissionCode,
      effect: input.effect,
      dataScope: input.dataScope,
      expiresAt: input.expiresAt,
      grantedByUserId: input.grantedByUserId,
      createdAt: new Date('2026-05-15T12:00:00Z'),
    };
    this.rows.set(this.keyOf(input.userId, input.permissionCode), row);
    return { ...row };
  }

  async delete(input: {
    userId: string;
    permissionCode: PermissionCode;
  }): Promise<boolean> {
    return this.rows.delete(
      this.keyOf(input.userId, input.permissionCode),
    );
  }
}

// ---------------------------------------------------------------------------
// Fixture
// ---------------------------------------------------------------------------

const ACCOUNT_A = 'c1111111-1111-1111-1111-111111111111';
const ACCOUNT_B = 'c2222222-2222-2222-2222-222222222222';
const ADMIN = 'c3333333-3333-3333-3333-333333333333';
const USER_A = 'c4444444-4444-4444-4444-444444444444';
const USER_B = 'c5555555-5555-5555-5555-555555555555';

const ACTOR = { userId: ADMIN, accountId: ACCOUNT_A };
const NOW = new Date('2026-05-15T12:00:00.000Z');

interface Fixture {
  service: UserPermissionsService;
  repo: FakeUserPermissionsRepo;
  audit: { log: ReturnType<typeof vi.fn> };
  userUpdate: ReturnType<typeof vi.fn>;
}

function makeFixture(): Fixture {
  const repo = new FakeUserPermissionsRepo();
  const clock = new FixedClock(NOW.toISOString());

  const users = new Map<
    string,
    { id: string; accountId: string; tenantRootId: string }
  >();
  users.set(USER_A, {
    id: USER_A,
    accountId: ACCOUNT_A,
    tenantRootId: ACCOUNT_A,
  });
  users.set(USER_B, {
    id: USER_B,
    accountId: ACCOUNT_B,
    tenantRootId: ACCOUNT_B,
  });

  const userUpdate = vi.fn().mockResolvedValue({ permVersion: 2 });
  const txClient = {
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const row = users.get(where.id);
        return row === undefined ? null : { ...row };
      }),
      update: userUpdate,
    },
  };
  const prisma = {
    user: { findUnique: txClient.user.findUnique },
    $transaction: vi.fn(
      async (fn: (tx: unknown) => Promise<unknown>) =>
        fn(txClient as unknown),
    ),
  } as unknown as PrismaService;

  const audit = { log: vi.fn().mockResolvedValue(undefined) };

  const service = new UserPermissionsService(
    prisma,
    repo as unknown as UserPermissionRepository,
    audit as unknown as AuditLoggerService,
    clock,
  );

  return { service, repo, audit, userUpdate };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('UserPermissionsService.upsert', () => {
  it('creates a new override, bumps permVersion, and audits created', async () => {
    const fx = makeFixture();
    const row = await fx.service.upsert({
      actor: ACTOR,
      userId: USER_A,
      permissionCode: 'shipment.label.purchase',
      effect: 'ALLOW',
      dataScope: 'OWN',
      expiresAt: null,
    });

    expect(row.effect).toBe('ALLOW');
    expect(row.dataScope).toBe('OWN');
    expect(fx.userUpdate).toHaveBeenCalledTimes(1);
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as {
      action: string;
      before?: unknown;
    };
    expect(audited.action).toBe('user_permission.created');
    expect(audited.before).toBeUndefined();
  });

  it('updates an existing override with a before snapshot', async () => {
    const fx = makeFixture();
    await fx.service.upsert({
      actor: ACTOR,
      userId: USER_A,
      permissionCode: 'shipment.label.purchase',
      effect: 'ALLOW',
      dataScope: 'OWN',
      expiresAt: null,
    });
    fx.audit.log.mockClear();
    fx.userUpdate.mockClear();

    await fx.service.upsert({
      actor: ACTOR,
      userId: USER_A,
      permissionCode: 'shipment.label.purchase',
      effect: 'DENY',
      dataScope: null,
      expiresAt: null,
    });

    expect(fx.userUpdate).toHaveBeenCalledTimes(1);
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as {
      action: string;
      before: { effect: PermissionEffect };
      after: { effect: PermissionEffect };
    };
    expect(audited.action).toBe('user_permission.updated');
    expect(audited.before.effect).toBe('ALLOW');
    expect(audited.after.effect).toBe('DENY');
  });

  it('rejects with PERMISSION_CODE_UNKNOWN on an unknown code', async () => {
    const fx = makeFixture();
    await expect(
      fx.service.upsert({
        actor: ACTOR,
        userId: USER_A,
        permissionCode: 'not.a.real.permission',
        effect: 'ALLOW',
        dataScope: null,
        expiresAt: null,
      }),
    ).rejects.toBeInstanceOf(PermissionCodeUnknownError);
  });

  it('rejects with USER_PERMISSION_EXPIRY_INVALID on a past expiry', async () => {
    const fx = makeFixture();
    const past = new Date(NOW.getTime() - 60_000);
    await expect(
      fx.service.upsert({
        actor: ACTOR,
        userId: USER_A,
        permissionCode: 'shipment.label.purchase',
        effect: 'ALLOW',
        dataScope: null,
        expiresAt: past,
      }),
    ).rejects.toBeInstanceOf(UserPermissionExpiryInvalidError);
  });

  it('rejects an expiry exactly equal to now (treated as already expired)', async () => {
    const fx = makeFixture();
    await expect(
      fx.service.upsert({
        actor: ACTOR,
        userId: USER_A,
        permissionCode: 'shipment.label.purchase',
        effect: 'ALLOW',
        dataScope: null,
        expiresAt: NOW,
      }),
    ).rejects.toBeInstanceOf(UserPermissionExpiryInvalidError);
  });

  it('accepts an expiry in the future', async () => {
    const fx = makeFixture();
    const future = new Date(NOW.getTime() + 60 * 60_000);
    const row = await fx.service.upsert({
      actor: ACTOR,
      userId: USER_A,
      permissionCode: 'shipment.label.purchase',
      effect: 'ALLOW',
      dataScope: null,
      expiresAt: future,
    });
    expect(row.expiresAt?.getTime()).toBe(future.getTime());
  });

  it('rejects a cross-tenant user with USER_NOT_FOUND', async () => {
    const fx = makeFixture();
    await expect(
      fx.service.upsert({
        actor: ACTOR,
        userId: USER_B,
        permissionCode: 'shipment.label.purchase',
        effect: 'ALLOW',
        dataScope: null,
        expiresAt: null,
      }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });
});

describe('UserPermissionsService.delete', () => {
  it('removes an existing override, bumps permVersion, and audits', async () => {
    const fx = makeFixture();
    await fx.service.upsert({
      actor: ACTOR,
      userId: USER_A,
      permissionCode: 'shipment.label.purchase',
      effect: 'ALLOW',
      dataScope: null,
      expiresAt: null,
    });
    fx.audit.log.mockClear();
    fx.userUpdate.mockClear();

    const result = await fx.service.delete({
      actor: ACTOR,
      userId: USER_A,
      permissionCode: 'shipment.label.purchase',
    });
    expect(result.removed).toBe(true);
    expect(fx.userUpdate).toHaveBeenCalledTimes(1);
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
  });

  it('rejects a missing override with USER_PERMISSION_NOT_FOUND', async () => {
    const fx = makeFixture();
    await expect(
      fx.service.delete({
        actor: ACTOR,
        userId: USER_A,
        permissionCode: 'shipment.label.purchase',
      }),
    ).rejects.toBeInstanceOf(UserPermissionNotFoundError);
  });

  it('rejects unknown permission code before touching the DB', async () => {
    const fx = makeFixture();
    await expect(
      fx.service.delete({
        actor: ACTOR,
        userId: USER_A,
        permissionCode: 'not.a.permission',
      }),
    ).rejects.toBeInstanceOf(PermissionCodeUnknownError);
  });
});

describe('UserPermissionsService.listForUser', () => {
  it('returns all overrides attached to a user', async () => {
    const fx = makeFixture();
    await fx.service.upsert({
      actor: ACTOR,
      userId: USER_A,
      permissionCode: 'shipment.label.purchase',
      effect: 'ALLOW',
      dataScope: null,
      expiresAt: null,
    });
    await fx.service.upsert({
      actor: ACTOR,
      userId: USER_A,
      permissionCode: 'shipment.label.cancel',
      effect: 'DENY',
      dataScope: null,
      expiresAt: null,
    });

    const rows = await fx.service.listForUser({
      actor: ACTOR,
      userId: USER_A,
    });
    expect(rows.map((r) => r.permissionCode).sort()).toEqual([
      'shipment.label.cancel',
      'shipment.label.purchase',
    ]);
  });
});
