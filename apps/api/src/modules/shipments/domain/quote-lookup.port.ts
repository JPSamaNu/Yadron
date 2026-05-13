/**
 * `IQuoteOptionLookup` — port the shipments module consumes to
 * resolve a `QuoteOption` at purchase time (task 21.3).
 *
 * Design refs:
 *   - §1.8 — cross-subgraph integration runs through an explicit
 *     port; the shipments module does not import from the
 *     quoting module's internals.
 *   - §3.3 — purchase flow: the service loads a `QuoteOption`,
 *     asserts it has not expired, and stamps the carrier + cost
 *     context onto the persisted shipment.
 *
 * Requirement refs:
 *   - 8.7 / 10.2 — `QUOTE_EXPIRED` when the option is past its
 *     15-minute TTL or has already materialised.
 *   - 29.2 — the port ships with this module so the shipments
 *     surface compiles before the quoting module (task 20.x) lands.
 *     When quoting arrives, it binds a concrete implementation
 *     through the {@link QUOTE_OPTION_LOOKUP} token.
 */

import type { Money } from '../../../core/money/money';
import type {
  NormalizedAddress,
  PackageSpec,
} from '../../carriers';

/**
 * Resolved quote option handed to the shipment service. Shape
 * includes every field the shipment row needs to persist so the
 * service does not need a second round-trip.
 */
export interface QuoteOptionSnapshot {
  readonly id: string;
  readonly accountId: string;
  readonly userId: string;
  readonly carrierCode: string;
  readonly carrierCatalogId: string;
  readonly serviceCode: string;
  readonly cost: Money;
  readonly declaredValue: Money;
  readonly from: NormalizedAddress;
  readonly to: NormalizedAddress;
  readonly packages: readonly PackageSpec[];
  /** `createdAt + 15 minutes` — past this, the option is expired. */
  readonly expiresAt: Date;
  /**
   * Non-null once the option has materialised into a shipment. The
   * lookup returns the option regardless; the shipment service
   * rejects a second purchase attempt via
   * {@link QuoteExpiredError}.
   */
  readonly materializedShipmentId: string | null;
}

/**
 * Hexagonal port consumed by the shipments module. The quoting
 * module implements it once it lands (task 20.x); until then the
 * test suite binds a stub implementation.
 */
export interface IQuoteOptionLookup {
  /**
   * Resolve a quote option by id. Returns `null` when the option
   * does not exist. The shipments module layers its own
   * `ShipmentNotFoundError` on a null return when appropriate.
   */
  findById(id: string): Promise<QuoteOptionSnapshot | null>;

  /**
   * Mark the quote option as materialised into a shipment. Called
   * inside the same `$transaction` as the shipment insert so the
   * `UNIQUE(materializedShipmentId)` constraint and the `Shipment`
   * insert commit together (PBT: Property 13 — single materialization).
   *
   * Implementations must atomically check the option's current
   * state: a second call on the same option id with a different
   * `shipmentId` should raise a deterministic conflict (the
   * quoting module's concrete implementation will `UPDATE ...
   * WHERE materializedShipmentId IS NULL`).
   */
  markMaterialized(
    quoteOptionId: string,
    shipmentId: string,
    tx: unknown,
  ): Promise<void>;
}

/**
 * Nest DI token for the port. The quoting module binds a concrete
 * implementation; the shipments module depends on the token only.
 */
export const QUOTE_OPTION_LOOKUP = Symbol('IQuoteOptionLookup');
