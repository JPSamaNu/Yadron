/**
 * Unit tests for {@link PermissionResolverService} (task 9.5 + 9.6
 * orchestrator).
 *
 * The service is the glue between three collaborators:
 *   - Prisma   → `loadProbe` reads `permVersion` + `disabledAt` on
 *                every call (freshness anchor).
 *   - Redis    → cache hit with matching `permVersion` + `disabledAt`
 *                short-circuits the materialiser; stale or missing
 *                entries fall through.
 *   - Prisma   → `PermissionMaterializerService.loadForUser` fills the
 *                cache on miss / stale.
 *
 * Every collaborator is a stub so the suite runs in-process. We assert
 * the call sequence (probe → read → [materialise → write →] resolve)
 * so the hot-path laziness documented in design §3.4 stays pinned.
 */

import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { FixedClock } from '../../../core/clock/clock';
import type { PrismaService } from '../../../infra/prisma/prisma.service';
import type {
  CachedPermissionState,
  PermissionCacheService,
} from '../services/permission-cache.service';
import type {
  MaterializedPermissionState,
  PermissionMaterializerService,
} from '../services/permission-materializer.service';
import {
  DEFAULT_CACHE_TTL_SECONDS,
  MAX_CACHE_TTL_SECONDS,
  PermissionResolverService,
} from '../services/permission-resolver.service';

// ---------------------------------------------------------------------------
// Test doubles
// ---------------------------------------------------------------------------

interface FakePrisma {
  user: { findUnique: Mock };
}
interface FakeCache {
  read: Mock;
  write: Mock;
  invalidate: Mock;
}
interface FakeMaterializer {
  loadForUser: Mock;
}

function makeFakes(): {
  prisma: FakePrisma;
  cache: FakeCache;
  materializer: FakeMaterializer;
} {
  return {
    prisma: { user: { findUnique: vi.fn() } },
    cache: {
      read: vi.fn().mockResolvedValue(null),
      write: vi.fn().mockResolvedValue(undefined),
      invalidate: vi.fn().mockResolvedValue(undefined),
    },
    materializer: {
      loadForUser: vi.fn(),
    },
  };
}

function makeService(
  fakes: ReturnType<typeof makeFakes>,
  clock: FixedClock = new FixedClock('2027-01-15T12:00:00.000Z'),
): PermissionResolverService {
  return new PermissionResolverService(
    fakes.prisma as unknown as PrismaService,
    fakes.cache as unknown as PermissionCacheService,
    fakes.materializer as unknown as PermissionMaterializerService,
    clock,
  );
}

const USER_ID = '00000000-0000-0000-0000-000000000001';
const ACCOUNT_ID = '00000000-0000-0000-0000-0000000000a1';

function cachedState(
  overrides: Partial<CachedPermissionState> = {},
): CachedPermissionState {
  return {
    permVersion: 1,
    disabledAt: null,
    roleGrants: [
      {
        permissionCode: 'shipment.label.purchase',
        dataScope: 'OWN',
        isDangerous: false,
      },
    ],
    userOverrides: [],
    ...overrides,
  };
}

