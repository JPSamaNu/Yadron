/**
 * `QuotingModule` — NestJS module for the quoting subsystem
 * (tasks 20.1 – 20.6, 20.10).
 *
 * Design refs:
 *   - §3.3 — the module owns the multi-carrier fanout, the
 *     effective-rate application step, and the persisted
 *     `Quote` + `QuoteOption` surface.
 *   - §4.2 — module layout (`src/modules/quoting/`).
 *
 * Dependency chain:
 *   - `PrismaModule` (global) — `QuoteRepository` +
 *     `$transaction` in `QuotingService`.
 *   - `AuditModule` (global) — `quote.created` entries.
 *   - `CarriersModule` — `CarrierCatalogService` +
 *     `CarrierRegistry` (adapter dispatch).
 *   - `RatesModule` — `RateResolverService` (effective-rate
 *     application).
 *   - `PermissionsModule` — `@RequirePermission(...)` decorators
 *     on every controller handler.
 */

import { Module } from '@nestjs/common';

import { CarriersModule } from '../carriers/carriers.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { RatesModule } from '../rates/rates.module';

import { QuotesController } from './controllers/quotes.controller';
import { QuoteRepository } from './repositories/quote.repository';
import { EligibilityService } from './services/eligibility.service';
import { QuoteExpiryService } from './services/quote-expiry.service';
import { QuotingService } from './services/quoting.service';

@Module({
  imports: [CarriersModule, RatesModule, PermissionsModule],
  controllers: [QuotesController],
  providers: [
    QuoteRepository,
    EligibilityService,
    QuoteExpiryService,
    QuotingService,
  ],
  exports: [
    QuotingService,
    QuoteExpiryService,
    QuoteRepository,
    EligibilityService,
  ],
})
export class QuotingModule {}
