/**
 * Money value object — task 4.1 (requirements 9.8, 27.6, 27.7, 27.8).
 *
 * Design §1.18 — money is represented as `{ amount: bigint (minor units),
 * currency: ISO-4217 string }` everywhere. Floats are disqualified; the
 * arithmetic must be exact and associative across every layer.
 *
 * Wire format (requirement 27.8): the `amount` serializes to a decimal
 * string whose scale matches the currency's `minorUnitsScale`. The
 * frontend parses that string back into `bigint` on receipt.
 *
 * Contract:
 *   - `add` / `sub` reject mixed currencies (requirement 9.8). Callers
 *     that need cross-currency arithmetic go through the FX helper
 *     introduced in task 73.2.
 *   - `mul` accepts a safe rational multiplier (numerator + denominator
 *     `bigint`s) so percent margins multiply without rounding errors.
 *     See `applyPercent` and `applyBasisPoints`.
 *   - Comparison operators are total and obey signed order on the
 *     underlying integer.
 */

const ISO_4217_RE = /^[A-Z]{3}$/;

/** Thrown when arithmetic mixes currencies. */
export class MixedCurrencyError extends Error {
  constructor(
    public readonly left: string,
    public readonly right: string,
    operation: string,
  ) {
    super(
      `Mixed currency in ${operation}: "${left}" + "${right}". ` +
        'Go through Money.convert(...) with an explicit FxRate before combining them.',
    );
    this.name = 'MixedCurrencyError';
  }
}

/** Thrown on malformed currency codes or scales. */
export class InvalidMoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidMoneyError';
  }
}

/**
 * Rational multiplier: `numerator / denominator`. Both are bigint so
 * `mul` can stay exact. `denominator` must be strictly positive.
 */
export interface Rational {
  readonly numerator: bigint;
  readonly denominator: bigint;
}

/**
 * Immutable money amount. The constructor is private; instances come
 * from {@link Money.of}, {@link Money.zero}, or the JSON serializer.
 */
export class Money {
  private constructor(
    public readonly amount: bigint,
    public readonly currency: string,
    public readonly scale: number,
  ) {}

  /**
   * Construct from minor units.
   *
   * @param amount     Integer amount in minor units (e.g. centavos).
   * @param currency   ISO-4217 alpha-3 code.
   * @param scale      Number of minor units per major unit. Default 2
   *                   matches MXN/USD/COP/BRL; use 0 for JPY.
   */
  static of(
    amount: bigint | number,
    currency: string,
    scale = 2,
  ): Money {
    if (!ISO_4217_RE.test(currency)) {
      throw new InvalidMoneyError(
        `Currency must be ISO-4217 alpha-3 uppercase (got "${currency}")`,
      );
    }
    if (!Number.isInteger(scale) || scale < 0 || scale > 8) {
      throw new InvalidMoneyError(
        `Scale must be an integer in [0, 8] (got ${String(scale)})`,
      );
    }
    const asBig = typeof amount === 'bigint' ? amount : BigInt(Math.trunc(amount));
    return new Money(asBig, currency, scale);
  }

  /** Zero amount with the given currency + scale. */
  static zero(currency: string, scale = 2): Money {
    return Money.of(0n, currency, scale);
  }

  /** Add two amounts. Same-currency only (requirement 9.8). */
  add(other: Money): Money {
    this.assertSameCurrency(other, 'add');
    return new Money(this.amount + other.amount, this.currency, this.scale);
  }

  /** Subtract two amounts. Same-currency only. */
  sub(other: Money): Money {
    this.assertSameCurrency(other, 'sub');
    return new Money(this.amount - other.amount, this.currency, this.scale);
  }

  /**
   * Multiply by a rational factor. Truncates toward zero on non-exact
   * divisions, which mirrors SAT's CFDI rounding rule for amounts in
   * minor units.
   */
  mul(factor: Rational): Money {
    if (factor.denominator === 0n) {
      throw new InvalidMoneyError('mul(): denominator must be non-zero');
    }
    if (factor.denominator < 0n) {
      // Normalize sign to the numerator so the integer division below
      // is total and order-preserving.
      factor = {
        numerator: -factor.numerator,
        denominator: -factor.denominator,
      };
    }
    const product = this.amount * factor.numerator;
    // Truncation toward zero: in TS, bigint division already truncates
    // toward zero for negative dividends, matching `Math.trunc`.
    const truncated = product / factor.denominator;
    return new Money(truncated, this.currency, this.scale);
  }

