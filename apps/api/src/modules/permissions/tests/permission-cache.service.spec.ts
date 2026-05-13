/**
 * Unit tests for {@link PermissionCacheService} (task 9.5).
 *
 * Covers:
 *   - Key format matches `yadron:perm:user:<userId>` (design §3.4).
 *   - Read round-trips every field: `permVersion`, `disabledAt`,
 *     role grants, user overrides (including `expiresAt`).
 *   - Dates are revived as `Date` instances, not ISO strings.
 *   - Write emits `SET key value EX ttl` atomically (TTL in seconds).
 *   - `invalidate` emits `DEL key`.
 *   - Degraded mode (`RedisService.isReady === false`) turns every
 *     op into a no-op — `read()` returns `null`, `write`/`invalidate`
 *     resolve without touching the client (requirement 27.2).
 *   - Corrupt cache JSON (hand-edited key, stale wire schema) is
 *     treated as a miss rather than propagated as a parse error.
 *
 * We mock {@link RedisService} with a stub that tracks `get` / `set`
 * / `del` calls so every assertion is a simple `toHaveBeenCalledWith`.
 * No actual Redis is booted.
 */

import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import type { RedisService } from '../../../infra/redis/redis.service';
import {
  PERMISSION_CACHE_KEY_PREFIX,
  PermissionCacheService,
  type CachedPermissionState,
} from '../services/permission-cache.service';

// ---------------------------------------------------------------------------
// Test doubles
// ---------------------------------------------------------------------------

interface FakeRedis {
  isReady: boolean;
  get: Mock;
  set: Mock;
  del: Mock;
}

function makeFakeRedis(isReady = true): FakeRedis {
  return {
    isReady,
    get: vi.fn(),
    set: vi.fn().mockResolvedValue('OK'),
    del: vi.fn().mockResolvedValue(1),
  };
}

function makeService(fake: FakeRedis): PermissionCacheService {
  return new PermissionCacheService(fake as unknown as RedisService);
}

const USER_ID = '00000000-0000-0000-0000-000000000001';
const KEY = `${PERMISSION_CACHE_KEY_PREFIX}${USER_ID}`;

