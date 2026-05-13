/**
 * `CarriersModule` — NestJS module for the carriers subsystem
 * (tasks 18.1 – 18.9).
 *
 * Design refs:
 *   - §3.3 — the module owns the `ICarrierAdapter` contract, the
 *     adapter registry, the catalog + rate-card surface, and the
 *     manual-label queue.
 *   - §4.2 — module layout (`src/modules/carriers/`).
 *
 * Dependency chain:
 *   - `HttpClientModule` (global) — `ApiCarrierAdapter` routes
 *     outbound traffic through it.
 *   - `PrismaModule` (global) — repositories read/write the catalog
 *     + rate-card tables.
 *
 * Adapter registration pattern:
 *   - Every carrier adapter is registered as a standalone
 *     `@Injectable()` provider so Nest can resolve its dependencies
 *     normally.
 *   - The {@link CARRIER_ADAPTERS} factory assembles the list and
 *     hands it to {@link CarrierRegistry} which registers each
 *     adapter at `onModuleInit`. Adding a new carrier = add an
 *     import of its provider + include it in the factory.
 *
 * The `InMemoryManualLabelQueue` is the Phase-1 binding for the
 * manual-label port. Phase 2 swaps it for a BullMQ-backed
 * implementation by rebinding the `MANUAL_LABEL_QUEUE` token here.
 */

import { Module } from '@nestjs/common';

import { YadronInternalAdapter } from './adapters/yadron-internal-adapter';
import {
  InMemoryManualLabelQueue,
  MANUAL_LABEL_QUEUE,
} from './adapters/manual-label-queue.port';
import { CARRIER_ADAPTERS, type ICarrierAdapter } from './domain/carrier-adapter';
import { CarrierCatalogRepository } from './repositories/carrier-catalog.repository';
import { CarrierRateCardRepository } from './repositories/carrier-rate-card.repository';
import { CarrierRateRowRepository } from './repositories/carrier-rate-row.repository';
import { CarrierCatalogService } from './services/carrier-catalog.service';
import { CarrierRateCardService } from './services/carrier-rate-card.service';
import { CarrierRegistry } from './services/carrier-registry.service';

@Module({
  providers: [
    // Repositories
    CarrierCatalogRepository,
    CarrierRateCardRepository,
    CarrierRateRowRepository,
    // Services
    CarrierCatalogService,
    CarrierRateCardService,
    CarrierRegistry,
    // Adapters
    YadronInternalAdapter,
    // Manual-label queue port — Phase 1 in-memory implementation.
    // `InMemoryManualLabelQueue` is bound once as a class provider;
    // the `MANUAL_LABEL_QUEUE` token is an alias that resolves to the
    // same singleton so the manual adapters (via token) and tests /
    // backoffice inspection (via class) see the same queue.
    InMemoryManualLabelQueue,
    {
      provide: MANUAL_LABEL_QUEUE,
      useExisting: InMemoryManualLabelQueue,
    },
    // Adapter registry wiring
    {
      provide: CARRIER_ADAPTERS,
      useFactory: (
        yadronInternal: YadronInternalAdapter,
      ): readonly ICarrierAdapter[] => [yadronInternal],
      inject: [YadronInternalAdapter],
    },
  ],
  exports: [
    CarrierCatalogService,
    CarrierRateCardService,
    CarrierRegistry,
    CarrierCatalogRepository,
    CarrierRateCardRepository,
    CarrierRateRowRepository,
    MANUAL_LABEL_QUEUE,
    InMemoryManualLabelQueue,
    YadronInternalAdapter,
  ],
})
export class CarriersModule {}
