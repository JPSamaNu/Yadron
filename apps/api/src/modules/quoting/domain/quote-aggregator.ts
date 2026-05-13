/**
 * `quote-aggregator` — pure projection from carrier fanout
 * results + resolved effective rates into {@link CreateQuoteOptionInput}
 * rows ready for persistence (task 20.3).
 *
 * Design refs:
 *   - §3.3 — "for every returned `CarrierQuote`, invoke
 *     `RateResolverService.resolveEffectiveRate` to produce
 *     `priceCharged = baseRate + margin`. Aggregate into
 *     `QuoteOption` rows tied to a parent `Quote`."
 *   - §1.18 — arithmetic stays in `Money`; the aggregator never
 *     touches floats.
 *
 * Requirement refs:
 *   - 8.5 — `finalPrice = baseRate + margin` in one currency;
 *     `applyMargin` is the source of truth for that invariant.
 *   - 9.1 — every option records which resolution layer
 *     produced its margin (USER / GROUP / ACCOUNT / POLICY_DEFAULT /
 *     ROLE).
 *
 * Pure — same inputs → same outputs, no I/O, no DI.
 */

import type { CarrierQuote } from '../../carriers';
import type { EffectiveRate } from '../../rates';

import type { CreateQuoteOptionInput } from '../repositories/quote.repository';

/**
 * Project a carrier's `CarrierQuote` and the resolver's
 * `EffectiveRate` into the persistence-layer shape. The carrier
 * contributes the base rate, service descriptor, transit window,
 * and metadata; the resolver contributes the margin + final
 * price + basis.
 *
 * Kept as a function (not a class) so the service can call it in
 * a `map(...)` without an intermediate handle.
 */
export function toQuoteOptionInput(
  carrierCode: string,
  quote: CarrierQuote,
  rate: EffectiveRate,
): CreateQuoteOptionInput {
  return {
    carrierCode,
    serviceCode: quote.serviceCode,
    serviceName: quote.serviceName,
    baseRate: rate.baseRate,
    margin: rate.margin,
    finalPrice: rate.finalPrice,
    effectiveRateBasis: rate.basis,
    estimatedTransitDaysMin: quote.estimatedTransitDays.min,
    estimatedTransitDaysMax: quote.estimatedTransitDays.max,
    meta: Object.keys(quote.meta).length === 0 ? null : quote.meta,
  };
}
