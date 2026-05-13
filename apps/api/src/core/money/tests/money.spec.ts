/**
 * Unit tests for the `Money` value object (task 4.1).
 *
 * Covers constructors, arithmetic, serialization, and the mixed-currency
 * guard. Property-based tests for associativity / non-negativity land in
 * the next task (4.2).
 */

import { describe, expect, it } from 'vitest';

import {
  InvalidMoneyError,
  MixedCurrencyError,
  Money,
  formatMinorUnitsAsDecimalString,
  parseDecimalStringToMinorUnits,
} from '../money';

describe('Money.of / Money.zero', () => {
  it('accepts bigint minor units', () => {
    const m = Money.of(12345n, 'MXN');
    expect(m.amount).toBe(12345n);
    expect(m.currency).toBe('MXN');
    expect(m.scale).toBe(2);
  });

  it('accepts a number and truncates to integer minor units', () => {
    expect(Money.of(100, 'MXN').amount).toBe(100n);
    expect(Money.of(100.9, 'MXN').amount).toBe(100n);
    expect(Money.of(-5.7, 'MXN').amount).toBe(-5n);
  });

  it('rejects non-ISO-4217 currency codes', () => {
    expect(() => Money.of(100n, 'mxn')).toThrow(InvalidMoneyError);
    expect(() => Money.of(100n, 'MX')).toThrow(InvalidMoneyError);
    expect(() => Money.of(100n, 'MEXI')).toThrow(InvalidMoneyError);
  });

  it('rejects out-of-range scales', () => {
    expect(() => Money.of(100n, 'MXN', -1)).toThrow(InvalidMoneyError);
    expect(() => Money.of(100n, 'MXN', 9)).toThrow(InvalidMoneyError);
    expect(() => Money.of(100n, 'MXN', 1.5)).toThrow(InvalidMoneyError);
  });

  it('Money.zero returns a zero amount with the expected currency/scale', () => {
    const z = Money.zero('USD');
    expect(z.amount).toBe(0n);
    expect(z.currency).toBe('USD');
    expect(z.isZero()).toBe(true);
  });
});

describe('Money.add / Money.sub', () => {
  it('adds two same-currency amounts', () => {
    const result = Money.of(100n, 'MXN').add(Money.of(50n, 'MXN'));
    expect(result.amount).toBe(150n);
    expect(result.currency).toBe('MXN');
  });

  it('subtracts two same-currency amounts', () => {
    const result = Money.of(100n, 'MXN').sub(Money.of(150n, 'MXN'));
    expect(result.amount).toBe(-50n);
    expect(result.isNegative()).toBe(true);
  });

  it('rejects mixed currency addition', () => {
    expect(() =>
      Money.of(100n, 'MXN').add(Money.of(100n, 'USD')),
    ).toThrow(MixedCurrencyError);
  });

  it('rejects mixed currency subtraction', () => {
    expect(() =>
      Money.of(100n, 'MXN').sub(Money.of(100n, 'USD')),
    ).toThrow(MixedCurrencyError);
  });
});

describe('Money.mul / Money.applyPercent / Money.applyBasisPoints', () => {
  it('applies an exact rational factor', () => {
    const m = Money.of(1000n, 'MXN').mul({ numerator: 3n, denominator: 2n });
    expect(m.amount).toBe(1500n);
  });

  it('truncates toward zero when the division is non-exact', () => {
    // 1000 * 1 / 3 = 333.33… → 333
    const m = Money.of(1000n, 'MXN').mul({ numerator: 1n, denominator: 3n });
    expect(m.amount).toBe(333n);
  });

  it('normalizes a negative denominator', () => {
    const m = Money.of(100n, 'MXN').mul({ numerator: 1n, denominator: -2n });
    expect(m.amount).toBe(-50n);
  });

  it('rejects a zero denominator', () => {
    expect(() =>
      Money.of(100n, 'MXN').mul({ numerator: 1n, denominator: 0n }),
    ).toThrow(InvalidMoneyError);
  });

  it('applyPercent(15n) adds 15%', () => {
    // 1000 centavos * 15/100 = 150 centavos
    expect(Money.of(1000n, 'MXN').applyPercent(15n).amount).toBe(150n);
  });

  it('applyBasisPoints(1500n) = 15.00%', () => {
    expect(Money.of(1000n, 'MXN').applyBasisPoints(1500n).amount).toBe(150n);
  });
});

describe('Money.negate / isNegative / isZero / compare / equals', () => {
  it('negates', () => {
    expect(Money.of(100n, 'MXN').negate().amount).toBe(-100n);
  });

  it('compares with total order', () => {
    const smaller = Money.of(-5n, 'MXN');
    const middle = Money.of(0n, 'MXN');
    const bigger = Money.of(5n, 'MXN');

    expect(smaller.compare(middle)).toBe(-1);
    expect(middle.compare(middle)).toBe(0);
    expect(bigger.compare(middle)).toBe(1);
  });

  it('rejects mixed-currency compare', () => {
    expect(() =>
      Money.of(100n, 'MXN').compare(Money.of(100n, 'USD')),
    ).toThrow(MixedCurrencyError);
  });

  it('equality requires same amount, currency, and scale', () => {
    expect(Money.of(100n, 'MXN').equals(Money.of(100n, 'MXN'))).toBe(true);
    expect(Money.of(100n, 'MXN').equals(Money.of(100n, 'USD'))).toBe(false);
    expect(Money.of(100n, 'MXN', 2).equals(Money.of(100n, 'MXN', 4))).toBe(
      false,
    );
  });
});

describe('Money JSON serialization', () => {
  it('formats positive amounts with the expected scale', () => {
    expect(formatMinorUnitsAsDecimalString(12345n, 2)).toBe('123.45');
    expect(formatMinorUnitsAsDecimalString(7n, 2)).toBe('0.07');
    expect(formatMinorUnitsAsDecimalString(0n, 2)).toBe('0.00');
    expect(formatMinorUnitsAsDecimalString(500n, 0)).toBe('500');
  });

  it('formats negative amounts with a leading minus', () => {
    expect(formatMinorUnitsAsDecimalString(-12345n, 2)).toBe('-123.45');
    expect(formatMinorUnitsAsDecimalString(-7n, 2)).toBe('-0.07');
  });

  it('round-trips through toJSON / fromJSON', () => {
    const original = Money.of(-98765n, 'MXN', 2);
    const json = original.toJSON();
    expect(json).toEqual({ amount: '-987.65', currency: 'MXN', scale: 2 });
    const parsed = Money.fromJSON(json);
    expect(parsed.equals(original)).toBe(true);
  });

  it('parses decimal strings strictly', () => {
    expect(parseDecimalStringToMinorUnits('123.45', 2)).toBe(12345n);
    expect(parseDecimalStringToMinorUnits('-123.45', 2)).toBe(-12345n);
    expect(parseDecimalStringToMinorUnits('0', 2)).toBe(0n);
    expect(parseDecimalStringToMinorUnits('0.07', 2)).toBe(7n);
  });

  it('rejects malformed decimal strings', () => {
    expect(() => parseDecimalStringToMinorUnits('1,23', 2)).toThrow(
      InvalidMoneyError,
    );
    expect(() => parseDecimalStringToMinorUnits('abc', 2)).toThrow(
      InvalidMoneyError,
    );
    expect(() => parseDecimalStringToMinorUnits('', 2)).toThrow(
      InvalidMoneyError,
    );
  });

  it('rejects decimal strings with too many fractional digits for the scale', () => {
    expect(() => parseDecimalStringToMinorUnits('1.234', 2)).toThrow(
      InvalidMoneyError,
    );
  });
});
