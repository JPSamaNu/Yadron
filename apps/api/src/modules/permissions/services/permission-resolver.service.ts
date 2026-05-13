/**
 * `PermissionResolverService` — orchestrator that composes the pure
 * {@link resolvePermission} function with the Redis cache (task 9.5)
 * and the Prisma materialiser (task 9.5 helper).
 *
 * Design refs:
 *   - §3.4 — "cache hit + matching permVersion → skip DB; miss /
 *     stale → materialise + write back".
 *   - §1.9 — the resolver is the single authorization authority; every
 *     call site (guard, service-layer `assert`) funnels through here.
 *
 * Requirement refs:
 *   - 5.3 / 5.3.1–5.3.5 — delegates to the pure function so the
 *     decision order remains in one place.
 *   - 5.6 — `permVersion` is validated against the DB on every read;
 *     a stale cached entry is silently re-materialised.
 *   - 5.11 — cached snapshots never outlive the documented TTL
 *     ({@link DEFAULT_CACHE_TTL_SECONDS}); callers can tighten per
 *     call but cannot widen beyond one hour.
 *
 * Freshness strategy — split snapshot + version check:
 *   1. Read `User.permVersion` + `User.disabledAt` from Prisma (one
 *      indexed lookup, ~microseconds on an Upstash-adjacent pod).
 *   2. Read the cached materialised state from Redis.
 *   3. If the cached `permVersion` matches and the cached state has
 *      the same `disabledAt` as the fresh lookup, use the cached
 *      payload — no additional DB work.
 *   4. Otherwise, materialise from Prisma, write back with TTL, and
 *      answer from the fresh payload.
 *
 * The split is important: `permVersion` is the authoritative
 * invalidation signal (bumped atomically on every write that affects
 * the user's permissions), but reading it is cheaper than reading the
 * full grant/override join. Pinning every resolution to a fresh
 * `permVersion` means stale cache entries never leak past the first
 * request after a permission edit.
 */

import { Inject, Injectable } from '@nestjs/common';

import { CLOCK, type Clock } from '../../../core/clock/clock';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import type { PermissionCode } from '../domain/permission-catalog';
import {
  resolvePermission,
  type PermissionDecision,
  type ResolverUser,
} from '../domain/permission-resolver';

import {
  PermissionCacheService,
  type CachedPermissionState,
} from './permission-cache.service';
import {
  PermissionMaterializerService,
  type MaterializedPermissionState,
} from './permission-materializer.service';

/**
 * Default TTL for cached permission state. Requirement 5.11 caps this
 * at 1 h; we deliberately use 5 min as the floor so a bumped
 * `permVersion` invalidates every pod almost immediately while still
 * amortising the Prisma cost across dozens of requests per user per
 * minute. Callers that need a tighter window may pass a custom TTL
 * via `resolve`'s second argument — widening past the one-hour ceiling
 * is rejected to keep the requirement machine-checkable.
 */
export const DEFAULT_CACHE_TTL_SECONDS = 300;

/** Absolute ceiling from requirement 5.11 — one hour in seconds. */
export const MAX_CACHE_TTL_SECONDS = 3600;

/**
 * Minimum surface the resolver pulls from Prisma on the freshness
 * check. Kept distinct from `AuthUserRow` (auth module) so the two
 * evolutions stay decoupled.
 */
interface PermVersionProbe {
  readonly accountId: string;
  readonly permVersion: number;
  readonly disabledAt: Date | null;
}

@Injectable()
export class PermissionResolverService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: PermissionCacheService,
    private readonly materializer: PermissionMaterializerService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * Resolve the effective decision for `(userId, permissionCode)`.
   *
   * Returns `null` when the user no longer exists — the guard uses
   * that to clear cookies + respond 401 rather than a bare 403 (a
   * deleted user should re-authenticate, not see a permission error).
   */
  async resolve(
    userId: string,
    permissionCode: PermissionCode,
    ttlSeconds: number = DEFAULT_CACHE_TTL_SECONDS,
  ): Promise<PermissionDecision | null> {
    const effectiveTtl = Math.min(
      Math.max(ttlSeconds, 1),
      MAX_CACHE_TTL_SECONDS,
    );

    const probe = await this.loadProbe(userId);
    if (probe === null) return null;

    const now = this.clock.now();
    const state = await this.loadState(userId, probe, now, effectiveTtl);

    const user: ResolverUser = {
      id: userId,
      accountId: probe.accountId,
      disabledAt: probe.disabledAt,
    };

    return resolvePermission({
      user,
      permissionCode,
      roleGrants: state.roleGrants,
      userOverrides: state.userOverrides,
      now,
    });
  }

  // ------------------------------------------------------------------
  // Internal helpers
  // ------------------------------------------------------------------

  /**
   * Fetch just the fields required to validate cache freshness.
   * Separating this read from the full materialisation keeps the hot
   * path lean — a cache hit on a stable user costs exactly one
   * indexed PK lookup before the Redis fetch.
   */
  private async loadProbe(userId: string): Promise<PermVersionProbe | null> {
    const row = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        accountId: true,
        permVersion: true,
        disabledAt: true,
      },
    });
    return row;
  }

  /**
   * Return a state object suitable for the pure resolver, preferring
   * the cache when it is still fresh relative to `probe`.
   */
  private async loadState(
    userId: string,
    probe: PermVersionProbe,
    now: Date,
    ttlSeconds: number,
  ): Promise<CachedPermissionState | MaterializedPermissionState> {
    const cached = await this.cache.read(userId);

    if (
      cached !== null &&
      cached.permVersion === probe.permVersion &&
      this.datesEqual(cached.disabledAt, probe.disabledAt)
    ) {
      return cached;
    }

    // Cache miss or stale — materialise, write through, answer fresh.
    const materialised = await this.materializer.loadForUser(userId, now);

    const snapshot: CachedPermissionState = {
      permVersion: materialised.permVersion,
      disabledAt: materialised.user.disabledAt,
      roleGrants: materialised.roleGrants,
      userOverrides: materialised.userOverrides,
    };
    await this.cache.write(userId, snapshot, ttlSeconds);

    return materialised;
  }

  /**
   * Structural equality for nullable dates. `Date` identity is not
   * stable across JSON round trips, so we compare epoch millis.
   */
  private datesEqual(a: Date | null, b: Date | null): boolean {
    if (a === null && b === null) return true;
    if (a === null || b === null) return false;
    return a.getTime() === b.getTime();
  }
}
