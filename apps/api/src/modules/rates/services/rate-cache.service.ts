/**
 * `RateCacheService` — Redis-backed cache for resolved
 * `EffectiveRate` values, with per-user versioning so writes to
 * overrides / policies / rate cards invalidate stale entries on
 * the next request (task 19.4).
 *
 * Design refs:
 *   - §1.15 — Redis is the cross-process cache tier; the
 *     permission resolver uses the same `v<N>` bump-on-write
 *     invalidation pattern for `perm:<userId>:v<N>:<code>`.
 *   - §3.3 — cache keys live under
 *     `rate:<userId>:v<version>:<carrier>:<service>:<weightBracket>`
 *     so a version bump naturally ages out every stale key without
 *     an explicit delete sweep.
 *
 * Requirement refs:
 *   - 9.7 — rate-card / policy / user / group / account override
 *     edits invalidate affected users' cache on the next request.
 *   - 27.2 — the service tolerates Redis being unavailable: cache
 *     misses fall back to the authoritative DB path instead of
 *     failing the caller (Redis health is tracked by
 *     `/healthz/redis` separately).
 *
 * Invalidation policy:
 *   - `bumpUser(userId)` — bumps ONE user's version. Used when an
 *     override targeting that specific user changes.
 *   - `bumpGroupMembers(userIds)` — bumps every user in the list.
 *     Used when a group-level override changes; the service layer
 *     resolves group membership before calling this.
 *   - `bumpTenant(tenantRootId)` — bumps a tenant-wide marker that
 *     the cache key prepends to every user entry. Used when a
 *     rate card, margin policy, or account-level override is
 *     edited because the blast radius is hard to narrow without
 *     walking the hierarchy — a one-key bump is cheap and
 *     correct.
 *
 * Cache entries carry a short TTL (60s) so stale entries age out
 * naturally even if a `bump*` call is lost — design §1.15 allows
 * the cache to be best-effort.
 */

import { Injectable, Logger } from '@nestjs/common';

import { Money } from '../../../core/money/money';
import { RedisService } from '../../../infra/redis/redis.service';

import type { EffectiveRate } from '../domain/margin-policy-types';

/**
 * Cache-entry TTL in seconds. Balance between cache hit rate and
 * cleanup guarantee under dropped invalidation events.
 */
export const RATE_CACHE_TTL_SECONDS = 60;

/** Prefix for cache keys so ops can inspect + clear at a glance. */
export const RATE_CACHE_KEY_PREFIX = 'rate:';

/**
 * Serialisable wire shape for `EffectiveRate`. `Money` values are
 * captured as `{ amount: bigint, currency, scale }` trios so
 * deserialisation round-trips without float drift.
 */
interface SerializedRate {
  readonly basis: string;
  readonly baseRate: { amount: string; currency: string; scale: number };
  readonly margin: { amount: string; currency: string; scale: number };
  readonly finalPrice: { amount: string; currency: string; scale: number };
}

function serialize(rate: EffectiveRate): SerializedRate {
  return {
    basis: rate.basis,
    baseRate: {
      amount: rate.baseRate.amount.toString(),
      currency: rate.baseRate.currency,
      scale: rate.baseRate.scale,
    },
    margin: {
      amount: rate.margin.amount.toString(),
      currency: rate.margin.currency,
      scale: rate.margin.scale,
    },
    finalPrice: {
      amount: rate.finalPrice.amount.toString(),
      currency: rate.finalPrice.currency,
      scale: rate.finalPrice.scale,
    },
  };
}

function deserialize(raw: string): EffectiveRate | null {
  try {
    const parsed = JSON.parse(raw) as SerializedRate;
    return {
      basis: parsed.basis as EffectiveRate['basis'],
      baseRate: Money.of(
        BigInt(parsed.baseRate.amount),
        parsed.baseRate.currency,
        parsed.baseRate.scale,
      ),
      margin: Money.of(
        BigInt(parsed.margin.amount),
        parsed.margin.currency,
        parsed.margin.scale,
      ),
      finalPrice: Money.of(
        BigInt(parsed.finalPrice.amount),
        parsed.finalPrice.currency,
        parsed.finalPrice.scale,
      ),
    };
  } catch {
    return null;
  }
}

/**
 * Bracket a raw weight into a coarse key fragment so "nearby"
 * weights share a cache slot without surprising correctness. The
 * brackets mirror the canonical rate-card brackets (0.1 / 1 / 5 /
 * 10 / 25 kg) — anything heavier falls into a `>25kg` bucket.
 *
 * Important: the cache MUST only deliver a hit when the resolved
 * rate for the bracketed weight would be *identical* to the
 * rate for the exact weight. Since rate rows and TIERED margin
 * tiers are defined over the same bracket grid, this holds — two
 * weights inside the same bracket resolve identically.
 */
export function weightBracketKey(weightKg: number): string {
  if (weightKg <= 0.1) return '0.1';
  if (weightKg <= 1) return '1';
  if (weightKg <= 5) return '5';
  if (weightKg <= 10) return '10';
  if (weightKg <= 25) return '25';
  return 'gt25';
}

@Injectable()
export class RateCacheService {
  private readonly logger = new Logger(RateCacheService.name);

