/**
 * `quote-expiry` — pure helpers for the `Quote` freshness contract
 * (task 20.6).
 *
 * Design refs:
 *   - §3.3 — the shipments module's label-purchase workflow calls
 *     `assertNotExpired(quote, now)` before debiting balance +
 *     calling `ICarrierAdapter.purchaseLabel`, so a stale quote
 *     never materialises into a shipment.
 *
 * Requirement refs:
 *   - 8.7 — a `Quote` expires 15 minutes after `createdAt`; the
 *     shipments module surfaces `QUOTE_EXPIRED` when a purchase
 *     is attempted after that window.
 *   - 10.2 — the shipment purchase path enforces the expiry at
 *     runtime; this helper is the single source of truth for the
 *     comparison so drift between modules is impossible.
 *
 * The helpers here are deliberately pure (no I/O, no side effects,
 * no DI) so the shipments module and unit tests can use them
 * without a Nest container.
 */

import type { Quote } from './quote-types';
import { QuoteExpiredError } from './errors';

/**
 * Minimum input shape required to decide freshness. Accepting the
 * wider `Quote` interface works too; the narrower shape makes the
 * helper easy to reuse on persistence-layer projections that
 * haven't yet been hydrated into a full `Quote`.
 */
export interface QuoteExpirable {
  readonly id: string;
  readonly expiresAt: Date;
}

/**
 * Pure predicate — is this quote expired at `now`? The comparison
 * is `expiresAt <= now` (inclusive) so a quote whose expiry lands
 * on the exact instant is considered expired; we choose the safer
 * side so a caller can't race across the boundary.
 */
export function isExpired(
  quote: QuoteExpirable,
  now: Date = new Date(),
): boolean {
  return quote.expiresAt.getTime() <= now.getTime();
}

/**
 * Throws {@link QuoteExpiredError} when the quote's freshness
 * window has elapsed. Used by the shipments module right before
 * debiting balance + calling `ICarrierAdapter.purchaseLabel` so
 * every stale quote is rejected before any side effect.
 *
 * The error carries the quote id in `details.quoteId` so the
 * caller (and the HTTP filter) can correlate the failure without
 * parsing the error message.
 */
export function assertNotExpired(
  quote: QuoteExpirable,
  now: Date = new Date(),
): void {
  if (isExpired(quote, now)) {
    throw new QuoteExpiredError(
      `Quote ${quote.id} expired at ${quote.expiresAt.toISOString()}.`,
      { quoteId: quote.id, expiresAt: quote.expiresAt.toISOString() },
    );
  }
}
