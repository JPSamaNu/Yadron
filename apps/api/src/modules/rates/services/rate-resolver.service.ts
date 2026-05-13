/**
 * `RateResolverService.resolveEffectiveRate` — the total,
 * deterministic resolver that produces an {@link EffectiveRate}
 * for the caller's `(userId, accountId, carrierCode, serviceCode,
 * baseRate, weightKg)` tuple (task 19.2).
 *
 * Design refs:
 *   - §3.3 — resolution walks USER → GROUP → ACCOUNT ancestors
 *     (nearest-first) → carrier `MarginPolicy` → default pass-
 *     through.
 *   - §1.18 — every arithmetic step stays in `Money` via
 *     {@link applyMargin}.
 *   - §1.15 — lookups go through {@link RateCacheService} with
 *     per-user + per-tenant version bumps on write.
 *
 * Requirement refs:
 *   - 9.1 / 9.1.1–9.1.4 — the override layering.
 *   - 9.2 — resolver is deterministic.
 *   - 9.3 / 9.4 — `finalPrice = baseRate + margin`, same currency.
 *   - 9.6 — ancestor walk is nearest-first, never revisits.
 *   - 9.7 — cache invalidation on writes (delegated to
 *     {@link RateCacheService}; the resolver only reads).
 *
 * The resolver never throws for "no override matched"; it returns
 * a pass-through `EffectiveRate` with `basis = 'ROLE'` and
 * `margin = 0`. Callers that want to detect "fell through to the
 * default" inspect the `basis` field.
 */

import { Injectable } from '@nestjs/common';

import { Money } from '../../../core/money/money';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { AccountService } from '../../accounts';
import { CarrierCatalogService } from '../../carriers';

import {
  applyMargin,
  passthroughMargin,
} from '../domain/apply-margin';
import type {
  EffectiveRate,
  MarginPolicy,
  MarginTier,
} from '../domain/margin-policy-types';
import type {
  RateOverrideBase,
  TierRowShape,
} from '../domain/rate-override-types';
import { MarginPolicyRepository } from '../repositories/margin-policy.repository';
import type { MarginPolicyRow } from '../repositories/margin-policy.repository';
import { RateOverrideRepository } from '../repositories/rate-override.repository';

import { RateCacheService } from './rate-cache.service';

/**
 * Input shape — mirrors the design-doc `RateResolutionContext`
 * plus `weightKg` so TIERED policies can pick a tier without a
 * separate round trip.
 */
export interface ResolveEffectiveRateInput {
  readonly userId: string;
  readonly accountId: string;
  readonly tenantRootId: string;
  readonly carrierCode: string;
  readonly serviceCode: string | null;
  readonly baseRate: Money;
  readonly weightKg: number;
  readonly at?: Date;
}

@Injectable()
export class RateResolverService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly carriers: CarrierCatalogService,
    private readonly marginPolicies: MarginPolicyRepository,
    private readonly overrides: RateOverrideRepository,
    private readonly accounts: AccountService,
    private readonly cache: RateCacheService,
  ) {}

  /**
   * Resolve the effective rate for `input`. Cacheable — a hit in
   * {@link RateCacheService} returns the stored `EffectiveRate`
   * directly; a miss walks the DB and writes back into the
   * cache with a short TTL.
   */
  async resolveEffectiveRate(
    input: ResolveEffectiveRateInput,
  ): Promise<EffectiveRate> {
    const at = input.at ?? new Date();

    // Step 0 — cache hit? `Money.equals` ensures we only trust a
    // hit whose `baseRate` matches the request. Two quotes with
    // the same `(carrier, service, weight)` but different base
    // rates resolve to different margins, so a base-rate-drifted
    // cached hit would be wrong.
    const cached = await this.cache.get({
      userId: input.userId,
      tenantRootId: input.tenantRootId,
      carrierCode: input.carrierCode,
      serviceCode: input.serviceCode,
      weightKg: input.weightKg,
    });
    if (cached !== null && cached.baseRate.equals(input.baseRate)) {
      return cached;
    }

    // Every DB lookup keys off the carrier's catalog id (not the
    // `carrier_code`) so the lookup is a single indexed seek.
    const catalog = await this.carriers.findByCode(input.carrierCode);
    if (catalog === null) {
      // Unknown carrier — the caller is driving this through a
      // registered adapter's `carrierCode`, so this path is a
      // contract violation. Surface a pass-through so the error
      // bubbles up through the missing-quote-row path rather
      // than as a 5xx from this service.
      return passthroughMargin(input.baseRate);
    }

    // Step 1 — user-level override.
    const userOverride = await this.overrides.findActiveUserOverride(
      input.userId,
      catalog.id,
      input.serviceCode,
      at,
    );
    if (userOverride !== null) {
      const rate = applyMargin(
        input.baseRate,
        rowToPolicy(userOverride, input.baseRate),
        input.weightKg,
        'USER_OVERRIDE',
      );
      await this.storeInCache(input, rate);
      return rate;
    }

    // Step 2 — group-level override via any group the user
    // belongs to.
    const groupIds = await this.findUserGroupIds(input.userId);
    const groupOverride = await this.overrides.findActiveGroupOverride(
      groupIds,
      catalog.id,
      input.serviceCode,
      at,
    );
    if (groupOverride !== null) {
      const rate = applyMargin(
        input.baseRate,
        rowToPolicy(groupOverride, input.baseRate),
        input.weightKg,
        'GROUP_OVERRIDE',
      );
      await this.storeInCache(input, rate);
      return rate;
    }

    // Step 3 — account ancestor walk (nearest-first).
    const ancestors = await this.accounts.ancestorsOf(input.accountId);
    const ancestorIds = ancestors.map((a) => a.id);
    const accountOverride = await this.overrides.findActiveAccountOverride(
      ancestorIds,
      catalog.id,
      input.serviceCode,
      at,
    );
    if (accountOverride !== null) {
      const rate = applyMargin(
        input.baseRate,
        rowToPolicy(accountOverride, input.baseRate),
        input.weightKg,
        'ACCOUNT_OVERRIDE',
      );
      await this.storeInCache(input, rate);
      return rate;
    }

    // Step 4 — carrier-level `MarginPolicy`.
    const policyRow = await this.marginPolicies.findActiveAt(catalog.id, at);
    if (policyRow !== null) {
      const rate = applyMargin(
        input.baseRate,
        policyRowToPolicy(policyRow, input.baseRate),
        input.weightKg,
        'POLICY_DEFAULT',
      );
      await this.storeInCache(input, rate);
      return rate;
    }

    // Step 5 — default: no margin.
    const rate = passthroughMargin(input.baseRate);
    await this.storeInCache(input, rate);
    return rate;
  }

  /**
   * Fetch every `userGroupId` the user belongs to. Kept inline
   * (rather than routed through `UsersModule`) so the resolver
   * stays a zero-dependency pure-read path; the `user_group_member`
   * table is append-only and requires no tenant scoping at this
   * stage (the repository scoping happens through the principal
   * when the caller reaches the resolver).
   */
  private async findUserGroupIds(userId: string): Promise<readonly string[]> {
    const rows = await this.prisma.userGroupMember.findMany({
      where: { userId },
      select: { userGroupId: true },
    });
    return rows.map((r) => r.userGroupId);
  }

  /** Write a resolved rate into the cache, best-effort. */
  private async storeInCache(
    input: ResolveEffectiveRateInput,
    rate: EffectiveRate,
  ): Promise<void> {
    await this.cache.set(
      {
        userId: input.userId,
        tenantRootId: input.tenantRootId,
        carrierCode: input.carrierCode,
        serviceCode: input.serviceCode,
        weightKg: input.weightKg,
      },
      rate,
    );
  }
}

