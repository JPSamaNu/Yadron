/**
 * Domain types for the `shipments` module (tasks 21.1 / 21.2).
 *
 * Plain, framework-agnostic value shapes. The module's service,
 * repository, controller, and outbox handler all agree on these —
 * no NestJS decorators, no Prisma imports — same pattern as the
 * `carriers` / `addresses` modules.
 *
 * Design refs:
 *   - §2.1 — the Shipment + Label persistence model.
 *   - §3.3 — every purchase + cancel + compensation path flows
 *     through the single `Shipment` row; the status enum drives
 *     both the FSM and the UI.
 *
 * Requirement refs:
 *   - 10.1 — FSM-backed shipment states.
 *   - 10.2 / 10.3 — transactional purchase flow keyed on
 *     `quoteOptionId`.
 *   - 10.4 — label record produced when the carrier materialises
 *     the shipment.
 *   - 10.6 — cancellation is available until the shipment enters
 *     `IN_TRANSIT`.
 */

import type { Money } from '../../../core/money/money';
import type {
  LabelFormat,
  NormalizedAddress,
  PackageSpec,
} from '../../carriers';

/**
 * Shipment FSM states (requirement 10.1, design §3.3).
 *
 * | State              | Meaning                                                   |
 * | ------------------ | --------------------------------------------------------- |
 * | `DRAFT`            | Placeholder — reserved for future "save quote" flows.     |
 * | `RESERVED_BALANCE` | Balance debited / reserved; outbox pending carrier call.  |
 * | `REQUESTED_LABEL`  | Outbox drained; carrier adapter currently working.        |
 * | `LABEL_READY`      | Adapter returned a printable label; tracking pending.     |
 * | `IN_TRANSIT`       | Carrier reports the label was picked up.                  |
 * | `DELIVERED`        | Carrier reports final delivery.                           |
 * | `EXCEPTION`        | Permanent carrier failure or compensated purchase.        |
 * | `CANCELLED`        | User cancellation before IN_TRANSIT.                      |
 */
export type ShipmentStatus =
  | 'DRAFT'
  | 'RESERVED_BALANCE'
  | 'REQUESTED_LABEL'
  | 'LABEL_READY'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'EXCEPTION'
  | 'CANCELLED';

/**
 * Formats the carrier returns on a printed label — mirrors
 * `LabelFormat` from the carriers module so a label row round-trips
 * through both modules without a translation step.
 */
export type ShipmentLabelFormat = LabelFormat;

/**
 * Materialised shipment — the shape `ShipmentRepository` returns
 * and `ShipmentService` hands back to every caller.
 *
 * `declaredValue` and `cost` flow as `Money` value objects so every
 * arithmetic step stays in bigint minor units (design §1.18); the
 * Prisma row stores them as a `(amount, currency)` pair.
 */
export interface Shipment {
  readonly id: string;
  readonly accountId: string;
  readonly userId: string;
  readonly status: ShipmentStatus;
  readonly quoteOptionId: string | null;
  readonly carrierCode: string;
  readonly carrierCatalogId: string;
  readonly serviceCode: string;
  readonly fromAddress: NormalizedAddress;
  readonly toAddress: NormalizedAddress;
  readonly packages: readonly PackageSpec[];
  readonly declaredValue: Money;
  readonly cost: Money;
  readonly trackingNumber: string | null;
  readonly failureReason: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/**
 * Label row tied to a shipment. One-to-one — the DB enforces this
 * via `UNIQUE(shipment_id)`.
 */
export interface Label {
  readonly id: string;
  readonly shipmentId: string;
  readonly format: ShipmentLabelFormat;
  readonly storageKey: string;
  readonly trackingNumber: string;
  readonly carrierReference: string;
  readonly createdAt: Date;
}

/**
 * Input for `ShipmentService.purchaseLabel`. The service loads the
 * quote option, validates it, and stamps the cost + carrier context
 * onto the persisted shipment. Callers only ever pass the option id
 * (the authoritative pricing + lane data lives on the quote option).
 */
export interface PurchaseLabelServiceInput {
  readonly quoteOptionId: string;
  readonly accountId: string;
  readonly actorUserId: string;
}

/**
 * Repository-level insert shape. Mirrors the DB column set without
 * the FSM transition guardrails — the service layer validates those
 * before calling the repository.
 */
export interface ShipmentInsertInput {
  readonly id: string;
  readonly accountId: string;
  readonly userId: string;
  readonly status: ShipmentStatus;
  readonly quoteOptionId: string | null;
  readonly carrierCode: string;
  readonly carrierCatalogId: string;
  readonly serviceCode: string;
  readonly fromAddress: NormalizedAddress;
  readonly toAddress: NormalizedAddress;
  readonly packages: readonly PackageSpec[];
  readonly declaredValue: Money;
  readonly cost: Money;
}

/**
 * Label row insert shape. Created by the outbox handler once the
 * carrier adapter returns a `CarrierLabel`.
 */
export interface LabelInsertInput {
  readonly id: string;
  readonly shipmentId: string;
  readonly format: ShipmentLabelFormat;
  readonly storageKey: string;
  readonly trackingNumber: string;
  readonly carrierReference: string;
}

/**
 * Stub input for the Phase-1 `BalanceService.debitInTx` port.
 * Mirrors the shape the real service (Phase 3) will expose so the
 * shipment flow does not change when the stub is replaced.
 */
export interface BalanceDebitInput {
  readonly accountId: string;
  readonly amount: Money;
  readonly idempotencyKey: string;
  readonly relatedId?: string;
}

/** Same shape as debit but for the compensation path. */
export type BalanceCreditInput = BalanceDebitInput;
