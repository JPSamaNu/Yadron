/**
 * Unit tests for {@link PermissionMaterializerService} (task 9.5).
 *
 * Covers:
 *   - The Prisma select tree returns every field the pure resolver
 *     consumes: user.id / accountId / disabledAt, permVersion, the
 *     flattened role grants, and the user overrides.
 *   - Role grants are flattened correctly across multiple
 *     `UserRole → Role → RolePermission` rows, picking up the
 *     permission's `isDangerous` flag from the catalogue row.
 *   - Expired user overrides are dropped eagerly (mirrors the pure
 *     resolver's `>` boundary on `expiresAt`).
 *   - Unknown users throw `PermissionUserNotFoundError`.
 *
 * The test uses a minimal Prisma stub — a plain object with a
 * `findUnique` mock — so no PG container is required.
 */

import { describe, expect, it, vi, type Mock } from 'vitest';

import type { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  PermissionMaterializerService,
  PermissionUserNotFoundError,
} from '../services/permission-materializer.service';

// ---------------------------------------------------------------------------
// Prisma stub
// ---------------------------------------------------------------------------

interface FakePrisma {
  user: { findUnique: Mock };
}

function makePrisma(): FakePrisma {
  return { user: { findUnique: vi.fn() } };
}

function makeService(fake: FakePrisma): PermissionMaterializerService {
  return new PermissionMaterializerService(fake as unknown as PrismaService);
}

const USER_ID = '00000000-0000-0000-0000-000000000001';
const ACCOUNT_ID = '00000000-0000-0000-0000-0000000000a1';
const NOW = new Date('2027-01-15T12:00:00.000Z');

// ---------------------------------------------------------------------------
// loadForUser
// ---------------------------------------------------------------------------

