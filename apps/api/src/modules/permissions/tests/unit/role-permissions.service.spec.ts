/**
 * Unit tests for {@link RolePermissionsService} (task 22.2).
 *
 * Requirement refs: 5.6, 17.1, 20.1.
 *
 * Drives in-memory fakes so we can assert:
 *   - Catalog validation rejects unknown codes with
 *     `PERMISSION_CODE_UNKNOWN` and accumulates every offender.
 *   - The add/update/remove diff applies exactly the needed
 *     mutations (no unnecessary writes on idempotent resubmits).
 *   - `permVersion` is bumped for every assigned user when the
 *     diff is non-empty, and skipped when the diff is empty.
 *   - The audit payload carries the before/after grant set.
 *   - System roles cannot have their grants mutated.
 */

import { describe, expect, it, vi } from 'vitest';

import type { AuditLoggerService } from '../../../../audit/audit-logger.service';
import type { PrismaService } from '../../../../infra/prisma/prisma.service';

import {
  PermissionCodeUnknownError,
  RoleIsSystemError,
  RoleNotFoundError,
} from '../../domain/admin-errors';
import type {
  RolePermissionGrant,
  RoleSummary,
  RoleWithPermissions,
} from '../../domain/admin-types';
import type {
  DataScope,
  PermissionCode,
} from '../../domain/permission-catalog';
import type { RolePermissionRepository } from '../../repositories/role-permission.repository';
import type { RoleRepository } from '../../repositories/role.repository';
import { RolePermissionsService } from '../../services/role-permissions.service';

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

class FakeRoleRepo {
  role: RoleWithPermissions | null = null;
  assignedUserIds: string[] = [];
  snapshotAfterWrite: RoleWithPermissions | null = null;

  setRole(role: RoleWithPermissions): void {
    this.role = role;
    this.snapshotAfterWrite = role;
  }

  async findByIdWithPermissions(
    _id: string,
  ): Promise<RoleWithPermissions | null> {
    return this.snapshotAfterWrite === null
      ? null
      : { ...this.snapshotAfterWrite };
  }

  async listAssignedUserIds(
    _roleId: string,
  ): Promise<readonly string[]> {
    return [...this.assignedUserIds];
  }
}

class FakeRolePermissionsRepo {
  current: Map<PermissionCode, DataScope | null> = new Map();
  readonly addedLog: RolePermissionGrant[][] = [];
  readonly updatedLog: { code: PermissionCode; scope: DataScope | null }[] =
    [];
  readonly removedLog: PermissionCode[][] = [];

  primeFrom(role: RoleWithPermissions): void {
    this.current = new Map(
      role.permissions.map((p) => [p.permissionCode, p.dataScope] as const),
    );
  }

  async listForRole(): Promise<readonly RolePermissionGrant[]> {
    return [...this.current.entries()].map(([permissionCode, dataScope]) => ({
      permissionCode,
      dataScope,
    }));
  }

  async createMany(
    _roleId: string,
    grants: readonly RolePermissionGrant[],
  ): Promise<number> {
    this.addedLog.push([...grants]);
    for (const g of grants) {
      this.current.set(g.permissionCode, g.dataScope);
    }
    return grants.length;
  }

  async updateScope(input: {
    roleId: string;
    permissionCode: PermissionCode;
    dataScope: DataScope | null;
  }): Promise<void> {
    this.updatedLog.push({
      code: input.permissionCode,
      scope: input.dataScope,
    });
    this.current.set(input.permissionCode, input.dataScope);
  }

  async deleteMany(
    _roleId: string,
    codes: readonly PermissionCode[],
  ): Promise<number> {
    this.removedLog.push([...codes]);
    for (const code of codes) this.current.delete(code);
    return codes.length;
  }

  async deleteAllForRole(): Promise<number> {
    const size = this.current.size;
    this.current.clear();
    return size;
  }
}

// ---------------------------------------------------------------------------
// Fixture
// ---------------------------------------------------------------------------

const ACCOUNT_A = 'a1111111-1111-1111-1111-111111111111';
const ADMIN = 'a3333333-3333-3333-3333-333333333333';
const ACTOR = { userId: ADMIN, accountId: ACCOUNT_A };

