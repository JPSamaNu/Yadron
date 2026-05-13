/**
 * Unit tests for {@link applyMargin} and {@link computeMargin}
 * (task 19.3).
 *
 * Covers the three margin-policy kinds (`PERCENT`, `FLAT`,
 * `TIERED`) and the invariants the resolver relies on:
 *   - requirement 9.3 — `finalPrice = baseRate + margin`.
 *   - requirement 9.4 — Money-safe arithmetic.
 *   - requirement 9.5 — non-negative percent / flat amount →
 *     non-decreasing price.
 *   - requirement 9.8 — mixed currencies throw.
 */

import { describe, expect, it } from 'vitest';

import { Money, MixedCurrencyError } from '../../../../core/money/money';

import {
  applyMargin,
  computeMargin,
  EmptyTiersError,
  TierNotFoundError,
  passthroughMargin,
} from '../../domain/apply-margin';
import type { MarginPolicy } from '../../domain/margin-policy-types';

const MXN_100 = Money.of(10_000n, 'MXN', 2); // 100.00 MXN in minor units

describe('applyMargin — PERCENT', () => {
  it('adds 15% to a 100 MXN base rate → 115 MXN', () => {
    const policy: MarginPolicy = { kind: 'PERCENT', percent: 15 };
    const result = applyMargin(MXN_100, policy, 2.5, 'POLICY_DEFAULT');

    expect(result.basis).toBe('POLICY_DEFAULT');
    expect(result.baseRate.equals(MXN_100)).toBe(true);
    expect(result.margin.amount).toBe(1_500n);
    expect(result.finalPrice.amount).toBe(11_500n);
  });

  it('accepts fractional percent without drift (12.5 %)', () => {
    const policy: MarginPolicy = { kind: 'PERCENT', percent: 12.5 };
    const result = applyMargin(MXN_100, policy, 0, 'POLICY_DEFAULT');
    expect(result.margin.amount).toBe(1_250n);
    expect(result.finalPrice.amount).toBe(11_250n);
  });

  it('0 % yields zero margin', () => {
    const policy: MarginPolicy = { kind: 'PERCENT', percent: 0 };
    const result = applyMargin(MXN_100, policy, 0, 'USER_OVERRIDE');
    expect(result.margin.isZero()).toBe(true);
    expect(result.finalPrice.equals(MXN_100)).toBe(true);
  });
});

describe('applyMargin — FLAT', () => {
  it('adds a fixed amount in the same currency', () => {
    const policy: MarginPolicy = {
      kind: 'FLAT',
      amount: Money.of(2_500n, 'MXN', 2),
    };
    const result = applyMargin(MXN_100, policy, 0, 'ACCOUNT_OVERRIDE');
    expect(result.margin.amount).toBe(2_500n);
    expect(result.finalPrice.amount).toBe(12_500n);
  });

  it('rejects a mixed-currency flat amount', () => {
    const policy: MarginPolicy = {
      kind: 'FLAT',
      amount: Money.of(2_500n, 'USD', 2),
    };
    expect(() => applyMargin(MXN_100, policy, 0, 'USER_OVERRIDE')).toThrow(
      MixedCurrencyError,
    );
  });
});

describe('applyMargin — TIERED', () => {
  const tiers = [
    { weightMaxKg: 1, amount: Money.of(1_000n, 'MXN', 2) },
    { weightMaxKg: 5, amount: Money.of(2_500n, 'MXN', 2) },
    { weightMaxKg: 10, amount: Money.of(5_000n, 'MXN', 2) },
  ];

  it('picks the first tier whose weightMaxKg covers the weight', () => {
    const policy: MarginPolicy = { kind: 'TIERED', tiers };
    const under = applyMargin(MXN_100, policy, 0.5, 'USER_OVERRIDE');
    expect(under.margin.amount).toBe(1_000n);

    const mid = applyMargin(MXN_100, policy, 4.9, 'USER_OVERRIDE');
    expect(mid.margin.amount).toBe(2_500n);

    const edge = applyMargin(MXN_100, policy, 5, 'USER_OVERRIDE');
    expect(edge.margin.amount).toBe(2_500n);
  });

  it('throws TierNotFoundError when weight exceeds every tier', () => {
    const policy: MarginPolicy = { kind: 'TIERED', tiers };
    expect(() => applyMargin(MXN_100, policy, 25, 'USER_OVERRIDE')).toThrow(
      TierNotFoundError,
    );
  });

  it('throws EmptyTiersError when tiers is empty', () => {
    const policy: MarginPolicy = { kind: 'TIERED', tiers: [] };
    expect(() => applyMargin(MXN_100, policy, 1, 'POLICY_DEFAULT')).toThrow(
      EmptyTiersError,
    );
  });
});

describe('passthroughMargin', () => {
  it('produces a zero-margin effective rate with basis=ROLE by default', () => {
    const result = passthroughMargin(MXN_100);
    expect(result.basis).toBe('ROLE');
    expect(result.margin.isZero()).toBe(true);
    expect(result.finalPrice.equals(MXN_100)).toBe(true);
  });

  it('accepts an explicit basis', () => {
    const result = passthroughMargin(MXN_100, 'POLICY_DEFAULT');
    expect(result.basis).toBe('POLICY_DEFAULT');
  });
});

describe('computeMargin', () => {
  it('returns just the margin without the addition step', () => {
    const margin = computeMargin(MXN_100, { kind: 'PERCENT', percent: 10 }, 0);
    expect(margin.amount).toBe(1_000n);
    expect(margin.currency).toBe('MXN');
  });
});

describe('non-negativity invariant (requirement 9.5)', () => {
  it('percent >= 0 + baseRate >= 0 → margin >= 0', () => {
    for (const percent of [0, 0.1, 1, 5.25, 15, 100]) {
      const result = applyMargin(
        MXN_100,
        { kind: 'PERCENT', percent },
        0,
        'POLICY_DEFAULT',
      );
      expect(result.margin.isNegative()).toBe(false);
      expect(result.finalPrice.compare(MXN_100)).not.toBe(-1);
    }
  });

  it('flat >= 0 → margin >= 0', () => {
    for (const amountMinor of [0n, 100n, 5_000n, 1_000_000n]) {
      const result = applyMargin(
        MXN_100,
        { kind: 'FLAT', amount: Money.of(amountMinor, 'MXN', 2) },
        0,
        'ACCOUNT_OVERRIDE',
      );
      expect(result.margin.isNegative()).toBe(false);
      expect(result.finalPrice.compare(MXN_100)).not.toBe(-1);
    }
  });
});
