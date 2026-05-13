/**
 * Domain types for the `carriers` module (task 18.1).
 *
 * Plain, framework-agnostic value shapes every adapter, registry,
 * service, and repository in the module agrees on. No NestJS
 * decorators, no Prisma imports — same pattern as
 * `addresses/domain/address-types.ts`.
 *
 * Design refs:
 *   - §3.3 — `ICarrierAdapter` is the single extensibility point for
 *     every integrated paquetería. The types here are the vocabulary
 *     that contract speaks in.
 *   - §1.18 — monetary values flow as `Money` value objects so every
 *     arithmetic step stays in exact minor units.
 *
 * Requirement refs:
 *   - 7.1 — uniform `ICarrierAdapter` contract across API / manual
 *     carriers.
 *   - 7.6 — `quote` returns zero or more `CarrierQuote` options; an
 *     empty result means "no service for this lane", not an error.
 *   - 7.7 — `purchaseLabel` returns a `CarrierLabel` containing the
 *     printable bytes + tracking number + actual cost.
 *   - 7.8 — `fetchTracking` + `parseWebhook` surface the carrier's
 *     canonical `TrackingEvent` stream.
 */

import type { Money } from '../../../core/money/money';

/**
 * Capabilities a carrier adapter self-declares. The registry filters
 * adapters by capability so quoting / purchasing / tracking only fan
 * out to adapters that actually implement the relevant path
 * (requirement 7.2, task 18.2).
 */
export enum CarrierCapability {
  QUOTE = 'QUOTE',
  PURCHASE_LABEL = 'PURCHASE_LABEL',
  TRACK = 'TRACK',
  CANCEL = 'CANCEL',
  WEBHOOK = 'WEBHOOK',
}

/**
 * Minimal normalised address shape every adapter sees. Mirrors the
 * fields the `addresses` module persists on `Address` so the quoting
 * orchestrator can flow an address-book row straight through to the
 * adapter without a translation layer.
 */
export interface NormalizedAddress {
  readonly countryCode: string;
  readonly postalCode: string;
  readonly state: string;
  readonly municipality: string;
  readonly colonia?: string | undefined;
  readonly street?: string | undefined;
  readonly numExt?: string | undefined;
  readonly numInt?: string | undefined;
  readonly recipientName?: string | undefined;
  readonly phone?: string | undefined;
  readonly email?: string | undefined;
  readonly latitude?: string | null | undefined;
  readonly longitude?: string | null | undefined;
}

/**
 * One package declared on a shipment. `weightKg` is the single
 * scalar every rate card keys on today; dimensional weight is a
 * Phase 3 concern that will layer on top without changing this
 * shape (dimensions stay optional for that reason).
 */
export interface PackageSpec {
  readonly weightKg: number;
  readonly lengthCm?: number | undefined;
  readonly widthCm?: number | undefined;
  readonly heightCm?: number | undefined;
  readonly declaredValue?: Money | undefined;
  readonly description?: string | undefined;
}

/**
 * Input to `ICarrierAdapter.quote`. `declaredValue` carries the
 * summed declared value of every package so adapters that do not
 * support per-package declaration still have the top-line figure.
 */
export interface QuoteInput {
  readonly from: NormalizedAddress;
  readonly to: NormalizedAddress;
  readonly packages: readonly PackageSpec[];
  readonly declaredValue: Money;
  readonly desiredDeliveryDate?: Date | undefined;
}

/** Estimated transit window returned in every quote. */
export interface TransitWindow {
  readonly min: number;
  readonly max: number;
}

/**
 * One quote option returned by the adapter. A single `quote(...)`
 * call may return multiple options (e.g. FedEx Express vs FedEx
 * Ground); the quoting orchestrator fans them into the caller's
 * multi-carrier list.
 */
export interface CarrierQuote {
  readonly serviceCode: string;
  readonly serviceName: string;
  readonly cost: Money;
  readonly estimatedTransitDays: TransitWindow;
  readonly meta: Readonly<Record<string, string>>;
}

/**
 * Input to `ICarrierAdapter.purchaseLabel`. `shipmentId` is the
 * platform-side identifier that later correlates the carrier
 * reference to our domain row; `quotedCost` is the figure the
 * adapter quoted (manual adapters echo it back as `actualCost`).
 */
export interface PurchaseLabelInput {
  readonly shipmentId: string;
  readonly serviceCode: string;
  readonly from: NormalizedAddress;
  readonly to: NormalizedAddress;
  readonly packages: readonly PackageSpec[];
  readonly declaredValue: Money;
  readonly quotedCost: Money;
  readonly meta?: Readonly<Record<string, string>> | undefined;
}

/** Formats the carrier returns on a printed label. */
export type LabelFormat = 'PDF' | 'ZPL' | 'PNG';

/**
 * Output of `ICarrierAdapter.purchaseLabel`. `labelBytes` is the
 * opaque blob the UI renders / prints; `trackingNumber` is what the
 * user sees + the tracking workflow polls on.
 */
export interface CarrierLabel {
  readonly labelFormat: LabelFormat;
  readonly labelBytes: Buffer;
  readonly trackingNumber: string;
  readonly carrierReference: string;
  readonly actualCost: Money;
}

/** Canonical tracking event status codes. */
export type TrackingStatus =
  | 'CREATED'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'EXCEPTION'
  | 'RETURNED'
  | 'CANCELLED';

/**
 * One event in the carrier's tracking stream. Adapters normalise the
 * carrier's native status codes into {@link TrackingStatus}; the raw
 * carrier code stays in `rawStatus` for audit.
 */
export interface TrackingEvent {
  readonly trackingNumber: string;
  readonly status: TrackingStatus;
  readonly rawStatus: string;
  readonly description: string;
  readonly occurredAt: Date;
  readonly location?: string | undefined;
  readonly meta?: Readonly<Record<string, string>> | undefined;
}

/**
 * Payload enqueued on {@link IManualLabelQueue} when a manual-rate
 * adapter materialises a purchase. The operator dequeues these out
 * of band and prints / dispatches the label physically.
 *
 * Task 18.5 — `purchaseLabel` returns a placeholder
 * `MANUAL-<shipmentId>` tracking number; the real carrier reference
 * is reconciled on the shipment once the operator completes the
 * manual step.
 */
export interface ManualLabelRequest {
  readonly shipmentId: string;
  readonly carrierCode: string;
  readonly serviceCode: string;
  readonly from: NormalizedAddress;
  readonly to: NormalizedAddress;
  readonly packages: readonly PackageSpec[];
  readonly quotedCost: Money;
  readonly enqueuedAt: Date;
  readonly meta?: Readonly<Record<string, string>> | undefined;
}

/**
 * Sum the declared weight of every package in kilograms. Exposed at
 * the module boundary because several adapters (manual-rate + every
 * MVP carrier) key on total weight to pick a rate row.
 */
export function totalWeightKg(packages: readonly PackageSpec[]): number {
  return packages.reduce(
    (acc, pkg) => acc + (Number.isFinite(pkg.weightKg) ? pkg.weightKg : 0),
    0,
  );
}
