/**
 * Shipment finite-state machine (task 21.1).
 *
 * Design refs:
 *   - §3.3 — the purchase + cancel + compensation paths all flow
 *     through a single `Shipment` row whose `status` column drives
 *     both persistence and UI. This module enforces the legal
 *     transitions the rest of the platform relies on.
 *
 * Requirement refs:
 *   - 10.1 — the FSM itself.
 *   - 10.6 — cancellation available until IN_TRANSIT. The table
 *     below is the single place that rule lives; service + UI
 *     both consult {@link allowed}.
 *
 * Design decisions:
 *   - The transition table is a static frozen record so a typo in a
 *     state literal is a TypeScript compile error.
 *   - `allowed` is the pure predicate the service layer uses in
 *     guards; `assertTransition` throws the typed domain error when
 *     a transition is rejected so controllers surface the standard
 *     `ApiError` envelope.
 */

import type { ShipmentStatus } from './shipment-types';
import { ShipmentForbiddenTransitionError } from './errors';

/**
 * Canonical transition table.
 *
 * Layout: `{ from: [ ...reachable to-states ] }`. Every reachable
 * state is enumerated explicitly — "no transition" means the row
 * is terminal (DELIVERED) or stuck awaiting operator action
 * (CANCELLED). Adding a new state means one edit here.
 *
 * ```
 *      ┌──────┐
 *      │ DRAFT│
 *      └──┬───┘
 *         ▼
 *  ┌────────────────┐       ┌────────────┐
 *  │RESERVED_BALANCE│───────▶ CANCELLED  │
 *  └──────┬─────────┘       └────────────┘
 *         ▼
 *  ┌────────────────┐       ┌────────────┐
 *  │REQUESTED_LABEL │───────▶ EXCEPTION  │
 *  └──────┬─────────┘       └────────────┘
 *         ▼
 *  ┌────────────────┐       ┌────────────┐
 *  │  LABEL_READY   │───────▶ CANCELLED  │
 *  └──────┬─────────┘       └────────────┘
 *         ▼
 *  ┌────────────────┐       ┌────────────┐
 *  │   IN_TRANSIT   │───────▶ EXCEPTION  │  (cannot cancel)
 *  └──────┬─────────┘       └────────────┘
 *         ▼
 *  ┌────────────────┐
 *  │   DELIVERED    │   (terminal)
 *  └────────────────┘
 * ```
 */
export const SHIPMENT_FSM: Readonly<
  Record<ShipmentStatus, readonly ShipmentStatus[]>
> = Object.freeze({
  DRAFT: ['RESERVED_BALANCE', 'CANCELLED'],
  RESERVED_BALANCE: ['REQUESTED_LABEL', 'CANCELLED', 'EXCEPTION'],
  REQUESTED_LABEL: ['LABEL_READY', 'EXCEPTION'],
  // LABEL_READY allows cancellation — operator voids the label
  // out of band; the service layer calls `adapter.cancelLabel`
  // when the adapter advertises the capability (requirement 10.6).
  LABEL_READY: ['IN_TRANSIT', 'CANCELLED', 'EXCEPTION'],
  // Requirement 10.6 — once the carrier reports pickup, cancel
  // is no longer available. Only terminal + exception moves remain.
  IN_TRANSIT: ['DELIVERED', 'EXCEPTION'],
  DELIVERED: [],
  EXCEPTION: [],
  CANCELLED: [],
});

/**
 * Pure predicate — is `target` a legal next state from `current`?
 * Used by repositories / services in guards so consumers can
 * branch without catching an exception.
 */
export function allowed(
  current: ShipmentStatus,
  target: ShipmentStatus,
): boolean {
  return SHIPMENT_FSM[current].includes(target);
}

/**
 * Throwing variant of {@link allowed}. The service layer uses this
 * so controllers surface the standard `ApiError` envelope when a
 * caller attempts an illegal transition (e.g. cancelling an
 * IN_TRANSIT shipment).
 */
export function assertTransition(
  current: ShipmentStatus,
  target: ShipmentStatus,
  context?: Readonly<Record<string, unknown>>,
): void {
  if (!allowed(current, target)) {
    throw new ShipmentForbiddenTransitionError(
      `Shipment cannot transition from ${current} to ${target}.`,
      {
        from: current,
        to: target,
        allowed: SHIPMENT_FSM[current],
        ...(context ?? {}),
      },
    );
  }
}

/**
 * Terminal predicate — a shipment in a terminal state rejects
 * every transition. Useful for list views that need to hide
 * the "cancel" action without consulting the full FSM.
 */
export function isTerminal(current: ShipmentStatus): boolean {
  return SHIPMENT_FSM[current].length === 0;
}
