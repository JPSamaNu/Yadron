/**
 * Unit tests for {@link RateCacheService} (task 19.4).
 *
 * Drives an in-memory `RedisService` stub so the cache key
 * composition + version bump path exercises without booting
 * Redis.
 *
 * Requirement refs:
 *   - 9.7 — bumping the per-user / per-tenant version shifts the
 *     key the next read composes, so previously stored entries
 *     become unreachable without an explicit delete.
 *   - 27.2 — Redis being unavailable must not crash callers —
 *     tested by setting `isReady = false` on the stub.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import { Money } from '../../../../core/money/money';

import {
  RATE_CACHE_KEY_PREFIX,
  RATE_CACHE_TTL_SECONDS,
  RateCacheService,
  weightBracketKey,
} from '../../services/rate-cache.service';

class FakeRedis {
  store = new Map<string, string>();
  ttls = new Map<string, number>();
  counters = new Map<string, number>();
  isReady = true;

  async get(key: string): Promise<string | null> {
    return this.store.get(key) ?? null;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<'OK'> {
    this.store.set(key, value);
    if (ttlSeconds !== undefined) this.ttls.set(key, ttlSeconds);
    return 'OK';
  }

  async mget(...keys: string[]): Promise<(string | null)[]> {
    return keys.map((k) => this.store.get(k) ?? null);
  }

  async incr(key: string): Promise<number> {
    const next = (this.counters.get(key) ?? 0) + 1;
    this.counters.set(key, next);
    this.store.set(key, next.toString());
    return next;
  }

  pipeline() {
    const ops: Array<() => void> = [];
    const chain = {
      incr: (key: string) => {
        ops.push(() => {
          const next = (this.counters.get(key) ?? 0) + 1;
          this.counters.set(key, next);
          this.store.set(key, next.toString());
        });
        return chain;
      },
      exec: async () => {
        for (const op of ops) op();
        return [];
      },
    };
    return chain;
  }
}

const USER_A = 'user-a';
const TENANT_ROOT = 'tenant-root';

function makeRate() {
  const baseRate = Money.of(10_000n, 'MXN', 2);
  const margin = Money.of(1_500n, 'MXN', 2);
  return {
    basis: 'USER_OVERRIDE' as const,
    baseRate,
    margin,
    finalPrice: baseRate.add(margin),
  };
}

describe('weightBracketKey', () => {
  it('buckets weights into the canonical grid', () => {
    expect(weightBracketKey(0.05)).toBe('0.1');
    expect(weightBracketKey(0.1)).toBe('0.1');
    expect(weightBracketKey(0.5)).toBe('1');
    expect(weightBracketKey(1)).toBe('1');
    expect(weightBracketKey(4.99)).toBe('5');
    expect(weightBracketKey(10)).toBe('10');
    expect(weightBracketKey(24.9)).toBe('25');
    expect(weightBracketKey(100)).toBe('gt25');
  });
});

describe('RateCacheService key composition', () => {
  let redis: FakeRedis;
  let cache: RateCacheService;

  beforeEach(() => {
    redis = new FakeRedis();
    cache = new RateCacheService(
      redis as unknown as import('../../../../infra/redis/redis.service').RedisService,
    );
  });

  it('composes entry keys with the expected structure', () => {
    const key = cache.entryKey({
      userId: USER_A,
      version: 3,
      carrierCode: 'yadron-internal',
      serviceCode: null,
      weightKg: 2,
    });
    expect(key).toBe(
      `${RATE_CACHE_KEY_PREFIX}${USER_A}:v3:yadron-internal:*:5`,
    );
  });

  it('normalises an explicit serviceCode into the key', () => {
    const key = cache.entryKey({
      userId: USER_A,
      version: 0,
      carrierCode: 'yadron-internal',
      serviceCode: 'default',
      weightKg: 0.1,
    });
    expect(key).toBe(
      `${RATE_CACHE_KEY_PREFIX}${USER_A}:v0:yadron-internal:default:0.1`,
    );
  });
});

describe('RateCacheService set / get round-trip', () => {
  let redis: FakeRedis;
  let cache: RateCacheService;

  beforeEach(() => {
    redis = new FakeRedis();
    cache = new RateCacheService(
      redis as unknown as import('../../../../infra/redis/redis.service').RedisService,
    );
  });

  it('stores and retrieves an EffectiveRate', async () => {
    const rate = makeRate();
    await cache.set(
      {
        userId: USER_A,
        tenantRootId: TENANT_ROOT,
        carrierCode: 'yadron-internal',
        serviceCode: null,
        weightKg: 1,
      },
      rate,
    );
    const hit = await cache.get({
      userId: USER_A,
      tenantRootId: TENANT_ROOT,
      carrierCode: 'yadron-internal',
      serviceCode: null,
      weightKg: 1,
    });
    expect(hit).not.toBeNull();
    expect(hit?.basis).toBe('USER_OVERRIDE');
    expect(hit?.baseRate.amount).toBe(10_000n);
    expect(hit?.finalPrice.amount).toBe(11_500n);
  });

  it('applies a TTL of RATE_CACHE_TTL_SECONDS', async () => {
    const rate = makeRate();
    await cache.set(
      {
        userId: USER_A,
        tenantRootId: TENANT_ROOT,
        carrierCode: 'yadron-internal',
        serviceCode: null,
        weightKg: 1,
      },
      rate,
    );
    const key = cache.entryKey({
      userId: USER_A,
      version: 0,
      carrierCode: 'yadron-internal',
      serviceCode: null,
      weightKg: 1,
    });
    expect(redis.ttls.get(key)).toBe(RATE_CACHE_TTL_SECONDS);
  });
});

describe('RateCacheService invalidation (requirement 9.7)', () => {
  let redis: FakeRedis;
  let cache: RateCacheService;

  beforeEach(() => {
    redis = new FakeRedis();
    cache = new RateCacheService(
      redis as unknown as import('../../../../infra/redis/redis.service').RedisService,
    );
  });

  it('bumpUser shifts the per-user version', async () => {
    const before = await cache.getVersion(USER_A, TENANT_ROOT);
    expect(before).toBe(0);

    await cache.bumpUser(USER_A);

    const after = await cache.getVersion(USER_A, TENANT_ROOT);
    expect(after).toBe(1);
  });

  it('bumpTenant shifts the tenant version for every user in it', async () => {
    const before = await cache.getVersion(USER_A, TENANT_ROOT);
    expect(before).toBe(0);

    await cache.bumpTenant(TENANT_ROOT);

    const after = await cache.getVersion(USER_A, TENANT_ROOT);
    expect(after).toBe(1);
  });

  it('bumpUsers shifts every user in the list', async () => {
    const users = ['u1', 'u2', 'u3'];
    await cache.bumpUsers(users);
    for (const u of users) {
      expect(await cache.getVersion(u, TENANT_ROOT)).toBe(1);
    }
  });

  it('cached entries from the old version are not returned', async () => {
    const rate = makeRate();
    await cache.set(
      {
        userId: USER_A,
        tenantRootId: TENANT_ROOT,
        carrierCode: 'yadron-internal',
        serviceCode: null,
        weightKg: 1,
      },
      rate,
    );
    expect(
      await cache.get({
        userId: USER_A,
        tenantRootId: TENANT_ROOT,
        carrierCode: 'yadron-internal',
        serviceCode: null,
        weightKg: 1,
      }),
    ).not.toBeNull();

    await cache.bumpUser(USER_A);

    const afterBump = await cache.get({
      userId: USER_A,
      tenantRootId: TENANT_ROOT,
      carrierCode: 'yadron-internal',
      serviceCode: null,
      weightKg: 1,
    });
    expect(afterBump).toBeNull();
  });
});

describe('RateCacheService tolerates Redis unavailable (requirement 27.2)', () => {
  let redis: FakeRedis;
  let cache: RateCacheService;

  beforeEach(() => {
    redis = new FakeRedis();
    redis.isReady = false;
    cache = new RateCacheService(
      redis as unknown as import('../../../../infra/redis/redis.service').RedisService,
    );
  });

  it('get returns null without throwing', async () => {
    await expect(
      cache.get({
        userId: USER_A,
        tenantRootId: TENANT_ROOT,
        carrierCode: 'yadron-internal',
        serviceCode: null,
        weightKg: 1,
      }),
    ).resolves.toBeNull();
  });

  it('set + bump* silently no-op', async () => {
    const rate = makeRate();
    await expect(
      cache.set(
        {
          userId: USER_A,
          tenantRootId: TENANT_ROOT,
          carrierCode: 'yadron-internal',
          serviceCode: null,
          weightKg: 1,
        },
        rate,
      ),
    ).resolves.toBeUndefined();

    await expect(cache.bumpUser(USER_A)).resolves.toBeUndefined();
    await expect(cache.bumpTenant(TENANT_ROOT)).resolves.toBeUndefined();
    await expect(cache.bumpUsers(['u1'])).resolves.toBeUndefined();
  });
});
