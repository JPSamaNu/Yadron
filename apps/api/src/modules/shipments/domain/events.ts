/**
 * Outbox topic constants + event payload shapes for the
 * `shipments` module (tasks 21.3 / 21.5 / 21.6).
 *
 * Design refs:
 *   - §3.5 — the transactional outbox pattern. Every state change
 *     that triggers a side-effect outside the DB emits one of the
 *     topics below in the same `$transaction` as the domain write.
 *   - §3.3 — the shipment workflow: `shipment.requested_label`
 *     drives the BullMQ consumer that calls the carrier adapter;
 *     `shipment.exception` notifies the compensation surface;
 *     `shipment.cancelled` lands when a user cancels.
 *
 * Requirement refs:
 *   - 10.4 — the outbox queues the carrier work.
 *   - 10.5 — compensation emits `shipment.exception` for
 *     notification delivery.
 *   - 24.3 — at-least-once delivery with idempotent consumers.
 */

/**
 * Dotted topic names. Kept as a frozen object (rather than an
 * enum) so producers + consumers reach for the same string
 * literal and TypeScript narrows the value exactly. The drainer's
 * topic-routing table dispatches every `shipment.*` to the
 * `CARRIER` BullMQ queue (`outbox/topic-routing.ts`).
 */
export const SHIPMENT_TOPIC = Object.freeze({
  REQUESTED_LABEL: 'shipment.requested_label',
  EXCEPTION: 'shipment.exception',
  CANCELLED: 'shipment.cancelled',
} as const);

/**
 * Payload for {@link SHIPMENT_TOPIC.REQUESTED_LABEL} — the single
 * shipment id suffices. The BullMQ consumer loads the full row
 * from the DB so the payload never carries cost / address data
 * that could go stale between emit and consume.
 */
export interface ShipmentRequestedLabelPayload {
  readonly shipmentId: string;
  readonly carrierCode: string;
}

/**
 * Payload for {@link SHIPMENT_TOPIC.EXCEPTION} — emitted when the
 * carrier adapter raises a permanent failure (task 21.6) or any
 * other terminal error path lands the shipment in EXCEPTION.
 */
export interface ShipmentExceptionPayload {
  readonly shipmentId: string;
  readonly carrierCode: string;
  readonly failureReason: string;
  readonly compensated: boolean;
}

/**
 * Payload for {@link SHIPMENT_TOPIC.CANCELLED} — emitted by
 * `ShipmentService.cancel` (task 21.7).
 */
export interface ShipmentCancelledPayload {
  readonly shipmentId: string;
  readonly carrierCode: string;
  readonly reason: string | null;
}
