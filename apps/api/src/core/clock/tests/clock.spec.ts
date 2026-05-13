/**
 * Unit tests for the `Clock` abstractions (task 4.4).
 */

import { describe, expect, it } from 'vitest';

import { FixedClock, SystemClock } from '../clock';

describe('SystemClock', () => {
  it('returns a fresh `Date` object on every call', () => {
    const clock = new SystemClock();
    const a = clock.now();
    const b = clock.now();
    expect(a).not.toBe(b);
    expect(b.getTime()).toBeGreaterThanOrEqual(a.getTime());
  });

  it('nowMs returns the current epoch milliseconds', () => {
    const clock = new SystemClock();
    const before = Date.now();
    const ms = clock.nowMs();
    const after = Date.now();
    expect(ms).toBeGreaterThanOrEqual(before);
    expect(ms).toBeLessThanOrEqual(after);
  });
});

describe('FixedClock', () => {
  it('defaults to the Unix epoch', () => {
    const clock = new FixedClock();
    expect(clock.nowMs()).toBe(0);
  });

  it('accepts an initial Date / string / number', () => {
    const fromString = new FixedClock('2025-01-01T00:00:00.000Z');
    expect(fromString.nowMs()).toBe(Date.UTC(2025, 0, 1));

    const fromNumber = new FixedClock(1_000);
    expect(fromNumber.nowMs()).toBe(1000);

    const fromDate = new FixedClock(new Date(5_000));
    expect(fromDate.nowMs()).toBe(5000);
  });

  it('returns a fresh Date instance so callers cannot mutate internal state', () => {
    const clock = new FixedClock(1000);
    const first = clock.now();
    first.setTime(999_999);
    expect(clock.nowMs()).toBe(1000);
  });

  it('setNow replaces the current instant', () => {
    const clock = new FixedClock(1000);
    clock.setNow(5000);
    expect(clock.nowMs()).toBe(5000);
  });

  it('advance moves the clock forward by the given milliseconds', () => {
    const clock = new FixedClock(1000);
    clock.advance(250);
    expect(clock.nowMs()).toBe(1250);
    clock.advance(-250);
    expect(clock.nowMs()).toBe(1000);
  });
});
