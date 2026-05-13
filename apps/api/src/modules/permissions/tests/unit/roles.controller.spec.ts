/**
 * Unit tests for the admin controllers that compose the
 * permissions admin surface (tasks 22.1 – 22.5).
 *
 * These tests drive the controllers directly with a fake service
 * so the routing / DTO parsing / envelope-shaping contract is
 * observable without booting Nest. Security (permission guard)
 * and per-service policy (permVersion bumps, audit writes) live in
 * their own suites.
 */

import { describe, expect, it, vi } from 'vitest';

import type { UserContext } from '../../decorators/current-user.decorator';
import type { EffectivePermissionsService } from '../../services/effective-permissions.service';
import type { RolePermissionsService } from '../../services/role-permissions.service';
import type { RoleService } from '../../services/role.service';
import type { UserPermissionsService } from '../../services/user-permissions.service';
import type { UserRolesService } from '../../services/user-roles.service';
import { EffectivePermissionsController } from '../../controllers/effective-permissions.controller';
import { RolePermissionsController } from '../../controllers/role-permissions.controller';
import { RolesController } from '../../controllers/roles.controller';
import { UserPermissionsController } from '../../controllers/user-permissions.controller';
import { UserRolesController } from '../../controllers/user-roles.controller';

import { ValidationError } from '../../../../errors/domain-error';

const ACCOUNT = 'e1111111-1111-1111-1111-111111111111';
const ADMIN = 'e3333333-3333-3333-3333-333333333333';

function principal(): UserContext {
  return {
    userId: ADMIN,
    accountId: ACCOUNT,
    permVersion: 5,
  };
}

