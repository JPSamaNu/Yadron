/**
 * Per-host circuit breaker finite-state machine (task 5.4).
 *
 * Kept as a plain class with an injected `now()` clock so unit tests can
 * drive every transition deterministically without touching `Date.now`.
 * The outbound `HttpClientService` owns one instance per remote host and
 * routes every attempt's outcome through `recordSuccess` / `recordFailure`
 * so one misbehaving upstream (carrier, PAC, payment gateway) cannot
 * burn worker concurrency indefinitely.
 *
 * Requirement 24.1 — graceful degradation when an upstream adapter is
 * unavailable. The breaker is what turns a slow carrier into a fast-fail
 * rather than a cascading timeout.
 *
 * Design ref: §4.2 (`infra/http`).
 *
 * State machine:
 *
 *   CLOSED ────(failureThreshold consecutive failures inside failureWindowMs)──▶ OPEN
 *     ▲                                                                           │
 *     │                                                                           │ (openDurationMs elapsed)
 *     │                                                                           ▼
 *     └────────────── probe success ─────────────────────────── HALF_OPEN ◀──────┘
 *                                                                  │
 *                                                                  │ probe failure
 *                                                                  ▼
 *                                                                OPEN
 *
 * "Consecutive" here means "not interrupted by a success." On every
 * success the window is cleared. On every failure we also prune entries
 * older than `failureWindowMs` so a handful of failures spread across
 * many minutes never pushes the breaker OPEN.
 */

/** Canonical breaker state surfaced in structured logs. */
export type CircuitBreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

/**
 * Breaker configuration. All timing values are in milliseconds; `now()`
 * returns the same epoch-ms frame of reference so the breaker stays
 * clock-source-agnostic (tests inject a fake, production injects
 * `Date.now`).
 */
export interface CircuitBreakerConfig {
  /** Consecutive failures (inside the window) needed to OPEN the breaker. */
  failureThreshold: number;
  /**
   * Rolling window over which failures must accumulate to trip the
   * breaker. Older failure timestamps are pruned on every `recordFailure`.
   */
  failureWindowMs: number;
  /**
   * How long the breaker stays OPEN before the first probe is allowed
   * (transition to HALF_OPEN). The probe's outcome then decides whether
   * the breaker re-opens or closes.
   */
  openDurationMs: number;
  /** Monotonic-ish clock (epoch ms) — `Date.now` in prod, fake in tests. */
  now: () => number;
}

export class CircuitBreaker {
  private state: CircuitBreakerState = 'CLOSED';
  /**
   * Timestamps (ms) of the most recent *consecutive* failures. Cleared on
   * any success, pruned on every failure. The array size is bounded by
   * `failureThreshold` plus whatever "burst" arrives within the window,
   * so memory is effectively O(threshold).
   */
  private failures: number[] = [];
  /** Set when the breaker enters OPEN; used to schedule HALF_OPEN. */
  private openedAt: number | null = null;

  constructor(private readonly config: CircuitBreakerConfig) {}

  /**
   * Read the current state, applying the lazy OPEN → HALF_OPEN transition
   * if the configured cool-down has elapsed. Kept as the only read path
   * so callers never observe a stale OPEN after the cool-down window.
   */
  getState(): CircuitBreakerState {
    if (this.state === 'OPEN' && this.openedAt !== null) {
      if (this.config.now() - this.openedAt >= this.config.openDurationMs) {
        this.state = 'HALF_OPEN';
      }
    }
    return this.state;
  }

  /**
   * `true` when a request may proceed. `false` is returned ONLY while the
   * breaker is OPEN — CLOSED and HALF_OPEN both allow the call through
   * (HALF_OPEN as a probe, CLOSED as normal traffic).
   */
  allowRequest(): boolean {
    return this.getState() !== 'OPEN';
  }

  /**
   * Record a successful response. Clears the consecutive-failure buffer
   * and re-arms the breaker back to CLOSED regardless of the previous
   * state — a HALF_OPEN probe success is the signal we use to declare
   * the upstream healthy again.
   */
  recordSuccess(): void {
    this.state = 'CLOSED';
    this.failures = [];
    this.openedAt = null;
  }

  /**
   * Record a failed attempt (network error, retryable 5xx, 429 +
   * Retry-After). Appends the timestamp, prunes anything older than the
   * window, and opens the breaker when the threshold is reached.
   *
   * A failure in HALF_OPEN re-opens immediately — we treat the probe as
   * the single allowed call to decide whether the upstream has recovered,
   * and a failed probe resets the cool-down.
   */
  recordFailure(): void {
    const now = this.config.now();
    this.failures.push(now);
    // Prune entries that fell off the rolling window so a slow trickle
    // of failures over many minutes never accumulates into a trip.
    const windowStart = now - this.config.failureWindowMs;
    this.failures = this.failures.filter((ts) => ts > windowStart);

    if (this.state === 'HALF_OPEN') {
      this.state = 'OPEN';
      this.openedAt = now;
      return;
    }

    if (this.failures.length >= this.config.failureThreshold) {
      this.state = 'OPEN';
      this.openedAt = now;
    }
  }

  /**
   * Count of failure timestamps currently retained in the rolling window.
   * Exposed for tests and structured-log diagnostics; production code
   * should not branch on this value.
   *
   * @internal
   */
  getFailureCount(): number {
    return this.failures.length;
  }
}
