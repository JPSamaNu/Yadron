/**
 * Public barrel for the `src/modules/balance` module (task 21.4).
 *
 * P1 surface is intentionally narrow: the `IBalanceService` port,
 * its DI token, and the Phase-1 stub class. The full module
 * surface — movements, top-ups, adjustments, CFDI credit flow —
 * lands with the Phase-3 balance task (42.x).
 */

export { BalanceModule } from './balance.module';
export {
  BALANCE_SERVICE,
  type BalanceChangeInput,
  type BalanceChangeResult,
  type IBalanceService,
} from './domain/balance.port';
export { BalanceServiceStub } from './services/balance.service.stub';