describe('PermissionMaterializerService — loadForUser()', () => {
  it('throws PermissionUserNotFoundError when the user row is missing', async () => {
    const fake = makePrisma();
    fake.user.findUnique.mockResolvedValueOnce(null);

    const svc = makeService(fake);
    await expect(svc.loadForUser('unknown', NOW)).rejects.toBeInstanceOf(
      PermissionUserNotFoundError,
    );
  });

  it('returns the expected state shape with a minimal happy-path row', async () => {
    const fake = makePrisma();
    fake.user.findUnique.mockResolvedValueOnce({
      id: USER_ID,
      accountId: ACCOUNT_ID,
      disabledAt: null,
      permVersion: 3,
      userRoles: [
        {
          role: {
            rolePermissions: [
              {
                permissionCode: 'shipment.label.purchase',
                dataScope: 'OWN',
                permission: { isDangerous: false },
              },
            ],
          },
        },
      ],
      userPermissions: [],
    });

    const svc = makeService(fake);
    const state = await svc.loadForUser(USER_ID, NOW);

    expect(state.user).toEqual({
      id: USER_ID,
      accountId: ACCOUNT_ID,
      disabledAt: null,
    });
    expect(state.permVersion).toBe(3);
    expect(state.roleGrants).toEqual([
      {
        permissionCode: 'shipment.label.purchase',
        dataScope: 'OWN',
        isDangerous: false,
      },
    ]);
    expect(state.userOverrides).toEqual([]);
  });

  it('flattens grants across multiple roles and preserves isDangerous from the catalogue', async () => {
    const fake = makePrisma();
    fake.user.findUnique.mockResolvedValueOnce({
      id: USER_ID,
      accountId: ACCOUNT_ID,
      disabledAt: null,
      permVersion: 1,
      userRoles: [
        {
          role: {
            rolePermissions: [
              {
                permissionCode: 'shipment.label.purchase',
                dataScope: 'OWN',
                permission: { isDangerous: false },
              },
              {
                permissionCode: 'shipment.label.cancel',
                dataScope: null,
                permission: { isDangerous: true },
              },
            ],
          },
        },
        {
          role: {
            rolePermissions: [
              {
                permissionCode: 'backoffice.rates.edit',
                dataScope: 'GLOBAL',
                permission: { isDangerous: true },
              },
            ],
          },
        },
      ],
      userPermissions: [],
    });

    const svc = makeService(fake);
    const state = await svc.loadForUser(USER_ID, NOW);

    expect(state.roleGrants).toHaveLength(3);
    const codes = state.roleGrants.map((g) => g.permissionCode).sort();
    expect(codes).toEqual([
      'backoffice.rates.edit',
      'shipment.label.cancel',
      'shipment.label.purchase',
    ]);
    // `dataScope = null` is preserved verbatim so the pure resolver can
    // fall back to the catalogue default.
    const cancelGrant = state.roleGrants.find(
      (g) => g.permissionCode === 'shipment.label.cancel',
    );
    expect(cancelGrant?.dataScope).toBeNull();
    expect(cancelGrant?.isDangerous).toBe(true);
  });

  it('drops user overrides whose expiresAt is strictly at-or-before now', async () => {
    const fake = makePrisma();
    const yesterday = new Date(NOW.getTime() - 24 * 60 * 60 * 1000);
    const tomorrow = new Date(NOW.getTime() + 24 * 60 * 60 * 1000);

    fake.user.findUnique.mockResolvedValueOnce({
      id: USER_ID,
      accountId: ACCOUNT_ID,
      disabledAt: null,
      permVersion: 1,
      userRoles: [],
      userPermissions: [
        {
          permissionCode: 'shipment.label.purchase',
          effect: 'DENY',
          dataScope: null,
          expiresAt: yesterday, // expired — must be dropped
        },
        {
          permissionCode: 'audit.log.read',
          effect: 'ALLOW',
          dataScope: 'ACCOUNT',
          expiresAt: NOW, // boundary: expiresAt == now → dropped
        },
        {
          permissionCode: 'backoffice.rates.edit',
          effect: 'ALLOW',
          dataScope: 'GLOBAL',
          expiresAt: tomorrow, // active
        },
        {
          permissionCode: 'reports.read',
          effect: 'ALLOW',
          dataScope: null,
          expiresAt: null, // never expires
        },
      ],
    });

    const svc = makeService(fake);
    const state = await svc.loadForUser(USER_ID, NOW);

    const codes = state.userOverrides.map((o) => o.permissionCode).sort();
    expect(codes).toEqual(['backoffice.rates.edit', 'reports.read']);
  });

  it('preserves disabledAt when the user has been deactivated', async () => {
    const fake = makePrisma();
    const disabledAt = new Date('2027-01-01T00:00:00.000Z');
    fake.user.findUnique.mockResolvedValueOnce({
      id: USER_ID,
      accountId: ACCOUNT_ID,
      disabledAt,
      permVersion: 9,
      userRoles: [],
      userPermissions: [],
    });

    const svc = makeService(fake);
    const state = await svc.loadForUser(USER_ID, NOW);

    expect(state.user.disabledAt).toBe(disabledAt);
  });

  it('issues exactly one findUnique call (single round trip)', async () => {
    const fake = makePrisma();
    fake.user.findUnique.mockResolvedValueOnce({
      id: USER_ID,
      accountId: ACCOUNT_ID,
      disabledAt: null,
      permVersion: 1,
      userRoles: [],
      userPermissions: [],
    });

    const svc = makeService(fake);
    await svc.loadForUser(USER_ID, NOW);

    expect(fake.user.findUnique).toHaveBeenCalledTimes(1);
  });

  it('selects the expected branches from Prisma (include shape pinned)', async () => {
    const fake = makePrisma();
    fake.user.findUnique.mockResolvedValueOnce({
      id: USER_ID,
      accountId: ACCOUNT_ID,
      disabledAt: null,
      permVersion: 1,
      userRoles: [],
      userPermissions: [],
    });

    const svc = makeService(fake);
    await svc.loadForUser(USER_ID, NOW);

    const args = fake.user.findUnique.mock.calls[0]?.[0] as {
      where: { id: string };
      select: Record<string, unknown>;
    };
    expect(args.where).toEqual({ id: USER_ID });
    expect(args.select['userRoles']).toBeDefined();
    expect(args.select['userPermissions']).toBeDefined();
    expect(args.select['permVersion']).toBe(true);
    expect(args.select['disabledAt']).toBe(true);
  });
});
