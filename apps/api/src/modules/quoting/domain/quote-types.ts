/**
 * Domain types for the `quoting` module (tasks 20.1 – 20.6).
 *
 * Plain, framework-agnostic value shapes every service, repository,
 * and controller in the module agrees on. No NestJS decorators, no
 * Prisma imports — same pattern as `addresses/domain/address-types.ts`
 * and `carriers/domain/types.ts`.
 *
 * Design refs:
 *   - §3.3 — the `Quoting_Service` owns the persisted representation
 *     of a multi-carrier quote + every option the fanout produced.
 *   - §1.18 — every monetary value flows as `Money`; the persistence
 *     layer decomposes into `(amount, currency)` pairs.
 *
 * Requirement refs:
 *   - 8.1 — inputs (`from`, `to`, `packages`, `declaredValue`) are
 *     captured on the parent `Quote` row.
 *   - 8.5 — `finalPrice = baseRate + margin` lands on every
 *     `QuoteOption`.
 *   - 8.6 — options stay queryable until `expiresAt`.
 *   - 8.7 — `QUOTE_EXPIRY_MINUTES` is the canonical freshness
 *     window the shipments module enforces at purchase time.
 */

import type { Money } from '../../../core/money/money';
import type {
  NormalizedAddress,
  PackageSpec,
} from '../../carriers';
import type { EffectiveRateBasis } from '../../rates';

/**
 * Canonical expiry window for a `Quote` (requirement 8.7). Exposed
 * as a `const` so unit tests and the shipments module can assert
 * against the same value without re-deriving it.
 */
export const QUOTE_EXPIRY_MINUTES = 15;

/**
 * Lifecycle status for a `Quote` row. Matches the `quote_status`
 * enum defined in the Prisma schema.
 *
 * - `PENDING` — reserved for a future async pipeline (Phase 2+).
 *   The MVP fanout runs synchronously and persists `READY` rows
 *   directly.
 * - `READY`   — fanout completed; options are queryable.
 * - `EXPIRED` — `expiresAt` has elapsed. The `assertNotExpired`
 *   helper flips the status lazily on the next read.
 */
export type QuoteStatus = 'PENDING' | 'READY' | 'EXPIRED';

/**
 * Persisted representation of a quote request. Mirrors the
 * `Quote` Prisma model with every value already translated into
 * runtime shapes — `Money` for the declared value, `Date` for the
 * timestamps, `NormalizedAddress` for the snapshots.
 */
export interface Quote {
  readonly id: string;
  readonly accountId: string;
  readonly userId: string;
  readonly from: NormalizedAddress;
  readonly to: NormalizedAddress;
  readonly packages: readonly PackageSpec[];
  readonly declaredValue: Money;
  readonly status: QuoteStatus;
  readonly expiresAt: Date;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly options: readonly QuoteOption[];
}

/**
 * One carrier / service option on a `Quote`. The fanout writes one
 * row per successful `ICarrierAdapter.quote` result; failing or
 * timing-out carriers simply do not produce a row.
 */
export interface QuoteOption {
  readonly id: string;
  readonly quoteId: string;
  readonly carrierCode: string;
  readonly serviceCode: string;
  readonly serviceName: string;
  /** Carrier's raw quote before margin. */
  readonly baseRate: Money;
  /** Margin added by `RateResolverService`. */
  readonly margin: Money;
  /** `baseRate + margin`, same currency. */
  readonly finalPrice: Money;
  /** Which resolution layer produced the margin. */
  readonly effectiveRateBasis: EffectiveRateBasis;
  readonly estimatedTransitDaysMin: number;
  readonly estimatedTransitDaysMax: number;
  readonly meta: Readonly<Record<string, string>> | null;
  readonly createdAt: Date;
}
