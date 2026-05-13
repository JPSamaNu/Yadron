/**
 * `PermissionCacheService` — Redis-backed cache for the materialized
 * permission state of a single user (task 9.5).
 *
 * Design refs:
 *   - §1.15 — Redis is the cross-process cache tier; permission
 *     resolution is one of its documented consumers.
 *   - §3.4 — the resolver reads the cache first, falls back to Prisma
 *     on a miss, and writes the result back with a ≤ 1 h TTL.
 *
 * Requirement refs:
 *   - 5.6 — `permVersion` is the freshness anchor for authorization
 *     state. The resolver (task 9.6 orchestration) validates the cached
 *     version against the DB on every read.
 *   - 5.11 — cached decisions never outlive the TTL window; the task
 *     pins the upper bound at one hour and the resolver passes a
 *     tighter 5-minute budget by default.
 *
 * Cache key format: `yadron:perm:user:<userId>`. The per-user
 * materialization is the right granularity here because `permVersion`
 * is a per-user counter — bumping it on role/override edits
 * invalidates exactly the affected user without a cache-wide flush
 * and without racing against in-flight readers. Callers that need the
 * resolved decision for a single code can memoize locally; this
 * service keeps the wire contract simple.
 *
 * Wire format: the cached value is a JSON envelope carrying
 *   - `permVersion` — number, matched against `User.permVersion` by
 *     the resolver to detect stale cache entries.
 *   - `disabledAt`  — ISO-8601 string or `null`; reconstituted as a
 *     `Date` by `read()` so downstream code can compare directly.
 *   - `roleGrants`  — array of `{ permissionCode, dataScope, isDangerous }`
 *     mirroring {@link ResolverRoleGrant}.
 *   - `userOverrides` — array of
 *     `{ permissionCode, effect, dataScope, expiresAt }` mirroring
 *     {@link ResolverUserOverride}; `expiresAt` is serialized as an
 *     ISO string (`null` means "never expires").
 *
 * The service is defensive around Redis availability: when
 * `RedisService.isReady` is `false` (degraded Upstash, dev without
 * `REDIS_URL`), every op becomes a no-op so the resolver can fall
 * through to a direct DB materialization. Requirement 25.3 keeps the
 * API serving `/healthz` in that mode; this service follows the same
 * principle.
 */

import { Injectable } from '@nestjs/common';

import { RedisService } from '../../../infra/redis/redis.service';
import type {
  PermissionEffect,
  ResolverRoleGrant,
  ResolverUserOverride,
} from '../domain/permission-resolver';
import type {
  DataScope,
  PermissionCode,
} from '../domain/permission-catalog';

/**
 * In-memory (post-revival) cached state. `disabledAt` and override
 * `expiresAt` are already `Date | null` — callers do not re-parse.
 */
export interface CachedPermissionState {
  readonly permVersion: number;
  readonly disabledAt: Date | null;
  readonly roleGrants: readonly ResolverRoleGrant[];
  readonly userOverrides: readonly ResolverUserOverride[];
}

/**
 * Wire format actually serialized into Redis. Dates are ISO-8601
 * strings so the JSON round-trip is stable across the ioredis
 * boundary. Not exported — callers always interact with the
 * `CachedPermissionState` type.
 */
interface CachedPermissionStateWire {
  readonly permVersion: number;
  readonly disabledAt: string | null;
  readonly roleGrants: readonly {
    readonly permissionCode: PermissionCode;
    readonly dataScope: DataScope | null;
    readonly isDangerous: boolean;
  }[];
  readonly userOverrides: readonly {
    readonly permissionCode: PermissionCode;
    readonly effect: PermissionEffect;
    readonly dataScope: DataScope | null;
    readonly expiresAt: string | null;
  }[];
}

/**
 * Prefix used by every key this service emits. Kept as a constant so
 * operator tooling (`redis-cli KEYS yadron:perm:user:*`) and the
 * invalidation helpers in downstream tasks reference a single string.
 */
export const PERMISSION_CACHE_KEY_PREFIX = 'yadron:perm:user:';

