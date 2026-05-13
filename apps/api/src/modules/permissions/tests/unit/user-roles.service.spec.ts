/**
 * Unit tests for {@link UserRolesService} (task 22.3).
 *
 * Requirement refs: 5.6, 17.1, 20.1.
 *
 * Drives in-memory fakes to assert:
 *   - Assign + revoke emit `permVersion` bumps only when the
 *     domain row actually changed.
 *   - Idempotent re-assignment and idempotent revocation (both
 *     return cleanly without a duplicate audit row).
 *   - Cross-tenant users and cross-tenant roles surface as
 *     `USER_NOT_FOUND` / `ROLE_NOT_FOUND` to avoid leaking
 *     existence across tenants.
 */

import { describe, expect, it, vi } from 'vitest';

import type { AuditLoggerService } from '../../../../audit/audit-logger.service';
import type { PrismaService } from '../../../../infra/prisma/prisma.service';

import { RoleNotFoundError } from '../../domain/admin-errors';
import type { RoleSummary, UserRoleAssignment } from '../../domain/admin-types';
import type { RoleRepository } from '../../repositories/role.repository';
import type { UserRoleRepository } from '../../repositories/user-role.repository';
import { UserRolesService } from '../../services/user-roles.service';
import { UserNotFoundError } from '../../../users/domain/errors';

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

class FakeRoleRepo {
  readonly roles = new Map<string, RoleSummary>();

  seed(role: RoleSummary): void {
    this.roles.set(role.id, role);
  }

  async findById(id: string): Promise<RoleSummary | null> {
    const row = this.roles.get(id);
    return row === undefined ? null : { ...row };
  }
}

class FakeUserRoleRepo {
  readonly edges = new Map<string, { userId: string; roleId: string; assignedAt: Date }>();
  readonly rolesById = new Map<string, { id: string; code: string; label: string }>();

  register(role: { id: string; code: string; label: string }): void {
    this.rolesById.set(role.id, role);
  }

  keyOf(userId: string, roleId: string): string {
    return `${userId}:${roleId}`;
  }

  async findEdge(input: {
    userId: string;
    roleId: string;
  }): Promise<{ userId: string; roleId: string; assignedAt: Date } | null> {
    const row = this.edges.get(this.keyOf(input.userId, input.roleId));
    return row === undefined ? null : { ...row };
  }

  async assign(input: {
    userId: string;
    roleId: string;
  }): Promise<UserRoleAssignment> {
    const key = this.keyOf(input.userId, input.roleId);
    if (!this.edges.has(key)) {
      this.edges.set(key, {
        userId: input.userId,
        roleId: input.roleId,
        assignedAt: new Date('2026-05-15T12:00:00Z'),
      });
    }
    const edge = this.edges.get(key);
    if (edge === undefined) throw new Error('impossible');
    const role = this.rolesById.get(input.roleId);
    return {
      userId: edge.userId,
      roleId: edge.roleId,
      roleCode: role?.code ?? 'unknown',
      roleLabel: role?.label ?? 'unknown',
      assignedAt: edge.assignedAt,
    };
  }

  async revoke(input: {
    userId: string;
    roleId: string;
  }): Promise<boolean> {
    return this.edges.delete(this.keyOf(input.userId, input.roleId));
  }

  async listForUser(
    userId: string,
  ): Promise<readonly UserRoleAssignment[]> {
    const result: UserRoleAssignment[] = [];
    for (const edge of this.edges.values()) {
      if (edge.userId !== userId) continue;
      const role = this.rolesById.get(edge.roleId);
      result.push({
        userId: edge.userId,
        roleId: edge.roleId,
        roleCode: role?.code ?? 'unknown',
        roleLabel: role?.label ?? 'unknown',
        assignedAt: edge.assignedAt,
      });
    }
    return result;
  }
}

// ---------------------------------------------------------------------------
// Fixture
// ---------------------------------------------------------------------------

const ACCOUNT_A = 'b1111111-1111-1111-1111-111111111111';
const ACCOUNT_B = 'b2222222-2222-2222-2222-222222222222';
const ADMIN = 'b3333333-3333-3333-3333-333333333333';
const USER_A = 'b4444444-4444-4444-4444-444444444444';
const USER_B = 'b5555555-5555-5555-5555-555555555555';

const ACTOR = { userId: ADMIN, accountId: ACCOUNT_A };

interface Fixture {
  service: UserRolesService;
  roleRepo: FakeRoleRepo;
  userRoleRepo: FakeUserRoleRepo;
  audit: { log: ReturnType<typeof vi.fn> };
  users: Map<string, { id: string; accountId: string; tenantRootId: string }>;
  userUpdate: ReturnType<typeof vi.fn>;
}

function makeFixture(): Fixture {
  const roleRepo = new FakeRoleRepo();
  const userRoleRepo = new FakeUserRoleRepo();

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
    user: {
      findUnique: txClient.user.findUnique,
    },
    $transaction: vi.fn(
      async (fn: (tx: unknown) => Promise<unknown>) =>
        fn(txClient as unknown),
    ),
  } as unknown as PrismaService;

  const audit = { log: vi.fn().mockResolvedValue(undefined) };

  const service = new UserRolesService(
    prisma,
    roleRepo as unknown as RoleRepository,
    userRoleRepo as unknown as UserRoleRepository,
    audit as unknown as AuditLoggerService,
  );

  return { service, roleRepo, userRoleRepo, audit, users, userUpdate };
}

