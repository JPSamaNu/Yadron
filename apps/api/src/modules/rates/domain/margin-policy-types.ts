/**
 * Domain types for margin policies + resolved effective rates
 * (task 19.1 / 19.2 / 19.3).
 *
 * Design refs:
 *   - §3.3 — `resolveEffectiveRate` returns an `EffectiveRate` that
 *     captures the base rate, the applied margin, the final price,
 *     and the `basis` discriminator identifying which override
 *     layer produced the result.
 *   - §1.18 — margin arithmetic stays in `Money` space; tier
 *     amounts and flat amounts are `Money` value objects, percent
 *     margins are rational factors multiplied through
 *     `Money.mul({ numerator, denominator })`.
 *
 * Requirement refs:
 *   - 9.3 — `finalPrice = baseRate + marginAmount` in a single
 *     currency.
 *   - 9.4 — margin arithmetic is Money-safe (no floats).
 *   - 9.5 — `percent >= 0` ∧ `flatAmount >= 0` ⇒ `finalPrice >=
 *     baseRate` — enforced in the DTO layer + PBT in 19.8.
 *   - 15.6 — `PERCENT` / `FLAT` / `TIERED` formulas.
 *
 * Value-object layout — keep the shape framework-agnostic so the
 * service / repository layers convert at their edges. The DB form
 * uses discriminated columns (`kind` + `percent | flatAmount |
 * tiers`); the runtime form uses a single discriminated union
 * because `applyMargin` never needs the per-row metadata.
 */

import type { Money } from '../../../core/money/money';

/**
 * Margin-policy discriminant. Matches the
 * {@link MarginPolicyKind} enum seeded by the migration.
 */
export type MarginPolicyKind = 'PERCENT' | 'FLAT' | 'TIERED';

/**
 * One row in a tiered-by-weight policy. `weightMaxKg` is the
 * upper bound of the tier (inclusive); the resolver picks the
 * first tier whose bound is `>= weightKg`. A tier whose bound is
 * `Infinity` acts as the catch-all.
 */
export interface MarginTier {
  readonly weightMaxKg: number;
  readonly amount: Money;
}

/**
 * Margin policy value object used by {@link applyMargin}. One of
 * three shapes, discriminated by `kind`.
 *
 * - `PERCENT` adds `baseRate * percent / 100` to the base rate;
 *   `percent` is a whole-number-ish value (`15` = 15%). Fractional
 *   percents survive because we multiply through a
 *   `Money.mul(rational)` that normalises to a `Rational
 *   { numerator, denominator }` pair.
 * - `FLAT` adds a fixed `amount` in the same currency as the base
 *   rate.
 * - `TIERED` picks the first tier whose `weightMaxKg >= weightKg`
 *   and adds `tier.amount` (same-currency as the base rate).
 */
export type MarginPolicy =
  | { readonly kind: 'PERCENT'; readonly percent: number }
  | { readonly kind: 'FLAT'; readonly amount: Money }
  | { readonly kind: 'TIERED'; readonly tiers: readonly MarginTier[] };

/**
 * Discriminant the resolver stamps onto every {@link EffectiveRate}
 * so callers (quoting, audit log, backoffice viewer) can answer
 * "where did this price come from?" without replaying the walk.
 *
 * Ordering (most specific to most generic):
 *   1. `USER_OVERRIDE`    — direct {@link UserRateOverride} match.
 *   2. `GROUP_OVERRIDE`   — {@link GroupRateOverride} via group membership.
 *   3. `ACCOUNT_OVERRIDE` — {@link AccountRateOverride} walking ltree.
 *   4. `POLICY_DEFAULT`   — carrier-level {@link MarginPolicy}.
 *   5. `ROLE`             — kept as a no-margin pass-through when
 *                           nothing else matches. The name mirrors
 *                           the "role" term in the design doc table
 *                           §3.3; the row itself carries `margin =
 *                           0`.
 */
export type EffectiveRateBasis =
  | 'USER_OVERRIDE'
  | 'GROUP_OVERRIDE'
  | 'ACCOUNT_OVERRIDE'
  | 'POLICY_DEFAULT'
  | 'ROLE';

/**
 * Resolved effective rate. Output of
 * {@link RateResolverService.resolveEffectiveRate}.
 */
export interface EffectiveRate {
  readonly basis: EffectiveRateBasis;
  readonly baseRate: Money;
  readonly margin: Money;
  readonly finalPrice: Money;
}
