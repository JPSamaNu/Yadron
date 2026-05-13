/**
 * `IBalanceService` — port the shipments module (and every future
 * cost-bearing flow) consumes (task 21.4).
 *
 * Design refs:
 *   - §3.3 — P1 ships a stub adapter that always succeeds so the
 *     shipment purchase + compensation flow can be exercised end-
 *     to-end against the manual carrier. P3 (task 42.x) swaps the
 *     real balance service behind the same port with no caller
 *     changes (requirement 29.2 module boundary stability).
 *   - §1.8 — hexagonal-style port. Callers depend on the interface
 *     through the {@link BALANCE_SERVICE} DI token rather than on
 *     the concrete class, so the binding flips cleanly at wiring
 *     time.
 *
 * Requirement refs:
 *   - 10.2 — the label-purchase flow reserves balance in the same
 *     transaction as the shipment insert + outbox write.
 *   - 10.3 — a failure downstream rolls the reservation back via
 *     {@link IBalanceService.creditInTx}.
 *   - 12.2 — `idempotencyKey` prevents duplicate debits on retry.
 *   - 12.3 / 12.4 — PREPAID vs CREDIT accounts have different
 *     acceptance rules; the real service encodes them. The stub
 *     always accepts so P1 flows land cleanly.
 *   - 29.2 — interface stability; the shape here is what P3 will
 *     implement, not a convenience facade.
 */

import type { Prisma } from '@prisma/client';

import type { Money } from '../../../core/money/money';

/**
 * Input to {@link IBalanceService.debitInTx} / `creditInTx`. Shape
 * matches the design-doc `BalanceMovement` envelope so a P3 caller
 * sees the same input at the real service (no migration pain).
 */
export interface BalanceChangeInput {
  readonly accountId: string;
  readonly amount: Money;
  /**
   * Caller-supplied idempotency key. The real service rejects a
   * second call with the same `(accountId, idempotencyKey)` pair
   * with `BALANCE_DUPLICATE_IDEMPOTENCY_KEY` (requirement 12.2).
   * The stub accepts every call and logs the key for tracing.
   */
  readonly idempotencyKey: string;
  /**
   * Optional domain id the movement ties back to — shipment id for
   * label purchases, invoice id for CFDI-driven credits. Stored in
   * the movement row for audit.
   */
  readonly relatedId?: string;
}

/**
 * Result of a debit/credit call. Kept minimal at the port so the
 * stub need not fabricate movement ids; the real service returns
 * additional fields that the shipments module ignores.
 */
export interface BalanceChangeResult {
  readonly ok: true;
  /**
   * Movement id the real service persists. The stub returns a
   * deterministic sentinel so tests can assert on it without
   * coupling to UUID generation.
   */
  readonly movementId: string;
}

/**
 * Hexagonal port consumed by the shipments module. Mutating calls
 * ALWAYS run inside the caller's `Prisma.TransactionClient` so the
 * outbox / audit / domain writes remain atomic (design §3.5).
 */
export interface IBalanceService {
  /**
   * Reserve (PREPAID) or record (CREDIT) a debit against the
   * account's balance. The real service enforces the PREPAID
   * zero-floor + CREDIT limit rules; the stub always returns
   * `{ ok: true }` so P1 flows land without a balance subsystem.
   */
  debitInTx(
    tx: Prisma.TransactionClient,
    input: BalanceChangeInput,
  ): Promise<BalanceChangeResult>;

  /**
   * Compensate a previous debit. Used by the shipment compensation
   * path (task 21.6) when the carrier adapter raises a permanent
   * failure — the shipment moves to `EXCEPTION` and the balance is
   * returned in the same transaction.
   */
  creditInTx(
    tx: Prisma.TransactionClient,
    input: BalanceChangeInput,
  ): Promise<BalanceChangeResult>;
}

/**
 * Nest DI token for the port. The shipments module depends on the
 * token (not the concrete class) so the binding flips cleanly
 * when the real service arrives.
 */
export const BALANCE_SERVICE = Symbol('IBalanceService');
