/**
 * Unit tests for {@link MeController} (task 9.9).
 *
 * Drives the controller against a fake {@link PermissionResolverService}
 * and asserts the response shape, the per-code resolver call, and
 * the degraded "user vanished" path (resolver returns `null`). The
 * guard is not under test here — `permission.guard.spec.ts` owns
 * that — we instantiate the controller directly so the suite stays
 * a pure unit test.
 */

import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import type { UserContext } from '../decorators/current-user.decorator';
import {
  PERMISSION_CATALOG,
  type PermissionCode,
} from '../domain/permission-catalog';
import type { PermissionDecision } from '../domain/permission-resolver';
import type { PermissionResolverService } from '../services/permission-resolver.service';
import { MeController } from '../controllers/me.controller';

interface FakeResolver {
  resolve: Mock;
}

function makeResolver(): FakeResolver {
  return { resolve: vi.fn() };
}

function makeController(resolver: FakeResolver): MeController {
  return new MeController(resolver as unknown as PermissionResolverService);
}

function principal(overrides: Partial<UserContext> = {}): UserContext {
  return {
    userId: '00000000-0000-0000-0000-000000000001',
    accountId: '00000000-0000-0000-0000-0000000000a1',
    permVersion: 7,
    ...overrides,
  };
}

describe('MeController.getPermissions', () => {
  let resolver: FakeResolver;
  let controller: MeController;

  beforeEach(() => {
    resolver = makeResolver();
    controller = makeController(resolver);
  });

  it('returns one entry per catalog permission, preserving the catalog order', async () => {
    resolver.resolve.mockImplementation(
      async (_userId: string, code: PermissionCode) => {
        const entry = PERMISSION_CATALOG.find((p) => p.code === code);
        const decision: PermissionDecision = {
          effect: 'ALLOW',
          reason: 'ROLE',
          ...(entry !== undefined
            ? {
                grantedDataScope: entry.defaultDataScope,
                isDangerous: entry.isDangerous,
              }
            : {}),
        };
        return decision;
      },
    );

    const res = await controller.getPermissions(principal());

    expect(res.userId).toBe('00000000-0000-0000-0000-000000000001');
    expect(res.accountId).toBe('00000000-0000-0000-0000-0000000000a1');
    expect(res.permVersion).toBe(7);
    expect(res.permissions).toHaveLength(PERMISSION_CATALOG.length);
    // Order matches the catalog so the FE can diff entries by index
    // when refreshing the Pinia store.
    expect(res.permissions.map((p) => p.code)).toEqual(
      PERMISSION_CATALOG.map((p) => p.code),
    );
    expect(resolver.resolve).toHaveBeenCalledTimes(
      PERMISSION_CATALOG.length,
    );
  });

  it('emits ALLOW entries with dataScope and DENY entries without dataScope', async () => {
    resolver.resolve.mockImplementation(
      async (_userId: string, code: PermissionCode) => {
        // ALLOW the two catalog-read codes; DENY everything else.
        if (
          code === 'shipment.label.read' ||
          code === 'shipment.tracking.read'
        ) {
          return {
            effect: 'ALLOW',
            reason: 'ROLE',
            grantedDataScope: 'OWN',
            isDangerous: false,
          } satisfies PermissionDecision;
        }
        return {
          effect: 'DENY',
          reason: 'NO_GRANT',
        } satisfies PermissionDecision;
      },
    );

    const res = await controller.getPermissions(principal());

    const allow = res.permissions.find(
      (p) => p.code === 'shipment.label.read',
    );
    expect(allow).toEqual({
      code: 'shipment.label.read',
      effect: 'ALLOW',
      reason: 'ROLE',
      dataScope: 'OWN',
      isDangerous: false,
    });

    const deny = res.permissions.find(
      (p) => p.code === 'backoffice.rates.edit',
    );
    expect(deny?.effect).toBe('DENY');
    expect(deny?.reason).toBe('NO_GRANT');
    // DENY has no data scope — matches the resolver's contract.
    expect(
      Object.prototype.hasOwnProperty.call(deny, 'dataScope'),
    ).toBe(false);
  });

  it('surfaces a vanished user (resolver returns null) as a total NO_GRANT map', async () => {
    resolver.resolve.mockResolvedValue(null);

    const res = await controller.getPermissions(principal());

    expect(res.permissions).toHaveLength(PERMISSION_CATALOG.length);
    for (const entry of res.permissions) {
      expect(entry.effect).toBe('DENY');
      expect(entry.reason).toBe('NO_GRANT');
      expect(
        Object.prototype.hasOwnProperty.call(entry, 'dataScope'),
      ).toBe(false);
    }
    // The `isDangerous` flag still echoes the catalog so the UI can
    // render the correct confirmation gate in the (unlikely) case
    // the user is granted a dangerous permission moments later.
    const dangerous = res.permissions.find(
      (p) => p.code === 'backoffice.rates.edit',
    );
    expect(dangerous?.isDangerous).toBe(true);
  });
});
