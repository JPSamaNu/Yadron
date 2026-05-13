/**
 * Public barrel for the `src/modules/carriers` module (tasks
 * 18.1 – 18.9).
 *
 * Design refs:
 *   - §3.3 — the module owns the `ICarrierAdapter` contract, the
 *     adapter registry, the catalog + rate-card surface, and the
 *     manual-label queue port.
 *   - §1.8 / §5 — `boundaries/no-private` ESLint rule forbids
 *     imports that reach inside the module's folder structure; every
 *     consumer imports from this barrel.
 *
 * Requirement refs:
 *   - 7.1 / 7.2 / 7.3 / 7.5 / 7.6 / 7.7 / 7.8 — the uniform carrier
 *     port + registry surface.
 *   - 29.2 — module boundaries.
 *   - 29.8 / 29.9 — `CONTRACT.md` + `README.md` alongside this
 *     barrel document the public surface.
 */

export { CarriersModule } from './carriers.module';

// ---- Domain contract ------------------------------------------------------

export type {
  ICarrierAdapter,
  WebhookHeaders,
} from './domain/carrier-adapter';
export { CARRIER_ADAPTERS } from './domain/carrier-adapter';

export {
  CarrierCapability,
  totalWeightKg,
} from './domain/types';
export type {
  CarrierLabel,
  CarrierQuote,
  LabelFormat,
  ManualLabelRequest,
  NormalizedAddress,
  PackageSpec,
  PurchaseLabelInput,
  QuoteInput,
  TrackingEvent,
  TrackingStatus,
  TransitWindow,
} from './domain/types';

// ---- Error taxonomy -------------------------------------------------------

export {
  CarrierAuthFailedError,
  CarrierDuplicateRegistrationError,
  CarrierError,
  CarrierErrorCode,
  CarrierInvalidAddressError,
  CarrierLabelAlreadyUsedError,
  CarrierNotRegisteredError,
  CarrierPermanentFailureError,
  CarrierQuoteExpiredError,
  CarrierRateNotFoundError,
  CarrierServiceUnavailableError,
  CarrierUnavailableError,
  normalizeCarrierError,
} from './domain/errors';
export type { CarrierErrorCodeValue } from './domain/errors';

// ---- Catalog + rate-card types -------------------------------------------

export type {
  CarrierCatalogEntry,
  CarrierCatalogUpsertInput,
  CarrierRateCardRow,
  CarrierRateCardUpsertInput,
  CarrierRateRowEntry,
  CarrierRateRowInsertInput,
  RateRowLookupFilter,
} from './domain/carrier-catalog-types';

// ---- Services -------------------------------------------------------------

export { CarrierCatalogService } from './services/carrier-catalog.service';
export {
  CarrierRateCardService,
  RateCardOverlapError,
} from './services/carrier-rate-card.service';
export { CarrierRegistry } from './services/carrier-registry.service';

// ---- Repositories ---------------------------------------------------------

export { CarrierCatalogRepository } from './repositories/carrier-catalog.repository';
export { CarrierRateCardRepository } from './repositories/carrier-rate-card.repository';
export { CarrierRateRowRepository } from './repositories/carrier-rate-row.repository';

// ---- Adapter base classes -------------------------------------------------

export { ApiCarrierAdapter } from './adapters/api-carrier-adapter.base';
export {
  ManualRateCarrierAdapter,
  MANUAL_DEFAULT_SERVICE_CODE,
  MANUAL_DEFAULT_SERVICE_NAME,
  weightOfQuoteInput,
} from './adapters/manual-rate-carrier-adapter.base';
export type { ZonePair } from './adapters/manual-rate-carrier-adapter.base';

// ---- Manual-label queue port + Phase 1 in-memory adapter ------------------

export {
  InMemoryManualLabelQueue,
  MANUAL_LABEL_QUEUE,
} from './adapters/manual-label-queue.port';
export type { IManualLabelQueue } from './adapters/manual-label-queue.port';

// ---- MVP adapter ----------------------------------------------------------

export {
  YADRON_INTERNAL_CODE,
  YadronInternalAdapter,
} from './adapters/yadron-internal-adapter';
