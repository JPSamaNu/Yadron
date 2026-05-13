/**
 * `QuoteExpiryService` — thin Nest-injectable facade over the
 * pure helpers in `domain/quote-expiry.ts` (task 20.6).
 *
 * Design refs:
 *   - §3.3 — the shipments module injects this service before
 *     materialising a quote into a label so a stale quote never
 *     debits balance.
 *   - §1.17 — Clock injection would land here when a future task
 *     adds it; for the MVP the helpers accept an optional `now`
 *     parameter so tests pass a `FixedClock`-style value directly.
 *
 * The service is deliberately slim — the pure helpers are the
 * authoritative implementation. The facade exists so NestJS
 * consumers can inject a single service rather than import a bare
 * function from the module barrel (matching the `AuditLoggerService`
 * pattern).
 */

import { Injectable } from '@nestjs/common';

import {
  assertNotExpired,
  isExpired,
  type QuoteExpirable,
} from '../domain/quote-expiry';

@Injectable()
export class QuoteExpiryService {
  /** Non-throwing freshness check. */
  isExpired(quote: QuoteExpirable, now: Date = new Date()): boolean {
    return isExpired(quote, now);
  }

  /**
   * Throwing freshness check. Shipments module calls this right
   * before debiting balance + `ICarrierAdapter.purchaseLabel`.
   */
  assertNotExpired(quote: QuoteExpirable, now: Date = new Date()): void {
    assertNotExpired(quote, now);
  }
}
