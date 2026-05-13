/**
 * Unit tests for {@link CircuitBreaker} (task 5.4).
 *
 * The FSM is driven by an injected clock so every transition is
 * deterministic without relying on `vi.useFakeTimers`. Each test
 * advances `fakeNow` explicitly — readable and fast.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import { CircuitBreaker } from '../circuit-breaker';

let fakeNow = 0;
const now = (): number => fakeNow;

function makeBreaker(overrides?: Partial<Parameters<typeof makeConfig>[0]>) {
  return new CircuitBreaker(makeConfig(overrides ?? {}));
}

function makeConfig(overrides: {
  failureThreshold?: number;
  failureWindowMs?: number;
  openDurationMs?: number;
}) {
  return {
    failureThreshold: overrides.failureThreshold ?? 3,
    failureWindowMs: overrides.failureWindowMs ?? 60_000,
    openDurationMs: overrides.openDurationMs ?? 10_000,
    now,
  };
}

beforeEach(() => {
  fakeNow = 1_000_000;
});

describe('CircuitBreaker — initial state', () => {
  it('starts CLOSED and allows requests', () => {
    const b = makeBreaker();
    expect(b.getState()).toBe('CLOSED');
    expect(b.allowRequest()).toBe(true);
    expect(b.getFailureCount()).toBe(0);
  });
});

describe('CircuitBreaker — CLOSED → OPEN transition', () => {
  it('opens after `failureThreshold` consecutive failures', () => {
    const b = makeBreaker({ failureThreshold: 3 });
    b.recordFailure();
    expect(b.getState()).toBe('CLOSED');
    b.recordFailure();
    expect(b.getState()).toBe('CLOSED');
    b.recordFailure();
    expect(b.getState()).toBe('OPEN');
    expect(b.allowRequest()).toBe(false);
  });

  it('does NOT open when a success interleaves before the threshold', () => {
    const b = makeBreaker({ failureThreshold: 3 });
    b.recordFailure();
    b.recordFailure();
    b.recordSuccess(); // clears the buffer
    b.recordFailure();
    b.recordFailure();
    expect(b.getState()).toBe('CLOSED');
    expect(b.allowRequest()).toBe(true);
  });
});

describe('CircuitBreaker — rolling failure window', () => {
  it('prunes failures older than failureWindowMs', () => {
    const b = makeBreaker({ failureThreshold: 3, failureWindowMs: 1_000 });
    b.recordFailure();
    b.recordFailure();

    // Advance past the window so both prior failures fall off.
    fakeNow += 1_500;
    b.recordFailure(); // only failure inside the window
    expect(b.getState()).toBe('CLOSED');
    expect(b.getFailureCount()).toBe(1);
  });
});

describe('CircuitBreaker — OPEN → HALF_OPEN → CLOSED', () => {
  it('transitions to HALF_OPEN after openDurationMs', () => {
    const b = makeBreaker({ failureThreshold: 2, openDurationMs: 5_000 });
    b.recordFailure();
    b.recordFailure();
    expect(b.getState()).toBe('OPEN');

    // Still OPEN just before the cool-down elapses.
    fakeNow += 4_999;
    expect(b.getState()).toBe('OPEN');

    // Cool-down complete → HALF_OPEN, probe allowed.
    fakeNow += 2;
    expect(b.getState()).toBe('HALF_OPEN');
    expect(b.allowRequest()).toBe(true);
  });

  it('HALF_OPEN → CLOSED on probe success', () => {
    const b = makeBreaker({ failureThreshold: 2, openDurationMs: 100 });
    b.recordFailure();
    b.recordFailure();
    fakeNow += 200;
    expect(b.getState()).toBe('HALF_OPEN');

    b.recordSuccess();
    expect(b.getState()).toBe('CLOSED');
    expect(b.getFailureCount()).toBe(0);
  });
});

describe('CircuitBreaker — HALF_OPEN → OPEN on probe failure', () => {
  it('re-opens immediately on a failed probe', () => {
    const b = makeBreaker({ failureThreshold: 2, openDurationMs: 100 });
    b.recordFailure();
    b.recordFailure();
    fakeNow += 200;
    expect(b.getState()).toBe('HALF_OPEN');

    b.recordFailure();
    expect(b.getState()).toBe('OPEN');

    // The fresh OPEN resets the cool-down clock — not yet elapsed.
    fakeNow += 50;
    expect(b.getState()).toBe('OPEN');
    fakeNow += 100;
    expect(b.getState()).toBe('HALF_OPEN');
  });
});

describe('CircuitBreaker — recordSuccess from any state', () => {
  it('recordSuccess resets failure count and closes from CLOSED', () => {
    const b = makeBreaker();
    b.recordFailure();
    b.recordSuccess();
    expect(b.getState()).toBe('CLOSED');
    expect(b.getFailureCount()).toBe(0);
  });

  it('recordSuccess from HALF_OPEN closes the breaker', () => {
    const b = makeBreaker({ failureThreshold: 2, openDurationMs: 10 });
    b.recordFailure();
    b.recordFailure();
    fakeNow += 20;
    expect(b.getState()).toBe('HALF_OPEN');
    b.recordSuccess();
    expect(b.getState()).toBe('CLOSED');
  });
});
