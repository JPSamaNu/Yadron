/**
 * `BalanceServiceStub` — P1 implementation of {@link IBalanceService}
 * that always succeeds (task 21.4).
 *
 * Design refs:
 *   - §3.3 — P1 ships the shipment FSM + purchase flow + carrier
 *     adapters. The real balance service lands in P3 (task 42.x)
 *     with PREPAID / CREDIT enforcement + movement persistence.
 *     This stub sits behind the same {@link BALANCE_SERVICE} token
 *     so the swap is a wiring change, not a caller change.
 *
 * Requirement refs:
 *   - 10.2 (scaffold) — the label-purchase flow needs a balance
 *     debit inside its `$transaction`. P1 flows against this stub
 *     so the shipment surface works end-to-end.
 *   - 29.2 — module boundary stability. The caller contract below
 *     is what P3 will implement; behaviour changes (PREPAID reject,
 *     idempotency rejection) land there, not here.
 *
 * The stub intentionally:
 *   - Does not persist anything. P1 has no `balance_movement` table;
 *     the migration lands in P3.
 *   - Logs every debit / credit intent at `log` level so an
 *     integration-test run can assert the shipment flow reached
 *     the balance step without booting the real service.
 *   - Returns a deterministic sentinel `movementId` keyed on the
 *     idempotency key so tests can assert on it.
 */

import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import type {
  BalanceChangeInput,
  BalanceChangeResult,
  IBalanceService,
} from '../domain/balance.port';

@Injectable()
export class BalanceServiceStub implements IBalanceService {
  private readonly logger = new Logger(BalanceServiceStub.name);

  async debitInTx(
    _tx: Prisma.TransactionClient,
    input: BalanceChangeInput,
  ): Promise<BalanceChangeResult> {
    this.logger.log(
      `[STUB] debit accepted — account=${input.accountId} ` +
        `amount=${input.amount.toJSON().amount} ${input.amount.currency} ` +
        `idempotencyKey=${input.idempotencyKey}` +
        (input.relatedId !== undefined ? ` relatedId=${input.relatedId}` : ''),
    );
    return { ok: true, movementId: `stub-debit:${input.idempotencyKey}` };
  }

  async creditInTx(
    _tx: Prisma.TransactionClient,
    input: BalanceChangeInput,
  ): Promise<BalanceChangeResult> {
    this.logger.log(
      `[STUB] credit accepted — account=${input.accountId} ` +
        `amount=${input.amount.toJSON().amount} ${input.amount.currency} ` +
        `idempotencyKey=${input.idempotencyKey}` +
        (input.relatedId !== undefined ? ` relatedId=${input.relatedId}` : ''),
    );
    return { ok: true, movementId: `stub-credit:${input.idempotencyKey}` };
  }
}