function materializedState(
  overrides: Partial<MaterializedPermissionState> = {},
): MaterializedPermissionState {
  return {
    user: { id: USER_ID, accountId: ACCOUNT_ID, disabledAt: null },
    permVersion: 1,
    roleGrants: [
      {
        permissionCode: 'shipment.label.purchase',
        dataScope: 'OWN',
        isDangerous: false,
      },
    ],
    userOverrides: [],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('PermissionResolverService — resolve()', () => {
  let fakes: ReturnType<typeof makeFakes>;
  let service: PermissionResolverService;

  beforeEach(() => {
    fakes = makeFakes();
    service = makeService(fakes);
  });

  it('returns null when the user no longer exists (probe miss)', async () => {
    fakes.prisma.user.findUnique.mockResolvedValueOnce(null);

    const decision = await service.resolve(USER_ID, 'shipment.label.purchase');
    expect(decision).toBeNull();
    expect(fakes.cache.read).not.toHaveBeenCalled();
    expect(fakes.materializer.loadForUser).not.toHaveBeenCalled();
  });

  it('uses the cached state when permVersion matches the probe (cache hit)', async () => {
    fakes.prisma.user.findUnique.mockResolvedValueOnce({
      accountId: ACCOUNT_ID,
      permVersion: 5,
      disabledAt: null,
    });
    fakes.cache.read.mockResolvedValueOnce(cachedState({ permVersion: 5 }));

    const decision = await service.resolve(USER_ID, 'shipment.label.purchase');

    expect(decision?.effect).toBe('ALLOW');
    expect(decision?.reason).toBe('ROLE');
    // Materialiser never ran — cache hit.
    expect(fakes.materializer.loadForUser).not.toHaveBeenCalled();
    expect(fakes.cache.write).not.toHaveBeenCalled();
  });

  it('re-materialises on cache miss, writes through with default TTL', async () => {
    fakes.prisma.user.findUnique.mockResolvedValueOnce({
      accountId: ACCOUNT_ID,
      permVersion: 2,
      disabledAt: null,
    });
    fakes.cache.read.mockResolvedValueOnce(null);
    fakes.materializer.loadForUser.mockResolvedValueOnce(
      materializedState({ permVersion: 2 }),
    );

    const decision = await service.resolve(USER_ID, 'shipment.label.purchase');

    expect(decision?.effect).toBe('ALLOW');
    expect(fakes.materializer.loadForUser).toHaveBeenCalledTimes(1);
    expect(fakes.cache.write).toHaveBeenCalledTimes(1);
    const [cachedUserId, snapshot, ttl] = fakes.cache.write.mock.calls[0] as [
      string,
      CachedPermissionState,
      number,
    ];
    expect(cachedUserId).toBe(USER_ID);
    expect(snapshot.permVersion).toBe(2);
    expect(ttl).toBe(DEFAULT_CACHE_TTL_SECONDS);
  });

  it('re-materialises when cached permVersion is stale (bump detected)', async () => {
    fakes.prisma.user.findUnique.mockResolvedValueOnce({
      accountId: ACCOUNT_ID,
      permVersion: 10, // DB bumped
      disabledAt: null,
    });
    fakes.cache.read.mockResolvedValueOnce(
      cachedState({ permVersion: 9 }), // cache still at 9
    );
    fakes.materializer.loadForUser.mockResolvedValueOnce(
      materializedState({ permVersion: 10 }),
    );

    await service.resolve(USER_ID, 'shipment.label.purchase');

    expect(fakes.materializer.loadForUser).toHaveBeenCalledTimes(1);
  });

  it('re-materialises when cached disabledAt drifts from probe value', async () => {
    const disabledAt = new Date('2027-02-01T00:00:00.000Z');
    fakes.prisma.user.findUnique.mockResolvedValueOnce({
      accountId: ACCOUNT_ID,
      permVersion: 1,
      disabledAt, // newly disabled
    });
    fakes.cache.read.mockResolvedValueOnce(
      cachedState({ permVersion: 1, disabledAt: null }),
    );
    fakes.materializer.loadForUser.mockResolvedValueOnce(
      materializedState({
        permVersion: 1,
        user: { id: USER_ID, accountId: ACCOUNT_ID, disabledAt },
      }),
    );

    const decision = await service.resolve(USER_ID, 'shipment.label.purchase');

    // Disabled user → DENY/USER_DISABLED via the pure resolver.
    expect(decision?.effect).toBe('DENY');
    expect(decision?.reason).toBe('USER_DISABLED');
    expect(fakes.materializer.loadForUser).toHaveBeenCalledTimes(1);
  });

  it('clamps ttlSeconds into [1, MAX_CACHE_TTL_SECONDS]', async () => {
    fakes.prisma.user.findUnique.mockResolvedValueOnce({
      accountId: ACCOUNT_ID,
      permVersion: 1,
      disabledAt: null,
    });
    fakes.cache.read.mockResolvedValueOnce(null);
    fakes.materializer.loadForUser.mockResolvedValueOnce(materializedState());

    // Exceeds the 1 h cap — must clamp.
    await service.resolve(
      USER_ID,
      'shipment.label.purchase',
      MAX_CACHE_TTL_SECONDS + 1_000_000,
    );

    const ttl = fakes.cache.write.mock.calls[0]?.[2] as number;
    expect(ttl).toBe(MAX_CACHE_TTL_SECONDS);
  });

  it('clamps ttlSeconds up to at least 1 when callers pass zero/negative', async () => {
    fakes.prisma.user.findUnique.mockResolvedValueOnce({
      accountId: ACCOUNT_ID,
      permVersion: 1,
      disabledAt: null,
    });
    fakes.cache.read.mockResolvedValueOnce(null);
    fakes.materializer.loadForUser.mockResolvedValueOnce(materializedState());

    await service.resolve(USER_ID, 'shipment.label.purchase', 0);

    const ttl = fakes.cache.write.mock.calls[0]?.[2] as number;
    expect(ttl).toBe(1);
  });

  it('delegates the decision to the pure resolver with the injected clock', async () => {
    const futureExpiry = new Date('2027-12-31T00:00:00.000Z');
    const pastExpiry = new Date('2026-01-01T00:00:00.000Z');
    const clock = new FixedClock('2027-01-15T12:00:00.000Z');
    service = makeService(fakes, clock);

    fakes.prisma.user.findUnique.mockResolvedValueOnce({
      accountId: ACCOUNT_ID,
      permVersion: 1,
      disabledAt: null,
    });
    fakes.cache.read.mockResolvedValueOnce(
      cachedState({
        userOverrides: [
          {
            permissionCode: 'shipment.label.purchase',
            effect: 'DENY',
            dataScope: null,
            expiresAt: pastExpiry, // already expired at clock time
          },
          {
            permissionCode: 'shipment.label.purchase',
            effect: 'ALLOW',
            dataScope: 'ACCOUNT',
            expiresAt: futureExpiry, // active
          },
        ],
      }),
    );

    const decision = await service.resolve(USER_ID, 'shipment.label.purchase');

    // The expired DENY was dropped; the active ALLOW wins.
    expect(decision?.effect).toBe('ALLOW');
    expect(decision?.reason).toBe('USER_OVERRIDE');
    expect(decision?.grantedDataScope).toBe('ACCOUNT');
  });
});