/**
 * Project a persisted override row into the runtime
 * {@link MarginPolicy} value the `applyMargin` helper consumes.
 * Uses `baseRate.scale` / `baseRate.currency` as the default for
 * FLAT / TIERED amounts when the row omits an explicit currency
 * (older rows seeded with the carrier's currency).
 */
function rowToPolicy(row: RateOverrideBase, baseRate: Money): MarginPolicy {
  switch (row.kind) {
    case 'PERCENT':
      return {
        kind: 'PERCENT',
        percent: row.percent !== null ? Number(row.percent) : 0,
      };
    case 'FLAT': {
      const amount = parseMoneyField(
        row.flatAmount,
        row.flatCurrency,
        baseRate,
      );
      return { kind: 'FLAT', amount };
    }
    case 'TIERED':
      return { kind: 'TIERED', tiers: parseTiers(row.tiers, baseRate) };
  }
}

function policyRowToPolicy(
  row: MarginPolicyRow,
  baseRate: Money,
): MarginPolicy {
  switch (row.kind) {
    case 'PERCENT':
      return {
        kind: 'PERCENT',
        percent: row.percent !== null ? Number(row.percent) : 0,
      };
    case 'FLAT': {
      const amount = parseMoneyField(
        row.flatAmount,
        row.flatCurrency,
        baseRate,
      );
      return { kind: 'FLAT', amount };
    }
    case 'TIERED':
      return { kind: 'TIERED', tiers: parseTiers(row.tiers, baseRate) };
  }
}

/**
 * Parse a `(decimalString, currency)` pair into a `Money`. The
 * string is the `Decimal` column's `toString()` output — e.g.
 * `"15.0000"` — scaled into minor units via `baseRate.scale` so
 * the result lands in the same precision as the base rate.
 */
function parseMoneyField(
  amount: string | null,
  currency: string | null,
  baseRate: Money,
): Money {
  if (amount === null) return Money.of(0n, baseRate.currency, baseRate.scale);
  const c = currency ?? baseRate.currency;
  const scale = baseRate.scale;
  return Money.of(
    decimalStringToMinor(amount, scale),
    c,
    scale,
  );
}

function parseTiers(
  raw: readonly TierRowShape[] | null,
  baseRate: Money,
): readonly MarginTier[] {
  if (raw === null || raw.length === 0) return [];
  const scale = baseRate.scale;
  // Tiers are stored with weightMaxKg ascending at write time.
  // Re-sort defensively so the resolver's first-match pick is
  // always correct even if a row was hand-edited.
  const sorted = [...raw].sort((a, b) => a.weightMaxKg - b.weightMaxKg);
  return sorted.map((t) => ({
    weightMaxKg: t.weightMaxKg,
    amount: Money.of(decimalStringToMinor(t.amount, scale), t.currency, scale),
  }));
}

/**
 * Convert a decimal string (`"15.0000"`, `"12.3"`, `"0"`) into a
 * `bigint` of minor units at the given `scale`. Defensive — the
 * service-layer DTO validates input scale, but this helper is
 * also hit by resolver reads that round-trip through Prisma's
 * `Decimal#toString()`.
 */
function decimalStringToMinor(value: string, scale: number): bigint {
  const trimmed = value.trim();
  const negative = trimmed.startsWith('-');
  const body = negative ? trimmed.slice(1) : trimmed;
  const [whole = '0', fraction = ''] = body.split('.');
  // Pad / truncate the fraction to `scale` digits.
  const truncated = fraction.slice(0, scale).padEnd(scale, '0');
  const digits = `${whole}${truncated}`.replace(/^0+(?=\d)/, '');
  const magnitude = BigInt(digits === '' ? '0' : digits);
  return negative ? -magnitude : magnitude;
}
