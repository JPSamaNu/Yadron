/**
 * `ICarrierAdapter` — the uniform port every paquetería integration
 * implements (task 18.1).
 *
 * Design refs:
 *   - §3.3 — "new carrier = new adapter file + two catalog rows +
 *     configure rate card. Zero core code changes." This is the
 *     contract that promise rests on.
 *   - §1.8 — hexagonal-style port. The Nest DI `CARRIER_ADAPTERS`
 *     token exposes an array of every registered adapter so the
 *     {@link CarrierRegistry} can boot-time register them all.
 *
 * Requirement refs:
 *   - 7.1 — uniform interface across API carriers (FedEx / Estafeta /
 *     DHL) and manual-rate carriers (stand-in adapters backed by a
 *     local rate table).
 *   - 7.6 — `quote(...)` returns 0..N quotes. Empty means "no
 *     service for this lane", never an error.
 *   - 7.7 — `purchaseLabel(...)` returns a printable label plus the
 *     authoritative `trackingNumber`.
 *   - 7.8 — `fetchTracking(...)` returns the canonical event stream
 *     for a shipment; `parseWebhook(...)` returns the same shape
 *     from a raw carrier push.
 *
 * Implementations:
 *   - {@link ApiCarrierAdapter} — common concerns for carriers with
 *     an HTTP API (retry, breaker, logging, tracing).
 *   - {@link ManualRateCarrierAdapter} — quotes via a local rate
 *     card, enqueues a manual label request for operator pickup.
 */

import type {
  CarrierCapability,
  CarrierLabel,
  CarrierQuote,
  PurchaseLabelInput,
  QuoteInput,
  TrackingEvent,
} from './types';

/**
 * Raw header bag handed to `parseWebhook`. Adapters may use headers
 * to authenticate the push (HMAC signatures on a `X-Carrier-Signature`
 * header, for example). Typed as `unknown`-safe to keep the contract
 * transport-agnostic.
 */
export type WebhookHeaders = Readonly<Record<string, string | undefined>>;

/**
 * The single port every paquetería implements. Two adapter base
 * classes satisfy it today ({@link ApiCarrierAdapter},
 * {@link ManualRateCarrierAdapter}); Phase 3 integrations plug in
 * concrete subclasses without touching the quoting / shipments /
 * tracking orchestrators.
 */
export interface ICarrierAdapter {
  /**
   * Stable string identifier — matches the row in the `carrier_catalog`
   * table (e.g. `yadron-internal`, `fedex`, `estafeta`). The registry
   * rejects duplicate registrations keyed on this field
   * (requirement 7.2, task 18.2).
   */
  readonly carrierCode: string;

  /**
   * What the adapter can do. The registry filters adapters by
   * capability so quoting fans out only to adapters advertising
   * `QUOTE`, tracking only polls those advertising `TRACK`, and so
   * on. Typed as a readonly list so the registry can iterate without
   * defensive copies.
   */
  readonly capabilities: readonly CarrierCapability[];

  /**
   * Request quotes for a lane / package set. Returns zero or more
   * `CarrierQuote` options. Empty means "no service", not a failure;
   * adapters throw `CarrierError` only on truly exceptional
   * conditions (unreachable, auth failure, invalid address).
   */
  quote(input: QuoteInput): Promise<CarrierQuote[]>;

  /**
   * Materialise the selected quote into a printable label. Manual
   * adapters return a placeholder `MANUAL-<shipmentId>` tracking
   * number (task 18.5); API adapters return the carrier's
   * authoritative identifier.
   */
  purchaseLabel(input: PurchaseLabelInput): Promise<CarrierLabel>;

  /**
   * Cancel a previously purchased label. Carriers that do not
   * support cancellation throw
   * `CarrierError(CarrierErrorCode.CARRIER_SERVICE_UNAVAILABLE)`.
   */
  cancelLabel(trackingNumber: string): Promise<void>;

  /**
   * Poll the carrier for the latest tracking events for the given
   * `trackingNumber`. Returns an empty array when there are no new
   * events; adapters must always return the stream in ascending
   * `occurredAt` order.
   */
  fetchTracking(trackingNumber: string): Promise<TrackingEvent[]>;

  /**
   * Parse a raw webhook push into zero or more canonical
   * {@link TrackingEvent}s. Implementations should:
   *   - return `[]` when the payload is not relevant to this carrier
   *     (e.g. the webhook route is shared across providers);
   *   - throw `CarrierError(CARRIER_AUTH_FAILED)` when the header
   *     signature does not validate (adapters that sign webhooks
   *     must not silently swallow an invalid signature).
   */
  parseWebhook(
    headers: WebhookHeaders,
    body: unknown,
  ): Promise<TrackingEvent[]>;
}

/**
 * Nest DI token for the array of adapters a module registers at
 * bootstrap. The {@link CarrierRegistry} reads it in `onModuleInit`
 * so adapter registration is wiring-time rather than runtime.
 *
 * Modules (e.g. `CarriersModule`) use `useFactory` or `useValue` to
 * populate the array:
 *
 * ```ts
 * {
 *   provide: CARRIER_ADAPTERS,
 *   useFactory: (yadronInternal: YadronInternalAdapter) =>
 *     [yadronInternal],
 *   inject: [YadronInternalAdapter],
 * }
 * ```
 */
export const CARRIER_ADAPTERS = Symbol('CARRIER_ADAPTERS');