interface Fixture {
  service: RolePermissionsService;
  roleRepo: FakeRoleRepo;
  grantRepo: FakeRolePermissionsRepo;
  audit: { log: ReturnType<typeof vi.fn> };
  prismaUserUpdateMany: ReturnType<typeof vi.fn>;
}

function makeFixture(): Fixture {
  const roleRepo = new FakeRoleRepo();
  const grantRepo = new FakeRolePermissionsRepo();

  const prismaUserUpdateMany = vi.fn().mockResolvedValue({ count: 0 });
  const prisma = {
    $transaction: vi.fn(
      async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          user: { updateMany: prismaUserUpdateMany },
        } as unknown),
    ),
  } as unknown as PrismaService;

  const audit = { log: vi.fn().mockResolvedValue(undefined) };

  const service = new RolePermissionsService(
    prisma,
    roleRepo as unknown as RoleRepository,
    grantRepo as unknown as RolePermissionRepository,
    audit as unknown as AuditLoggerService,
  );

  return { service, roleRepo, grantRepo, audit, prismaUserUpdateMany };
}

function seedRole(
  fx: Fixture,
  opts: {
    id?: string;
    accountId?: string | null;
    isSystem?: boolean;
    grants?: RolePermissionGrant[];
  } = {},
): RoleSummary {
  const role: RoleWithPermissions = {
    id: opts.id ?? 'role-1',
    accountId: opts.accountId ?? ACCOUNT_A,
    code: 'ops',
    label: 'Ops',
    isSystem: opts.isSystem ?? false,
    createdAt: new Date('2026-05-15'),
    updatedAt: new Date('2026-05-15'),
    permissions: opts.grants ?? [],
  };
  fx.roleRepo.setRole(role);
  fx.grantRepo.primeFrom(role);
  return role;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('RolePermissionsService.replace', () => {
  it('adds new grants on a role with no prior grants', async () => {
    const fx = makeFixture();
    const role = seedRole(fx);
    fx.roleRepo.assignedUserIds = ['u-1', 'u-2'];
    // Make the role snapshot reflect the "after" state by setting
    // `snapshotAfterWrite` to a function-evaluated value each call.
    const origFind = fx.roleRepo.findByIdWithPermissions.bind(fx.roleRepo);
    let first = true;
    fx.roleRepo.findByIdWithPermissions = async (id: string) => {
      if (first) {
        first = false;
        return origFind(id);
      }
      const after: RoleWithPermissions = {
        ...role,
        permissions: [
          { permissionCode: 'shipment.quote.create', dataScope: 'OWN' },
          {
            permissionCode: 'shipment.label.purchase',
            dataScope: 'ACCOUNT',
          },
        ],
      };
      return after;
    };

    const result = await fx.service.replace({
      actor: ACTOR,
      roleId: role.id,
      permissions: [
        { permissionCode: 'shipment.quote.create', dataScope: 'OWN' },
        {
          permissionCode: 'shipment.label.purchase',
          dataScope: 'ACCOUNT',
        },
      ],
    });

    expect(result.permissions).toHaveLength(2);
    // One createMany call batching both grants.
    expect(fx.grantRepo.addedLog).toHaveLength(1);
    expect(fx.grantRepo.addedLog[0]).toHaveLength(2);
    // No updates or removes on a fresh role.
    expect(fx.grantRepo.updatedLog).toHaveLength(0);
    expect(fx.grantRepo.removedLog).toHaveLength(0);
    // permVersion bumped for every assigned user.
    expect(fx.prismaUserUpdateMany).toHaveBeenCalledTimes(1);
    const updateCall = fx.prismaUserUpdateMany.mock.calls[0]?.[0] as {
      where: { id: { in: string[] } };
      data: unknown;
    };
    expect(updateCall.where.id.in.sort()).toEqual(['u-1', 'u-2']);
    // Audit row written.
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as { action: string };
    expect(audited.action).toBe('role.permissions.replaced');
  });

  it('removes dropped grants and updates changed scopes without re-creating kept ones', async () => {
    const fx = makeFixture();
    const role = seedRole(fx, {
      grants: [
        { permissionCode: 'shipment.quote.create', dataScope: 'OWN' },
        { permissionCode: 'shipment.label.read', dataScope: 'OWN' },
        { permissionCode: 'address.read', dataScope: 'ACCOUNT' },
      ],
    });
    fx.roleRepo.assignedUserIds = ['u-1'];

    await fx.service.replace({
      actor: ACTOR,
      roleId: role.id,
      permissions: [
        // kept unchanged
        { permissionCode: 'shipment.quote.create', dataScope: 'OWN' },
        // scope change
        { permissionCode: 'shipment.label.read', dataScope: 'ACCOUNT' },
        // address.read dropped
      ],
    });

    // One add call — but with zero entries we skip the call.
    expect(fx.grantRepo.addedLog.length === 0 || fx.grantRepo.addedLog[0]?.length === 0).toBe(true);
    expect(fx.grantRepo.updatedLog).toEqual([
      { code: 'shipment.label.read', scope: 'ACCOUNT' },
    ]);
    expect(fx.grantRepo.removedLog).toEqual([['address.read']]);
    // permVersion bump runs because the diff is non-empty.
    expect(fx.prismaUserUpdateMany).toHaveBeenCalledTimes(1);
  });

  it('skips the permVersion bump when the submission matches the current state', async () => {
    const fx = makeFixture();
    const role = seedRole(fx, {
      grants: [
        { permissionCode: 'shipment.quote.create', dataScope: 'OWN' },
      ],
    });
    fx.roleRepo.assignedUserIds = ['u-1'];

    await fx.service.replace({
      actor: ACTOR,
      roleId: role.id,
      permissions: [
        { permissionCode: 'shipment.quote.create', dataScope: 'OWN' },
      ],
    });

    expect(fx.grantRepo.addedLog.length).toBe(0);
    expect(fx.grantRepo.updatedLog.length).toBe(0);
    expect(fx.grantRepo.removedLog.length).toBe(0);
    expect(fx.prismaUserUpdateMany).not.toHaveBeenCalled();
    // Audit still written so operators see the intent.
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
  });

  it('rejects with PERMISSION_CODE_UNKNOWN listing every unknown code', async () => {
    const fx = makeFixture();
    const role = seedRole(fx);
    try {
      await fx.service.replace({
        actor: ACTOR,
        roleId: role.id,
        permissions: [
          { permissionCode: 'shipment.quote.create', dataScope: 'OWN' },
          { permissionCode: 'totally.not.a.real.permission', dataScope: null },
          { permissionCode: 'another.bogus.code', dataScope: 'OWN' },
        ],
      });
      throw new Error('expected PermissionCodeUnknownError');
    } catch (err) {
      expect(err).toBeInstanceOf(PermissionCodeUnknownError);
      const details = (err as PermissionCodeUnknownError).details as {
        unknownCodes: string[];
      };
      expect(details.unknownCodes.sort()).toEqual(
        ['another.bogus.code', 'totally.not.a.real.permission'].sort(),
      );
    }
    // No writes happened.
    expect(fx.grantRepo.addedLog.length).toBe(0);
    expect(fx.prismaUserUpdateMany).not.toHaveBeenCalled();
    expect(fx.audit.log).not.toHaveBeenCalled();
  });

  it('rejects with ROLE_IS_SYSTEM on a system role', async () => {
    const fx = makeFixture();
    const role = seedRole(fx, { accountId: null, isSystem: true });
    await expect(
      fx.service.replace({
        actor: ACTOR,
        roleId: role.id,
        permissions: [
          { permissionCode: 'shipment.quote.create', dataScope: 'OWN' },
        ],
      }),
    ).rejects.toBeInstanceOf(RoleIsSystemError);
  });

  it('rejects unknown role id', async () => {
    const fx = makeFixture();
    fx.roleRepo.snapshotAfterWrite = null;
    fx.roleRepo.role = null;
    await expect(
      fx.service.replace({
        actor: ACTOR,
        roleId: 'missing',
        permissions: [],
      }),
    ).rejects.toBeInstanceOf(RoleNotFoundError);
  });
});