function seedRole(
  fx: Fixture,
  opts: { id?: string; accountId?: string | null } = {},
): RoleSummary {
  const role: RoleSummary = {
    id: opts.id ?? 'role-1',
    accountId: opts.accountId ?? ACCOUNT_A,
    code: 'ops',
    label: 'Ops',
    isSystem: opts.accountId === null,
    createdAt: new Date('2026-05-15'),
    updatedAt: new Date('2026-05-15'),
  };
  fx.roleRepo.seed(role);
  fx.userRoleRepo.register({ id: role.id, code: role.code, label: role.label });
  return role;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('UserRolesService.assign', () => {
  it('grants a role, bumps permVersion, and audits', async () => {
    const fx = makeFixture();
    const role = seedRole(fx);

    await fx.service.assign({
      actor: ACTOR,
      userId: USER_A,
      roleId: role.id,
    });

    expect(fx.userUpdate).toHaveBeenCalledTimes(1);
    const update = fx.userUpdate.mock.calls[0]?.[0] as {
      where: { id: string };
      data: { permVersion: { increment: number } };
    };
    expect(update.where.id).toBe(USER_A);
    expect(update.data.permVersion.increment).toBe(1);

    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as { action: string };
    expect(audited.action).toBe('user_role.assigned');
  });

  it('is idempotent and skips the permVersion bump on a repeat assignment', async () => {
    const fx = makeFixture();
    const role = seedRole(fx);

    await fx.service.assign({
      actor: ACTOR,
      userId: USER_A,
      roleId: role.id,
    });
    fx.userUpdate.mockClear();
    fx.audit.log.mockClear();

    await fx.service.assign({
      actor: ACTOR,
      userId: USER_A,
      roleId: role.id,
    });

    expect(fx.userUpdate).not.toHaveBeenCalled();
    expect(fx.audit.log).not.toHaveBeenCalled();
  });

  it('accepts a system role (accountId = null)', async () => {
    const fx = makeFixture();
    const role = seedRole(fx, { id: 'sys-role', accountId: null });

    const result = await fx.service.assign({
      actor: ACTOR,
      userId: USER_A,
      roleId: role.id,
    });

    expect(result.roleId).toBe('sys-role');
  });

  it('rejects cross-tenant users with USER_NOT_FOUND', async () => {
    const fx = makeFixture();
    const role = seedRole(fx);

    await expect(
      fx.service.assign({
        actor: ACTOR,
        userId: USER_B,
        roleId: role.id,
      }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });

  it('rejects cross-tenant roles with ROLE_NOT_FOUND', async () => {
    const fx = makeFixture();
    const role = seedRole(fx, { accountId: ACCOUNT_B });

    await expect(
      fx.service.assign({
        actor: ACTOR,
        userId: USER_A,
        roleId: role.id,
      }),
    ).rejects.toBeInstanceOf(RoleNotFoundError);
  });
});

describe('UserRolesService.revoke', () => {
  it('revokes a role, bumps permVersion, and audits', async () => {
    const fx = makeFixture();
    const role = seedRole(fx);

    await fx.service.assign({
      actor: ACTOR,
      userId: USER_A,
      roleId: role.id,
    });
    fx.userUpdate.mockClear();
    fx.audit.log.mockClear();

    const result = await fx.service.revoke({
      actor: ACTOR,
      userId: USER_A,
      roleId: role.id,
    });

    expect(result.revoked).toBe(true);
    expect(fx.userUpdate).toHaveBeenCalledTimes(1);
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as { action: string };
    expect(audited.action).toBe('user_role.revoked');
  });

  it('is idempotent and skips audit on a no-op revoke', async () => {
    const fx = makeFixture();
    const role = seedRole(fx);

    const result = await fx.service.revoke({
      actor: ACTOR,
      userId: USER_A,
      roleId: role.id,
    });

    expect(result.revoked).toBe(false);
    expect(fx.userUpdate).not.toHaveBeenCalled();
    expect(fx.audit.log).not.toHaveBeenCalled();
  });

  it('rejects cross-tenant users with USER_NOT_FOUND', async () => {
    const fx = makeFixture();
    const role = seedRole(fx);
    await expect(
      fx.service.revoke({
        actor: ACTOR,
        userId: USER_B,
        roleId: role.id,
      }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });
});

describe('UserRolesService.listForUser', () => {
  it('lists roles currently assigned to a user', async () => {
    const fx = makeFixture();
    const role = seedRole(fx);

    await fx.service.assign({
      actor: ACTOR,
      userId: USER_A,
      roleId: role.id,
    });

    const rows = await fx.service.listForUser({
      actor: ACTOR,
      userId: USER_A,
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.roleId).toBe(role.id);
  });

  it('rejects cross-tenant reads', async () => {
    const fx = makeFixture();
    await expect(
      fx.service.listForUser({ actor: ACTOR, userId: USER_B }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });
});