@Injectable()
export class PermissionCacheService {
  constructor(private readonly redis: RedisService) {}

  /**
   * Build the canonical cache key for a user. Exposed (not exported)
   * for `invalidate` / `write` so the prefix stays in one place.
   */
  private keyFor(userId: string): string {
    return `${PERMISSION_CACHE_KEY_PREFIX}${userId}`;
  }

  /**
   * Read the cached state for `userId`. Returns `null` when:
   *   - Redis is unreachable / unconfigured (degraded mode).
   *   - No entry exists for the key.
   *   - The stored JSON is corrupt — defensive guard against a
   *     hand-edited key or a stale wire format from a previous
   *     version.
   *
   * The resolver treats every `null` the same way (fall through to
   * materialization), so lumping these cases together keeps the
   * caller simple.
   */
  async read(userId: string): Promise<CachedPermissionState | null> {
    if (!this.redis.isReady) return null;

    const raw = await this.redis.get(this.keyFor(userId));
    if (raw === null) return null;

    let parsed: CachedPermissionStateWire;
    try {
      parsed = JSON.parse(raw) as CachedPermissionStateWire;
    } catch {
      return null;
    }

    return this.reviveFromWire(parsed);
  }

  /**
   * Write the materialized state for `userId` with an explicit TTL
   * (seconds). Redis emits `SET key value EX ttl` atomically so the
   * TTL is applied in the same round trip — no race window where an
   * entry exists without an expiry.
   *
   * Silent no-op when Redis is unavailable; the resolver treats the
   * miss as "regenerate on the next read" and we avoid paging on
   * transient Upstash outages.
   */
  async write(
    userId: string,
    state: CachedPermissionState,
    ttlSeconds: number,
  ): Promise<void> {
    if (!this.redis.isReady) return;

    const wire = this.toWire(state);
    await this.redis.set(
      this.keyFor(userId),
      JSON.stringify(wire),
      ttlSeconds,
    );
  }

  /**
   * Drop the cached state for `userId`. Used when a caller has
   * out-of-band knowledge that the state is stale (e.g. explicit
   * account disable or permission override write in Phase 2). The
   * resolver also handles staleness via `permVersion` comparison —
   * this is a belt-and-suspenders hatch for callers that prefer
   * eager eviction.
   */
  async invalidate(userId: string): Promise<void> {
    if (!this.redis.isReady) return;
    await this.redis.del(this.keyFor(userId));
  }

  // ------------------------------------------------------------------
  // Wire ⇄ in-memory conversion
  // ------------------------------------------------------------------

  private toWire(state: CachedPermissionState): CachedPermissionStateWire {
    return {
      permVersion: state.permVersion,
      disabledAt:
        state.disabledAt === null ? null : state.disabledAt.toISOString(),
      roleGrants: state.roleGrants.map((g) => ({
        permissionCode: g.permissionCode,
        dataScope: g.dataScope,
        isDangerous: g.isDangerous,
      })),
      userOverrides: state.userOverrides.map((o) => ({
        permissionCode: o.permissionCode,
        effect: o.effect,
        dataScope: o.dataScope,
        expiresAt:
          o.expiresAt === null ? null : o.expiresAt.toISOString(),
      })),
    };
  }

  private reviveFromWire(
    wire: CachedPermissionStateWire,
  ): CachedPermissionState {
    const roleGrants: ResolverRoleGrant[] = wire.roleGrants.map((g) => ({
      permissionCode: g.permissionCode,
      dataScope: g.dataScope,
      isDangerous: g.isDangerous,
    }));
    const userOverrides: ResolverUserOverride[] = wire.userOverrides.map(
      (o) => ({
        permissionCode: o.permissionCode,
        effect: o.effect,
        dataScope: o.dataScope,
        expiresAt:
          o.expiresAt === null ? null : new Date(o.expiresAt),
      }),
    );
    return {
      permVersion: wire.permVersion,
      disabledAt:
        wire.disabledAt === null ? null : new Date(wire.disabledAt),
      roleGrants,
      userOverrides,
    };
  }
}
