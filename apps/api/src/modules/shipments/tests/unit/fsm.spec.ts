/**
 * Unit tests for the shipment FSM (task 21.1).
 *
 * Requirement refs:
 *   - 10.1 — every legal transition is reachable via `allowed`
 *     / `assertTransition`; every illegal one throws.
 *   - 10.6 — cancelling is not available from `IN_TRANSIT` or
 *     any terminal state.
 */

import { describe, expect, it } from 'vitest';

import {
  allowed,
  assertTransition,
  isTerminal,
  SHIPMENT_FSM,
} from '../../domain/fsm';
import { ShipmentForbiddenTransitionError } from '../../domain/errors';
import type { ShipmentStatus } from '../../domain/shipment-types';

const ALL_STATES: readonly ShipmentStatus[] = [
  'DRAFT',
  'RESERVED_BALANCE',
  'REQUESTED_LABEL',
  'LABEL_READY',
  'IN_TRANSIT',
  'DELIVERED',
  'EXCEPTION',
  'CANCELLED',
];

describe('shipment FSM', () => {
  it('mirrors the table — every state reaches exactly its listed successors', () => {
    for (const from of ALL_STATES) {
      const reachable = new Set(SHIPMENT_FSM[from]);
      for (const to of ALL_STATES) {
        expect(allowed(from, to)).toBe(reachable.has(to));
      }
    }
  });

  it('allows the happy-path label flow', () => {
    expect(allowed('DRAFT', 'RESERVED_BALANCE')).toBe(true);
    expect(allowed('RESERVED_BALANCE', 'REQUESTED_LABEL')).toBe(true);
    expect(allowed('REQUESTED_LABEL', 'LABEL_READY')).toBe(true);
    expect(allowed('LABEL_READY', 'IN_TRANSIT')).toBe(true);
    expect(allowed('IN_TRANSIT', 'DELIVERED')).toBe(true);
  });

  it('allows cancellation from DRAFT, RESERVED_BALANCE, and LABEL_READY', () => {
    expect(allowed('DRAFT', 'CANCELLED')).toBe(true);
    expect(allowed('RESERVED_BALANCE', 'CANCELLED')).toBe(true);
    expect(allowed('LABEL_READY', 'CANCELLED')).toBe(true);
  });

  it('forbids cancellation from IN_TRANSIT onward (requirement 10.6)', () => {
    expect(allowed('IN_TRANSIT', 'CANCELLED')).toBe(false);
    expect(allowed('DELIVERED', 'CANCELLED')).toBe(false);
    expect(allowed('EXCEPTION', 'CANCELLED')).toBe(false);
  });

  it('never allows going backwards from DELIVERED', () => {
    for (const to of ALL_STATES) {
      expect(allowed('DELIVERED', to)).toBe(false);
    }
    expect(isTerminal('DELIVERED')).toBe(true);
  });

  it('marks CANCELLED, DELIVERED, and EXCEPTION as terminal', () => {
    expect(isTerminal('CANCELLED')).toBe(true);
    expect(isTerminal('DELIVERED')).toBe(true);
    expect(isTerminal('EXCEPTION')).toBe(true);
    expect(isTerminal('DRAFT')).toBe(false);
    expect(isTerminal('RESERVED_BALANCE')).toBe(false);
    expect(isTerminal('LABEL_READY')).toBe(false);
  });

  it('assertTransition is a no-op for legal edges', () => {
    expect(() => assertTransition('DRAFT', 'RESERVED_BALANCE')).not.toThrow();
    expect(() => assertTransition('LABEL_READY', 'CANCELLED')).not.toThrow();
  });

  it('assertTransition throws ShipmentForbiddenTransitionError for illegal edges', () => {
    expect(() => assertTransition('DELIVERED', 'CANCELLED')).toThrow(
      ShipmentForbiddenTransitionError,
    );
    expect(() => assertTransition('IN_TRANSIT', 'CANCELLED')).toThrow(
      ShipmentForbiddenTransitionError,
    );
  });

  it('assertTransition carries from/to/allowed on the error details', () => {
    let captured: unknown;
    try {
      assertTransition('IN_TRANSIT', 'CANCELLED', { shipmentId: 's1' });
    } catch (err) {
      captured = err;
    }
    expect(captured).toBeInstanceOf(ShipmentForbiddenTransitionError);
    expect((captured as ShipmentForbiddenTransitionError).details).toMatchObject({
      from: 'IN_TRANSIT',
      to: 'CANCELLED',
      shipmentId: 's1',
    });
    expect(
      (captured as ShipmentForbiddenTransitionError).details?.['allowed'],
    ).toEqual(SHIPMENT_FSM.IN_TRANSIT);
  });
});
