/**
 * `ShipmentsModule` — NestJS module wiring for the shipments
 * subsystem (tasks 21.1 – 21.11).
 *
 * Design refs:
 *   - §3.3 — the module owns the FSM, the transactional purchase
 *     flow, the outbox handler that drains
 *     `shipment.requested_label`, and the REST surface.
 *   - §4.2 — module layout (`src/modules/shipments/`).
 *
 * Dependency chain:
 *   - `PrismaModule` (global) — `$transaction` runner + the
 *     shipment + label repositories.
 *   - `AuditModule` (global) — `shipment.*` audit entries.
 *   - `OutboxModule` (global) — the publisher the purchase + cancel
 *     flows emit through; the drainer routes `shipment.*` topics to
 *     the `CARRIER` queue per the topic-routing table.
 *   - `CarriersModule` — `CarrierRegistry` + `CarrierCatalogService`
 *     consumed by the outbox handler and the service respectively.
 *   - `QuotingModule` — expiry helpers (`assertNotExpired`) the
 *     purchase flow relies on; the `QuoteOptionLookupAdapter` reads
 *     the `quote_option` row through Prisma.
 *   - `BalanceModule` — Phase-1 stub bound behind the
 *     {@link BALANCE_SERVICE} token.
 *   - `PermissionsModule` — the `@RequirePermission(...)` guard
 *     applied to every controller method.
 *
 * The outbox handler is registered as a provider but not yet wired
 * to a BullMQ `@Processor` — the drainer dispatches topics onto the
 * `CARRIER` queue; a follow-up task binds the consumer. Tests
 * invoke the handler directly through DI.
 */

import { Module } from '@nestjs/common';

import { AuditModule } from '../../audit/audit.module';
import { OutboxModule } from '../../outbox/outbox.module';
import { BalanceModule } from '../balance';
import { CarriersModule } from '../carriers';
import { PermissionsModule } from '../permissions';
import { QuotingModule } from '../quoting';

import { QuoteOptionLookupAdapter } from './adapters/quote-option-lookup.adapter';
import { ShipmentsController } from './controllers/shipments.controller';
import { QUOTE_OPTION_LOOKUP } from './domain/quote-lookup.port';
import { LabelRepository } from './repositories/label.repository';
import { ShipmentRepository } from './repositories/shipment.repository';
import { ShipmentOutboxHandler } from './services/shipment-outbox-handler';
import { ShipmentService } from './services/shipment.service';

@Module({
  imports: [
    AuditModule,
    OutboxModule,
    BalanceModule,
    CarriersModule,
    QuotingModule,
    PermissionsModule,
  ],
  controllers: [ShipmentsController],
  providers: [
    ShipmentRepository,
    LabelRepository,
    QuoteOptionLookupAdapter,
    { provide: QUOTE_OPTION_LOOKUP, useExisting: QuoteOptionLookupAdapter },
    ShipmentService,
    ShipmentOutboxHandler,
  ],
  exports: [
    ShipmentService,
    ShipmentOutboxHandler,
    ShipmentRepository,
    LabelRepository,
  ],
})
export class ShipmentsModule {}