describe('RolesController', () => {
  it('wraps list output in `{ data }`', async () => {
    const service = {
      list: vi.fn().mockResolvedValue([{ id: 'r1' }]),
    } as unknown as RoleService;
    const controller = new RolesController(service);
    const res = await controller.list(principal());
    expect(res.data).toEqual([{ id: 'r1' }]);
  });

  it('parses create body with zod and forwards to service', async () => {
    const service = {
      create: vi.fn().mockResolvedValue({ id: 'r1', code: 'ops' }),
    } as unknown as RoleService;
    const controller = new RolesController(service);
    const res = await controller.create(
      {
        accountId: ACCOUNT,
        code: 'ops',
        label: 'Ops',
      },
      principal(),
    );
    expect(res.data.code).toBe('ops');
    expect(service.create).toHaveBeenCalledWith({
      actor: { userId: ADMIN, accountId: ACCOUNT },
      accountId: ACCOUNT,
      code: 'ops',
      label: 'Ops',
    });
  });

  it('rejects invalid create body at the DTO layer', async () => {
    const service = {
      create: vi.fn(),
    } as unknown as RoleService;
    const controller = new RolesController(service);
    await expect(
      controller.create(
        { accountId: ACCOUNT, code: 'UPPERCASE', label: 'X' },
        principal(),
      ),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('parses update body and forwards partial patch', async () => {
    const service = {
      update: vi.fn().mockResolvedValue({ id: 'r1', code: 'ops', label: 'Ops' }),
    } as unknown as RoleService;
    const controller = new RolesController(service);
    await controller.update(
      'role-1',
      { label: 'Operations' },
      principal(),
    );
    expect(service.update).toHaveBeenCalledWith({
      actor: { userId: ADMIN, accountId: ACCOUNT },
      roleId: 'role-1',
      patch: { label: 'Operations' },
    });
  });

  it('delete returns void', async () => {
    const service = {
      delete: vi.fn().mockResolvedValue({ roleId: 'r1' }),
    } as unknown as RoleService;
    const controller = new RolesController(service);
    const res = await controller.remove('r1', principal());
    expect(res).toBeUndefined();
    expect(service.delete).toHaveBeenCalledTimes(1);
  });
});

describe('RolePermissionsController.replace', () => {
  it('parses body and forwards permission array', async () => {
    const service = {
      replace: vi.fn().mockResolvedValue({ id: 'r1', permissions: [] }),
    } as unknown as RolePermissionsService;
    const controller = new RolePermissionsController(service);
    const res = await controller.replace(
      'r1',
      {
        permissions: [
          { permissionCode: 'shipment.quote.create', dataScope: 'OWN' },
          { permissionCode: 'shipment.label.read', dataScope: null },
        ],
      },
      principal(),
    );
    expect(res.data).toBeDefined();
    expect(service.replace).toHaveBeenCalledTimes(1);
    const call = (service.replace as ReturnType<typeof vi.fn>).mock
      .calls[0]?.[0] as {
      permissions: readonly { permissionCode: string; dataScope: string | null }[];
    };
    expect(call.permissions).toHaveLength(2);
  });

  it('rejects body missing the permissions array', async () => {
    const service = {
      replace: vi.fn(),
    } as unknown as RolePermissionsService;
    const controller = new RolePermissionsController(service);
    await expect(
      controller.replace('r1', {}, principal()),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('UserRolesController', () => {
  it('assign parses body and forwards', async () => {
    const service = {
      assign: vi.fn().mockResolvedValue({
        userId: 'u1',
        roleId: 'role-1',
        roleCode: 'ops',
        roleLabel: 'Ops',
        assignedAt: new Date(),
      }),
    } as unknown as UserRolesService;
    const controller = new UserRolesController(service);
    const res = await controller.assign(
      'u1',
      { roleId: 'f0000000-0000-0000-0000-000000000001' },
      principal(),
    );
    expect(res.data.roleCode).toBe('ops');
  });

  it('revoke returns void', async () => {
    const service = {
      revoke: vi.fn().mockResolvedValue({ revoked: true }),
    } as unknown as UserRolesService;
    const controller = new UserRolesController(service);
    const res = await controller.revoke(
      'u1',
      'f0000000-0000-0000-0000-000000000001',
      principal(),
    );
    expect(res).toBeUndefined();
  });

  it('list forwards to service', async () => {
    const service = {
      listForUser: vi.fn().mockResolvedValue([]),
    } as unknown as UserRolesService;
    const controller = new UserRolesController(service);
    const res = await controller.listForUser('u1', principal());
    expect(res.data).toEqual([]);
  });
});

describe('UserPermissionsController', () => {
  it('upsert parses DTO and forwards', async () => {
    const service = {
      upsert: vi.fn().mockResolvedValue({
        userId: 'u1',
        permissionCode: 'shipment.label.purchase',
        effect: 'ALLOW',
        dataScope: 'OWN',
        expiresAt: null,
        grantedByUserId: ADMIN,
        createdAt: new Date(),
      }),
    } as unknown as UserPermissionsService;
    const controller = new UserPermissionsController(service);
    const res = await controller.upsert(
      'u1',
      'shipment.label.purchase',
      { effect: 'ALLOW', dataScope: 'OWN' },
      principal(),
    );
    expect(res.data.effect).toBe('ALLOW');
    expect(service.upsert).toHaveBeenCalledTimes(1);
  });

  it('upsert rejects unknown effect value at the DTO layer', async () => {
    const service = {
      upsert: vi.fn(),
    } as unknown as UserPermissionsService;
    const controller = new UserPermissionsController(service);
    await expect(
      controller.upsert(
        'u1',
        'shipment.label.purchase',
        { effect: 'MAYBE' },
        principal(),
      ),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it('delete returns void', async () => {
    const service = {
      delete: vi.fn().mockResolvedValue({ removed: true }),
    } as unknown as UserPermissionsService;
    const controller = new UserPermissionsController(service);
    const res = await controller.remove(
      'u1',
      'shipment.label.purchase',
      principal(),
    );
    expect(res).toBeUndefined();
  });

  it('list forwards to service', async () => {
    const service = {
      listForUser: vi.fn().mockResolvedValue([]),
    } as unknown as UserPermissionsService;
    const controller = new UserPermissionsController(service);
    const res = await controller.listForUser('u1', principal());
    expect(res.data).toEqual([]);
  });
});

describe('EffectivePermissionsController.effective', () => {
  it('returns the resolved map wrapped in `{ data }`', async () => {
    const service = {
      previewForUser: vi.fn().mockResolvedValue({
        userId: 'u1',
        accountId: ACCOUNT,
        permVersion: 1,
        permissions: [],
      }),
    } as unknown as EffectivePermissionsService;
    const controller = new EffectivePermissionsController(service);
    const res = await controller.effective('u1', principal());
    expect(res.data.userId).toBe('u1');
    expect(service.previewForUser).toHaveBeenCalledWith({
      actor: { userId: ADMIN, accountId: ACCOUNT },
      userId: 'u1',
    });
  });
});