  constructor(private readonly redis: RedisService) {}

  // ---- Versioning --------------------------------------------------------

  /**
   * Read the current cache-version numbers for `userId` /
   * `tenantRootId` so a cache lookup can compose the version-
   * bearing key. Missing keys default to `0`.
   */
  async getVersion(userId: string, tenantRootId: string): Promise<number> {
    if (!this.redis.isReady) return 0;
    try {
      const [userRaw, tenantRaw] = await this.redis.mget(
        this.userVersionKey(userId),
        this.tenantVersionKey(tenantRootId),
      );
      const userV = parsePositiveInt(userRaw);
      const tenantV = parsePositiveInt(tenantRaw);
      // Compose into a single version so the consuming key only
      // needs one `v<N>` segment. Addition is fine — collisions
      // between (user=1, tenant=0) and (user=0, tenant=1) are
      // harmless because a bump of either produces a different
      // version than the previous read.
      return userV + tenantV;
    } catch (err) {
      this.logger.warn(
        `RateCacheService.getVersion failed; treating as miss: ${(err as Error).message}`,
      );
      return 0;
    }
  }

  /** Bump the per-user version. Used on user-level override edits. */
  async bumpUser(userId: string): Promise<void> {
    if (!this.redis.isReady) return;
    try {
      await this.redis.incr(this.userVersionKey(userId));
    } catch (err) {
      this.logger.warn(
        `RateCacheService.bumpUser(${userId}) failed: ${(err as Error).message}`,
      );
    }
  }

  /**
   * Bump every user id in the list. Used on group-level override
   * edits (the service layer resolves group membership before
   * calling).
   */
  async bumpUsers(userIds: readonly string[]): Promise<void> {
    if (!this.redis.isReady || userIds.length === 0) return;
    try {
      const pipeline = this.redis.pipeline();
      for (const id of userIds) {
        pipeline.incr(this.userVersionKey(id));
      }
      await pipeline.exec();
    } catch (err) {
      this.logger.warn(
        `RateCacheService.bumpUsers failed: ${(err as Error).message}`,
      );
    }
  }

  /**
   * Bump the tenant-wide marker. Used on rate card / margin policy
   * / account-level override edits — the blast radius is hard to
   * narrow, so we spend a single INCR instead of walking the
   * hierarchy.
   */
  async bumpTenant(tenantRootId: string): Promise<void> {
    if (!this.redis.isReady) return;
    try {
      await this.redis.incr(this.tenantVersionKey(tenantRootId));
    } catch (err) {
      this.logger.warn(
        `RateCacheService.bumpTenant(${tenantRootId}) failed: ${(err as Error).message}`,
      );
    }
  }

  // ---- Hit / miss / set --------------------------------------------------

  /**
   * Attempt to retrieve a cached rate. Returns `null` on miss,
   * Redis unavailability, or deserialisation failure — the caller
   * always has the DB path to fall back on.
   */
  async get(args: {
    userId: string;
    tenantRootId: string;
    carrierCode: string;
    serviceCode: string | null;
    weightKg: number;
  }): Promise<EffectiveRate | null> {
    if (!this.redis.isReady) return null;
    try {
      const version = await this.getVersion(args.userId, args.tenantRootId);
      const key = this.entryKey({ ...args, version });
      const raw = await this.redis.get(key);
      if (raw === null) return null;
      return deserialize(raw);
    } catch (err) {
      this.logger.warn(
        `RateCacheService.get failed; treating as miss: ${(err as Error).message}`,
      );
      return null;
    }
  }

  /** Store a resolved rate with the standard TTL. */
  async set(
    args: {
      userId: string;
      tenantRootId: string;
      carrierCode: string;
      serviceCode: string | null;
      weightKg: number;
    },
    rate: EffectiveRate,
  ): Promise<void> {
    if (!this.redis.isReady) return;
    try {
      const version = await this.getVersion(args.userId, args.tenantRootId);
      const key = this.entryKey({ ...args, version });
      await this.redis.set(
        key,
        JSON.stringify(serialize(rate)),
        RATE_CACHE_TTL_SECONDS,
      );
    } catch (err) {
      this.logger.warn(
        `RateCacheService.set failed; caching disabled for this request: ${(err as Error).message}`,
      );
    }
  }

  // ---- Key composers -----------------------------------------------------

  entryKey(args: {
    userId: string;
    version: number;
    carrierCode: string;
    serviceCode: string | null;
    weightKg: number;
  }): string {
    const service = args.serviceCode ?? '*';
    const bracket = weightBracketKey(args.weightKg);
    return `${RATE_CACHE_KEY_PREFIX}${args.userId}:v${args.version}:${args.carrierCode}:${service}:${bracket}`;
  }

  userVersionKey(userId: string): string {
    return `${RATE_CACHE_KEY_PREFIX}ver:user:${userId}`;
  }

  tenantVersionKey(tenantRootId: string): string {
    return `${RATE_CACHE_KEY_PREFIX}ver:tenant:${tenantRootId}`;
  }
}

function parsePositiveInt(raw: string | null | undefined): number {
  if (raw === null || raw === undefined) return 0;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}
