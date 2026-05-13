/**
 * `Clock` abstraction (task 4.4, design §4.2).
 *
 * Every service that reads "now" depends on this interface instead of
 * `new Date()` / `Date.now()`. Tests inject `FixedClock`, which keeps
 * time-dependent behavior deterministic.
 */

/** Provider API. */
export interface Clock {
  /** Current wall-clock time as a JS `Date`. */
  now(): Date;
  /** Current Unix epoch in milliseconds. */
  nowMs(): number;
}

/** Production clock — reads the host OS time. */
export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
  nowMs(): number {
    return Date.now();
  }
}

/** Deterministic clock used in tests. */
export class FixedClock implements Clock {
  private current: Date;

  constructor(initial: Date | string | number = new Date(0)) {
    this.current = new Date(initial);
  }

  now(): Date {
    return new Date(this.current);
  }

  nowMs(): number {
    return this.current.getTime();
  }

  /** Replace the "current" moment outright. */
  setNow(next: Date | string | number): void {
    this.current = new Date(next);
  }

  /** Advance the clock by an integer number of milliseconds. */
  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}

/** DI token used by Nest providers to inject the clock implementation. */
export const CLOCK: unique symbol = Symbol.for('yadron.clock');
