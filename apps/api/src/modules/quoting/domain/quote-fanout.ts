/**
 * `quote-fanout` — pure helpers for the multi-carrier fanout the
 * `QuotingService` orchestrates (task 20.2).
 *
 * Design refs:
 *   - §3.3 — "fanouts using Promise.allSettled so one slow / failing
 *     carrier doesn't block others" — pulled out of the service so
 *     the timeout behaviour is unit-testable without Nest DI.
 *
 * Requirement refs:
 *   - 8.2 — fanout runs in parallel.
 *   - 8.3 — a failed carrier is logged and excluded; the overall
 *     request still succeeds.
 *   - 8.4 — a per-carrier hard timeout (5s by default) bounds the
 *     worst case via `AbortController`. Adapters that honour the
 *     signal return early; adapters that ignore it still have
 *     their result discarded.
 *   - 22.1 / 24.1 — no unbounded waits; every carrier gets the
 *     same budget.
 *
 * The helpers here are deliberately pure — they accept injected
 * fake adapters and fake loggers from tests, no hidden singletons.
 */

import { Logger } from '@nestjs/common';

import type { CarrierQuote, ICarrierAdapter, QuoteInput } from '../../carriers';

/**
 * Default per-carrier timeout in milliseconds (requirement 8.4).
 * The task description pins 5 seconds; keeping it a named constant
 * so the integration tests and load tests reference the same value.
 */
export const QUOTE_FANOUT_TIMEOUT_MS = 5_000;

/**
 * Outcome produced by {@link runOneAdapter} — either the adapter
 * returned a (possibly empty) list of `CarrierQuote`s, or the call
 * failed / timed out. Both cases preserve the `carrierCode` so the
 * orchestrator can correlate failures back to the carrier that
 * produced them without introspecting an error's details.
 */
export type AdapterFanoutResult =
  | {
      readonly kind: 'fulfilled';
      readonly carrierCode: string;
      readonly quotes: readonly CarrierQuote[];
    }
  | {
      readonly kind: 'rejected';
      readonly carrierCode: string;
      readonly reason: 'timeout' | 'error';
      readonly error?: unknown;
    };

/**
 * Run every adapter's `quote(input)` in parallel, bounded by
 * `timeoutMs` per adapter, and return one {@link AdapterFanoutResult}
 * per call. Never throws — every failure mode is encoded in the
 * result discriminator so the caller's control flow stays linear.
 *
 * The `Promise.allSettled` semantics are preserved: slow / failing
 * carriers never block their siblings; the overall promise settles
 * when every sibling has either returned or timed out.
 */
export async function fanoutQuote(args: {
  readonly adapters: readonly ICarrierAdapter[];
  readonly input: QuoteInput;
  readonly timeoutMs?: number;
  readonly logger?: Logger;
}): Promise<readonly AdapterFanoutResult[]> {
  const timeoutMs = args.timeoutMs ?? QUOTE_FANOUT_TIMEOUT_MS;
  const results = await Promise.allSettled(
    args.adapters.map((adapter) =>
      runOneAdapter(adapter, args.input, timeoutMs, args.logger),
    ),
  );
  // `runOneAdapter` never throws, so `Promise.allSettled` entries
  // are always `fulfilled` with an `AdapterFanoutResult`. Defensive
  // unwrap for the unreachable rejection case.
  return results.map((r, i) => {
    if (r.status === 'fulfilled') return r.value;
    const adapter = args.adapters[i];
    const carrierCode = adapter?.carrierCode ?? '<unknown>';
    return { kind: 'rejected', carrierCode, reason: 'error', error: r.reason };
  });
}

/**
 * Run a single adapter's `quote(input)` with a hard `timeoutMs`
 * budget. Uses `AbortController` so adapters that honour the
 * signal (every `ApiCarrierAdapter` subclass does) can short-
 * circuit immediately; adapters that ignore the signal have their
 * result discarded when the budget elapses.
 *
 * Errors thrown by the adapter — or thrown after the timeout — are
 * caught and returned as a `rejected` result so the fanout's
 * control flow never depends on exception propagation.
 */
export async function runOneAdapter(
  adapter: ICarrierAdapter,
  input: QuoteInput,
  timeoutMs: number,
  logger?: Logger,
): Promise<AdapterFanoutResult> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  // Prevent an active timer from keeping Node's event loop alive
  // past the fanout when the promise resolves first. `unref` is a
  // no-op on the browser shim but saves shutdown hangs on Node.
  if (typeof (timer as { unref?: () => void }).unref === 'function') {
    (timer as { unref: () => void }).unref();
  }

  const inputWithSignal: QuoteInput & { readonly signal?: AbortSignal } = {
    ...input,
    signal: controller.signal,
  };

  try {
    const quotes = await Promise.race<readonly CarrierQuote[]>([
      // Adapters that do not yet accept the signal still see it on
      // the input object — a Phase-3 concern; today the type system
      // ignores the extra field. The race below still enforces the
      // budget regardless.
      adapter.quote(inputWithSignal),
      new Promise<never>((_, reject) => {
        controller.signal.addEventListener('abort', () => {
          reject(new DOMException('timeout', 'AbortError'));
        });
      }),
    ]);
    clearTimeout(timer);
    return {
      kind: 'fulfilled',
      carrierCode: adapter.carrierCode,
      quotes,
    };
  } catch (err) {
    clearTimeout(timer);
    if (timedOut) {
      logger?.warn(
        `[quote-fanout] carrier "${adapter.carrierCode}" exceeded ${timeoutMs}ms budget; excluding.`,
      );
      return {
        kind: 'rejected',
        carrierCode: adapter.carrierCode,
        reason: 'timeout',
      };
    }
    logger?.warn(
      `[quote-fanout] carrier "${adapter.carrierCode}" failed: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
    return {
      kind: 'rejected',
      carrierCode: adapter.carrierCode,
      reason: 'error',
      error: err,
    };
  }
}
