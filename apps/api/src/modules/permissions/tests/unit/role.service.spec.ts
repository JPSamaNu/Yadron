/**
 * Unit tests for {@link RoleService} (task 22.1).
 *
 * Requirement refs: 5.1, 5.2, 5.6, 17.1, 20.1.
 *
 * Drives in-memory fakes for the role repositories + audit logger
 * so the service's policy decisions (conflict detection, system-role
 * protection, assignment-count guard, audit fan-out) are observable
 * without a live Postgres.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuditLoggerService } from '../../../../audit/audit-logger.service';
import type { PrismaService } from '../../../../infra/prisma/prisma.service';

import {
  RoleCodeConflictError,
  RoleInUseError,
  RoleIsSystemError,
  RoleNotFoundError,
} from '../../domain/admin-errors';
import type {
  RolePermissionGrant,
  RoleSummary,
  RoleWithPermissions,
} from '../../domain/admin-types';
import type { RolePermissionRepository } from '../../repositories/role-permission.repository';
import type { RoleRepository } from '../../repositories/role.repository';
import { RoleService } from '../../services/role.service';

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

class FakeRoleRepo {
  readonly roles = new Map<string, RoleSummary>();
  readonly grants = new Map<string, RolePermissionGrant[]>();
  readonly assignments = new Map<string, Set<string>>(); // roleId -> userIds
  private nextId = 0;

  seed(role: RoleSummary, grants: RolePermissionGrant[] = []): void {
    this.roles.set(role.id, role);
    this.grants.set(role.id, [...grants]);
  }

  assignUser(roleId: string, userId: string): void {
    const set = this.assignments.get(roleId) ?? new Set<string>();
    set.add(userId);
    this.assignments.set(roleId, set);
  }

  async list(
    input: { accountId?: string | null } = {},
  ): Promise<readonly RoleSummary[]> {
    const rows = [...this.roles.values()];
    if (input.accountId === undefined) return rows;
    return rows.filter(
      (r) => r.accountId === null || r.accountId === input.accountId,
    );
  }

  async findById(id: string): Promise<RoleSummary | null> {
    const row = this.roles.get(id);
    return row === undefined ? null : { ...row };
  }

  async findByIdWithPermissions(
    id: string,
  ): Promise<RoleWithPermissions | null> {
    const row = this.roles.get(id);
    if (row === undefined) return null;
    const permissions = this.grants.get(id) ?? [];
    return { ...row, permissions: [...permissions] };
  }

  async findByCode(input: {
    accountId: string | null;
    code: string;
  }): Promise<RoleSummary | null> {
    for (const r of this.roles.values()) {
      if (r.accountId === input.accountId && r.code === input.code) {
        return { ...r };
      }
    }
    return null;
  }

  async create(input: {
    accountId: string | null;
    code: string;
    label: string;
    isSystem: boolean;
  }): Promise<RoleSummary> {
    this.nextId += 1;
    const now = new Date('2026-05-15');
    const role: RoleSummary = {
      id: `role-${this.nextId}`,
      accountId: input.accountId,
      code: input.code,
      label: input.label,
      isSystem: input.isSystem,
      createdAt: now,
      updatedAt: now,
    };
    this.roles.set(role.id, role);
    this.grants.set(role.id, []);
    return { ...role };
  }

  async update(
    id: string,
    patch: { code?: string; label?: string },
  ): Promise<RoleSummary> {
    const row = this.roles.get(id);
    if (row === undefined) throw new Error(`missing ${id}`);
    const updated: RoleSummary = {
      ...row,
      code: patch.code ?? row.code,
      label: patch.label ?? row.label,
      updatedAt: new Date('2026-05-15T01:00:00Z'),
    };
    this.roles.set(id, updated);
    return { ...updated };
  }

  async delete(id: string): Promise<void> {
    this.roles.delete(id);
    this.grants.delete(id);
    this.assignments.delete(id);
  }

  async countAssignments(roleId: string): Promise<number> {
    return this.assignments.get(roleId)?.size ?? 0;
  }

  async listAssignedUserIds(roleId: string): Promise<readonly string[]> {
    return [...(this.assignments.get(roleId) ?? new Set<string>())];
  }
}

class FakeRolePermissionsRepo {
  readonly deletedAll: string[] = [];

  async deleteAllForRole(roleId: string): Promise<number> {
    this.deletedAll.push(roleId);
    return 0;
  }
  async listForRole(): Promise<readonly RolePermissionGrant[]> {
    return [];
  }
  async createMany(): Promise<number> {
    return 0;
  }
  async updateScope(): Promise<void> {
    // no-op
  }
  async deleteMany(): Promise<number> {
    return 0;
  }
}

// ---------------------------------------------------------------------------
// Fixture
// ---------------------------------------------------------------------------

const ACCOUNT_A = '11111111-1111-1111-1111-111111111111';
const ACCOUNT_B = '22222222-2222-2222-2222-222222222222';
const ADMIN = '33333333-3333-3333-3333-333333333333';

const ACTOR = { userId: ADMIN, accountId: ACCOUNT_A };

interface Fixture {
  service: RoleService;
  roles: FakeRoleRepo;
  rolePermissions: FakeRolePermissionsRepo;
  audit: { log: ReturnType<typeof vi.fn> };
}

function makeFixture(): Fixture {
  const roles = new FakeRoleRepo();
  const rolePermissions = new FakeRolePermissionsRepo();

  const prisma = {
    $transaction: vi.fn(
      async (fn: (tx: unknown) => Promise<unknown>) => fn({} as unknown),
    ),
  } as unknown as PrismaService;

  const audit = { log: vi.fn().mockResolvedValue(undefined) };

  const service = new RoleService(
    prisma,
    roles as unknown as RoleRepository,
    rolePermissions as unknown as RolePermissionRepository,
    audit as unknown as AuditLoggerService,
  );

  return { service, roles, rolePermissions, audit };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('RoleService.create', () => {
  it('creates a tenant role and writes an audit row', async () => {
    const fx = makeFixture();
    const role = await fx.service.create({
      actor: ACTOR,
      accountId: ACCOUNT_A,
      code: 'ops_lead',
      label: 'Operations Lead',
    });
    expect(role.code).toBe('ops_lead');
    expect(role.isSystem).toBe(false);
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as { action: string };
    expect(audited.action).toBe('role.created');
  });

  it('rejects duplicate (accountId, code) with ROLE_CODE_CONFLICT', async () => {
    const fx = makeFixture();
    await fx.service.create({
      actor: ACTOR,
      accountId: ACCOUNT_A,
      code: 'ops_lead',
      label: 'Ops Lead',
    });
    await expect(
      fx.service.create({
        actor: ACTOR,
        accountId: ACCOUNT_A,
        code: 'ops_lead',
        label: 'Ops Lead 2',
      }),
    ).rejects.toBeInstanceOf(RoleCodeConflictError);
  });

  it('rejects cross-account creation with ROLE_IS_SYSTEM', async () => {
    const fx = makeFixture();
    await expect(
      fx.service.create({
        actor: ACTOR,
        accountId: ACCOUNT_B,
        code: 'x',
        label: 'X',
      }),
    ).rejects.toBeInstanceOf(RoleIsSystemError);
  });

  it('rejects system-role creation through the admin surface', async () => {
    const fx = makeFixture();
    await expect(
      fx.service.create({
        actor: ACTOR,
        accountId: null,
        code: 'platform',
        label: 'Platform',
      }),
    ).rejects.toBeInstanceOf(RoleIsSystemError);
  });
});

describe('RoleService.update', () => {
  it('patches code + label and writes audit', async () => {
    const fx = makeFixture();
    const created = await fx.service.create({
      actor: ACTOR,
      accountId: ACCOUNT_A,
      code: 'ops',
      label: 'Ops',
    });
    fx.audit.log.mockClear();

    const updated = await fx.service.update({
      actor: ACTOR,
      roleId: created.id,
      patch: { code: 'operations', label: 'Operations' },
    });
    expect(updated.code).toBe('operations');
    expect(updated.label).toBe('Operations');
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
  });

  it('rejects updating a system role', async () => {
    const fx = makeFixture();
    fx.roles.seed({
      id: 'sys-1',
      accountId: null,
      code: 'owner',
      label: 'Owner',
      isSystem: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await expect(
      fx.service.update({
        actor: ACTOR,
        roleId: 'sys-1',
        patch: { code: 'new' },
      }),
    ).rejects.toBeInstanceOf(RoleIsSystemError);
  });

  it('rejects unknown role id with ROLE_NOT_FOUND', async () => {
    const fx = makeFixture();
    await expect(
      fx.service.update({
        actor: ACTOR,
        roleId: 'missing',
        patch: { code: 'x' },
      }),
    ).rejects.toBeInstanceOf(RoleNotFoundError);
  });

  it("rejects cross-tenant update with ROLE_NOT_FOUND", async () => {
    const fx = makeFixture();
    fx.roles.seed({
      id: 'other',
      accountId: ACCOUNT_B,
      code: 'other',
      label: 'Other',
      isSystem: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await expect(
      fx.service.update({
        actor: ACTOR,
        roleId: 'other',
        patch: { code: 'x' },
      }),
    ).rejects.toBeInstanceOf(RoleNotFoundError);
  });
});

describe('RoleService.delete', () => {
  it('deletes a role that has no assignments and writes audit', async () => {
    const fx = makeFixture();
    const created = await fx.service.create({
      actor: ACTOR,
      accountId: ACCOUNT_A,
      code: 'ops',
      label: 'Ops',
    });
    fx.audit.log.mockClear();

    await fx.service.delete({ actor: ACTOR, roleId: created.id });

    expect(await fx.roles.findById(created.id)).toBeNull();
    expect(fx.rolePermissions.deletedAll).toContain(created.id);
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as { action: string };
    expect(audited.action).toBe('role.deleted');
  });

  it('rejects delete with ROLE_IN_USE when a user still holds the role (requirement 5.6)', async () => {
    const fx = makeFixture();
    const created = await fx.service.create({
      actor: ACTOR,
      accountId: ACCOUNT_A,
      code: 'ops',
      label: 'Ops',
    });
    fx.roles.assignUser(created.id, 'user-1');

    await expect(
      fx.service.delete({ actor: ACTOR, roleId: created.id }),
    ).rejects.toBeInstanceOf(RoleInUseError);
  });

  it('rejects deleting a system role', async () => {
    const fx = makeFixture();
    fx.roles.seed({
      id: 'sys-2',
      accountId: null,
      code: 'admin',
      label: 'Admin',
      isSystem: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await expect(
      fx.service.delete({ actor: ACTOR, roleId: 'sys-2' }),
    ).rejects.toBeInstanceOf(RoleIsSystemError);
  });
});

describe('RoleService.findById', () => {
  it('returns the role with grants when visible', async () => {
    const fx = makeFixture();
    fx.roles.seed(
      {
        id: 'r',
        accountId: ACCOUNT_A,
        code: 'ops',
        label: 'Ops',
        isSystem: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      [
        { permissionCode: 'shipment.quote.create', dataScope: 'OWN' },
      ],
    );
    const role = await fx.service.findById({ actor: ACTOR, roleId: 'r' });
    expect(role.permissions).toHaveLength(1);
  });

  it('rejects a cross-tenant read with ROLE_NOT_FOUND', async () => {
    const fx = makeFixture();
    fx.roles.seed({
      id: 'other',
      accountId: ACCOUNT_B,
      code: 'other',
      label: 'Other',
      isSystem: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await expect(
      fx.service.findById({ actor: ACTOR, roleId: 'other' }),
    ).rejects.toBeInstanceOf(RoleNotFoundError);
  });

  it('allows reading system roles from any tenant', async () => {
    const fx = makeFixture();
    fx.roles.seed({
      id: 'sys',
      accountId: null,
      code: 'owner',
      label: 'Owner',
      isSystem: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const role = await fx.service.findById({
      actor: ACTOR,
      roleId: 'sys',
    });
    expect(role.isSystem).toBe(true);
  });
});

describe('RoleService.list', () => {
  it('returns tenant + system roles for the caller', async () => {
    const fx = makeFixture();
    fx.roles.seed({
      id: 'own',
      accountId: ACCOUNT_A,
      code: 'own',
      label: 'Own',
      isSystem: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    fx.roles.seed({
      id: 'sys',
      accountId: null,
      code: 'owner',
      label: 'Owner',
      isSystem: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    fx.roles.seed({
      id: 'other',
      accountId: ACCOUNT_B,
      code: 'other',
      label: 'Other',
      isSystem: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const rows = await fx.service.list({ actor: ACTOR });
    expect(rows.map((r) => r.id).sort()).toEqual(['own', 'sys']);
  });
});