function sampleState(): CachedPermissionState {
  return {
    permVersion: 7,
    disabledAt: null,
    roleGrants: [
      {
        permissionCode: 'shipment.label.purchase',
        dataScope: 'OWN',
        isDangerous: false,
      },
      {
        permissionCode: 'shipment.label.cancel',
        dataScope: null,
        isDangerous: true,
      },
    ],
    userOverrides: [
      {
        permissionCode: 'backoffice.rates.edit',
        effect: 'ALLOW',
        dataScope: 'GLOBAL',
        expiresAt: new Date('2027-06-01T00:00:00.000Z'),
      },
      {
        permissionCode: 'audit.log.read',
        effect: 'DENY',
        dataScope: null,
        expiresAt: null,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// read()
// ---------------------------------------------------------------------------

describe('PermissionCacheService — read()', () => {
  let fake: FakeRedis;
  let service: PermissionCacheService;

  beforeEach(() => {
    fake = makeFakeRedis();
    service = makeService(fake);
  });

  it('returns null when Redis is unready (degraded mode, requirement 27.2)', async () => {
    const degraded = makeFakeRedis(false);
    const svc = makeService(degraded);

    await expect(svc.read(USER_ID)).resolves.toBeNull();
    expect(degraded.get).not.toHaveBeenCalled();
  });

  it('returns null on cache miss', async () => {
    fake.get.mockResolvedValueOnce(null);

    await expect(service.read(USER_ID)).resolves.toBeNull();
    expect(fake.get).toHaveBeenCalledWith(KEY);
  });

  it('returns null when the cached value is not valid JSON (corrupt entry)', async () => {
    fake.get.mockResolvedValueOnce('{not-json');

    await expect(service.read(USER_ID)).resolves.toBeNull();
  });

  it('round-trips every field, reviving ISO strings as Date instances', async () => {
    const state = sampleState();
    // Write → read pipeline: write emits JSON into fake.set; we then
    // feed the same JSON back into read() via fake.get.
    await service.write(USER_ID, state, 60);
    const writtenValue = fake.set.mock.calls[0]?.[1] as string;
    fake.get.mockResolvedValueOnce(writtenValue);

    const revived = await service.read(USER_ID);
    expect(revived).not.toBeNull();
    expect(revived?.permVersion).toBe(7);
    expect(revived?.disabledAt).toBeNull();
    expect(revived?.roleGrants).toEqual(state.roleGrants);
    expect(revived?.userOverrides[0]?.expiresAt).toBeInstanceOf(Date);
    expect(
      (revived?.userOverrides[0]?.expiresAt as Date).toISOString(),
    ).toBe('2027-06-01T00:00:00.000Z');
    expect(revived?.userOverrides[1]?.expiresAt).toBeNull();
  });

  it('revives disabledAt as a Date when the user is disabled', async () => {
    const disabledAt = new Date('2027-01-10T00:00:00.000Z');
    const state: CachedPermissionState = {
      ...sampleState(),
      disabledAt,
    };
    await service.write(USER_ID, state, 60);
    const writtenValue = fake.set.mock.calls[0]?.[1] as string;
    fake.get.mockResolvedValueOnce(writtenValue);

    const revived = await service.read(USER_ID);
    expect(revived?.disabledAt).toBeInstanceOf(Date);
    expect((revived?.disabledAt as Date).toISOString()).toBe(
      disabledAt.toISOString(),
    );
  });
});

// ---------------------------------------------------------------------------
// write()
// ---------------------------------------------------------------------------

describe('PermissionCacheService — write()', () => {
  let fake: FakeRedis;
  let service: PermissionCacheService;

  beforeEach(() => {
    fake = makeFakeRedis();
    service = makeService(fake);
  });

  it('emits SET key value EX ttl atomically using the canonical key', async () => {
    await service.write(USER_ID, sampleState(), 300);

    expect(fake.set).toHaveBeenCalledTimes(1);
    const [key, value, ttl] = fake.set.mock.calls[0] as [
      string,
      string,
      number,
    ];
    expect(key).toBe(KEY);
    expect(typeof value).toBe('string');
    expect(ttl).toBe(300);
    // Wire format is JSON and round-trips cleanly.
    const parsed = JSON.parse(value) as Record<string, unknown>;
    expect(parsed['permVersion']).toBe(7);
  });

  it('is a no-op when Redis is unready', async () => {
    const degraded = makeFakeRedis(false);
    const svc = makeService(degraded);

    await expect(svc.write(USER_ID, sampleState(), 60)).resolves.toBeUndefined();
    expect(degraded.set).not.toHaveBeenCalled();
  });

  it('serialises disabledAt and expiresAt as ISO strings', async () => {
    const state: CachedPermissionState = {
      permVersion: 1,
      disabledAt: new Date('2027-01-01T00:00:00.000Z'),
      roleGrants: [],
      userOverrides: [
        {
          permissionCode: 'shipment.label.purchase',
          effect: 'ALLOW',
          dataScope: 'OWN',
          expiresAt: new Date('2027-02-02T12:34:56.000Z'),
        },
      ],
    };

    await service.write(USER_ID, state, 60);
    const written = fake.set.mock.calls[0]?.[1] as string;
    const parsed = JSON.parse(written) as {
      disabledAt: string;
      userOverrides: { expiresAt: string }[];
    };
    expect(parsed.disabledAt).toBe('2027-01-01T00:00:00.000Z');
    expect(parsed.userOverrides[0]?.expiresAt).toBe(
      '2027-02-02T12:34:56.000Z',
    );
  });
});

// ---------------------------------------------------------------------------
// invalidate()
// ---------------------------------------------------------------------------

describe('PermissionCacheService — invalidate()', () => {
  it('deletes the canonical key for the user', async () => {
    const fake = makeFakeRedis();
    const service = makeService(fake);

    await service.invalidate(USER_ID);

    expect(fake.del).toHaveBeenCalledWith(KEY);
  });

  it('is a no-op when Redis is unready', async () => {
    const degraded = makeFakeRedis(false);
    const service = makeService(degraded);

    await expect(service.invalidate(USER_ID)).resolves.toBeUndefined();
    expect(degraded.del).not.toHaveBeenCalled();
  });
});