  /**
   * Multiply by a percentage expressed as an integer permille-like
   * basis (e.g. 15 → +15%). Kept in terms of `bigint` arithmetic so
   * floating-point drift never enters the pricing pipeline.
   */
  applyPercent(percentWhole: bigint): Money {
    return this.mul({ numerator: percentWhole, denominator: 100n });
  }

  /** Multiply by basis points (1 bp = 0.01%). */
  applyBasisPoints(bp: bigint): Money {
    return this.mul({ numerator: bp, denominator: 10000n });
  }

  /** Negate the amount. */
  negate(): Money {
    return new Money(-this.amount, this.currency, this.scale);
  }

  /** True when amount is strictly negative. */
  isNegative(): boolean {
    return this.amount < 0n;
  }

  /** True when amount is exactly zero. */
  isZero(): boolean {
    return this.amount === 0n;
  }

  /**
   * Total order comparison: returns -1 / 0 / 1. Same-currency only so
   * we can't silently compare apples and oranges.
   */
  compare(other: Money): -1 | 0 | 1 {
    this.assertSameCurrency(other, 'compare');
    if (this.amount < other.amount) return -1;
    if (this.amount > other.amount) return 1;
    return 0;
  }

  /** Equality (same currency + amount + scale). */
  equals(other: Money): boolean {
    return (
      this.currency === other.currency &&
      this.amount === other.amount &&
      this.scale === other.scale
    );
  }

  /**
   * Serialize to the wire shape `{ amount: string, currency, scale }`.
   * Requirement 27.8 — `amount` is emitted as a decimal string so
   * JSON consumers can reconstruct exact minor units without
   * traversing JavaScript's `number` precision.
   */
  toJSON(): MoneyJson {
    return {
      amount: formatMinorUnitsAsDecimalString(this.amount, this.scale),
      currency: this.currency,
      scale: this.scale,
    };
  }

  /**
   * Parse the wire shape back into `Money`. Accepts either a plain
   * decimal string (`"100.00"`) or the full `{ amount, currency,
   * scale }` object.
   */
  static fromJSON(json: MoneyJson): Money {
    return Money.of(
      parseDecimalStringToMinorUnits(json.amount, json.scale),
      json.currency,
      json.scale,
    );
  }

  /**
   * Guard for same-currency arithmetic. Thrown errors carry both
   * currency codes so the caller can construct a descriptive message
   * without string matching.
   */
  private assertSameCurrency(other: Money, operation: string): void {
    if (this.currency !== other.currency) {
      throw new MixedCurrencyError(this.currency, other.currency, operation);
    }
  }
}

/** Wire-level shape. */
export interface MoneyJson {
  /** Decimal string with the scale's worth of digits after the dot. */
  readonly amount: string;
  /** ISO-4217 alpha-3 code. */
  readonly currency: string;
  /** Minor units per major unit (2 for MXN, 0 for JPY, …). */
  readonly scale: number;
}

/**
 * Format a `bigint` of minor units as a decimal string honoring
 * `scale`. Exported for tests and for the JSON serializer.
 */
export function formatMinorUnitsAsDecimalString(
  amount: bigint,
  scale: number,
): string {
  if (scale === 0) {
    return amount.toString();
  }
  const negative = amount < 0n;
  const absAmount = negative ? -amount : amount;
  const str = absAmount.toString();
  let whole: string;
  let fraction: string;
  if (str.length <= scale) {
    whole = '0';
    fraction = str.padStart(scale, '0');
  } else {
    whole = str.slice(0, str.length - scale);
    fraction = str.slice(str.length - scale);
  }
  const out = `${whole}.${fraction}`;
  return negative ? `-${out}` : out;
}

/**
 * Parse a decimal string back into a `bigint` of minor units. Rejects
 * strings that do not match the shape `-?<digits>(\.<digits>)?` or
 * whose fractional part exceeds `scale` digits.
 */
export function parseDecimalStringToMinorUnits(
  raw: string,
  scale: number,
): bigint {
  if (typeof raw !== 'string' || raw.length === 0) {
    throw new InvalidMoneyError('amount must be a non-empty string');
  }
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(raw.trim());
  if (!match) {
    throw new InvalidMoneyError(`amount "${raw}" is not a decimal number`);
  }
  const sign = match[1] === '-' ? -1n : 1n;
  const whole = match[2] ?? '0';
  const fractionRaw = match[3] ?? '';
  if (fractionRaw.length > scale) {
    throw new InvalidMoneyError(
      `amount "${raw}" has more fractional digits (${fractionRaw.length}) than scale ${scale}`,
    );
  }
  const fraction = fractionRaw.padEnd(scale, '0');
  const joined = whole + fraction;
  return sign * BigInt(joined);
}
