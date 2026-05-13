/**
 * `applyMargin` — Money-safe arithmetic for `MarginPolicy` ↔
 * `baseRate` (task 19.3).
 *
 * Design refs:
 *   - §1.18 — arithmetic stays in `bigint` minor units. No
 *     intermediate floats, no `Number` multiplication.
 *   - §3.3 — given a `MarginPolicy` and a base rate, produce a
 *     final price plus the signed margin delta.
 *
 * Requirement refs:
 *   - 9.3 — `finalPrice = baseRate + marginAmount`.
 *   - 9.4 — every operation goes through `Money.add` /
 *     `Money.mul`; mixed currencies are rejected with
 *     {@link MixedCurrencyError}.
 *   - 9.5 — `percent >= 0` ∧ `flatAmount >= 0` ⇒ `margin >= 0`
 *     and therefore `finalPrice >= baseRate`.
 *   - 9.8 — currency handling is exact; FX belongs to a separate
 *     helper, not this function.
 *
 * `applyMargin` is pure: same inputs → same outputs, no I/O, no
 * hidden singletons. That keeps the PBT harness trivial and
 * lets the resolver call it without a transaction wrapper.
 */

import { Money, MixedCurrencyError } from '../../../core/money/money';

import type {
  EffectiveRate,
  EffectiveRateBasis,
  MarginPolicy,
} from './margin-policy-types';

/**
 * Thrown when a `TIERED` policy has no tier whose `weightMaxKg`
 * covers `weightKg`. Surfaced to the caller so the resolver can
 * fall back to a different basis (e.g. parent-account override,
 * default pass-through) rather than silently charge `baseRate`.
 */
export class TierNotFoundError extends Error {
  constructor(public readonly weightKg: number) {
    super(
      `No tier covers weight ${weightKg}kg. Add a catch-all tier with weightMaxKg: Infinity.`,
    );
    this.name = 'TierNotFoundError';
  }
}

/**
 * Thrown when a `TIERED` policy carries an empty `tiers[]`. The
 * DTO layer validates this at write time — the runtime error is
 * the defense-in-depth backstop against bypassed validation.
 */
export class EmptyTiersError extends Error {
  constructor() {
    super('TIERED margin policy must carry at least one tier.');
    this.name = 'EmptyTiersError';
  }
}

/**
 * Apply `policy` to `baseRate` at `weightKg` and return the
 * resolved `EffectiveRate`. `basis` is stamped through so callers
 * can build the output without re-stating it.
 *
 * Behaviour:
 *   - `PERCENT`: `margin = baseRate * percent / 100`. Exact via
 *     `Money.mul({ numerator, denominator })`; the internal
 *     normalisation of `percent` to a `(numerator, denominator)`
 *     pair keeps fractional percents exact.
 *   - `FLAT`: `margin = policy.amount`. Rejects mixed currencies
 *     (requirement 9.8).
 *   - `TIERED`: picks the first tier whose `weightMaxKg >=
 *     weightKg`. `margin = tier.amount`; same currency rejection
 *     applies.
 */
export function applyMargin(
  baseRate: Money,
  policy: MarginPolicy,
  weightKg: number,
  basis: EffectiveRateBasis,
): EffectiveRate {
  const margin = computeMargin(baseRate, policy, weightKg);
  // `Money.add` enforces same-currency — it throws
  // `MixedCurrencyError` when the margin currency is different
  // from the base rate currency, which is exactly the contract
  // requirement 9.8 calls for.
  const finalPrice = baseRate.add(margin);
  return { basis, baseRate, margin, finalPrice };
}

/**
 * Zero-margin pass-through. Used when no override / policy
 * matched; the resolver records the `basis` ("ROLE" in the
 * design-doc table) so the UI can still answer "why this price?".
 */
export function passthroughMargin(
  baseRate: Money,
  basis: EffectiveRateBasis = 'ROLE',
): EffectiveRate {
  const zero = Money.of(0n, baseRate.currency, baseRate.scale);
  return {
    basis,
    baseRate,
    margin: zero,
    finalPrice: baseRate,
  };
}

/**
 * Extract the raw `margin` amount for `policy` evaluated against
 * `baseRate` + `weightKg`. Exported for the PBT harness so the
 * non-negativity property can assert directly on the margin.
 */
export function computeMargin(
  baseRate: Money,
  policy: MarginPolicy,
  weightKg: number,
): Money {
  switch (policy.kind) {
    case 'PERCENT': {
      // Normalise `percent` (possibly non-integer) into a
      // rational so the multiplication stays in bigint space.
      const rational = percentToRational(policy.percent);
      return baseRate.mul(rational);
    }
    case 'FLAT': {
      assertSameCurrency(baseRate, policy.amount, 'applyMargin[FLAT]');
      return policy.amount;
    }
    case 'TIERED': {
      if (policy.tiers.length === 0) throw new EmptyTiersError();
      const tier = pickTier(policy.tiers, weightKg);
      assertSameCurrency(baseRate, tier.amount, 'applyMargin[TIERED]');
      return tier.amount;
    }
  }
}

/**
 * Translate `percent` (number, possibly fractional) into a
 * `{ numerator, denominator }` rational the `Money.mul` helper
 * accepts. Denominator is `100 * 10^fractionalDigits` so values
 * like `12.5` / `0.01` / `-7.125` round-trip exactly.
 */
function percentToRational(percent: number): {
  numerator: bigint;
  denominator: bigint;
} {
  if (!Number.isFinite(percent)) {
    throw new RangeError(
      `applyMargin: percent must be finite (got ${percent}).`,
    );
  }
  // Treat integers without going through string parsing so the
  // common `15` / `0` / `-5` cases stay fast.
  if (Number.isInteger(percent)) {
    return { numerator: BigInt(percent), denominator: 100n };
  }
  // Convert through a trimmed string to avoid IEEE-754 drift
  // (`0.1 + 0.2 !== 0.3`). The DTO layer bounds decimals to ≤ 4
  // fraction digits, so the generated numerator stays well inside
  // the safe bigint range.
  const s = percent.toFixed(10).replace(/0+$/, '').replace(/\.$/, '');
  // `toFixed` preserves the sign on the whole part ("-12.5"), so
  // joining `whole + fraction` with `BigInt` yields the correct
  // signed numerator without a separate sign multiplier.
  const [whole, fraction = ''] = s.split('.');
  const numerator = BigInt((whole ?? '0') + fraction);
  const denominator = 100n * 10n ** BigInt(fraction.length);
  return { numerator, denominator };
}

/**
 * Pick the tier covering `weightKg`. Tiers must be sorted by
 * `weightMaxKg` ascending — the DTO layer normalises the input
 * so this invariant holds before the resolver calls us.
 */
function pickTier(
  tiers: readonly import('./margin-policy-types').MarginTier[],
  weightKg: number,
): import('./margin-policy-types').MarginTier {
  for (const tier of tiers) {
    if (weightKg <= tier.weightMaxKg) return tier;
  }
  throw new TierNotFoundError(weightKg);
}

/**
 * Narrower of `Money.assertSameCurrency` — scopes the error
 * message to the apply-margin call site so debugging a mismatched
 * currency mid-quote is a single read.
 */
function assertSameCurrency(a: Money, b: Money, op: string): void {
  if (a.currency !== b.currency) {
    throw new MixedCurrencyError(a.currency, b.currency, op);
  }
}
