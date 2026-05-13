/**
 * `BalanceModule` — P1 wiring for the balance subsystem stub
 * (task 21.4).
 *
 * Design refs:
 *   - §3.3 — P1 ships the shipment purchase flow against a balance
 *     stub; P3 swaps the real service in behind the same
 *     {@link BALANCE_SERVICE} token.
 *   - §4.2 — module layout (`src/modules/balance/`). The full
 *     module surface — movements, top-ups, adjustments — lands
 *     with the Phase-3 balance task (42.x).
 *
 * Binding:
 *   - {@link BALANCE_SERVICE} → {@link BalanceServiceStub}
 *     The stub is exported as a class too so unit tests can
 *     resolve it directly; production callers depend on the token.
 */

import { Global, Module } from '@nestjs/common';

import { BALANCE_SERVICE } from './domain/balance.port';
import { BalanceServiceStub } from './services/balance.service.stub';

@Global()
@Module({
  providers: [
    BalanceServiceStub,
    { provide: BALANCE_SERVICE, useExisting: BalanceServiceStub },
  ],
  exports: [BALANCE_SERVICE, BalanceServiceStub],
})
export class BalanceModule {}
