# `src/modules/carriers` — public contract

This is the surface the rest of the API depends on. Anything *not*
listed here is internal and can change without notice. Breaking
changes land as a new entry under [Changelog](#changelog).

## Exports (via `./index.ts`)

```ts
// Module
export { CarriersModule } from './carriers.module';

// Core port + DI token
export type {
  ICarrierAdapter,
  WebhookHeaders,
} from './domain/carrier-adapter';
export { CARRIER_ADAPTERS } from './domain/carrier-adapter';

// Domain value types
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

// Error taxonomy + normaliser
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

// Catalog + rate-card types
export type {
  CarrierCatalogEntry,
  CarrierCatalogUpsertInput,
  CarrierRateCardRow,
  CarrierRateCardUpsertInput,
  CarrierRateRowEntry,
  CarrierRateRowInsertInput,
  RateRowLookupFilter,
} from './domain/carrier-catalog-types';

// Orchestrator services
export { CarrierCatalogService } from './services/carrier-catalog.service';
export {
  CarrierRateCardService,
  RateCardOverlapError,
} from './services/carrier-rate-card.service';
export { CarrierRegistry } from './services/carrier-registry.service';

// Repositories
export { CarrierCatalogRepository } from './repositories/carrier-catalog.repository';
export { CarrierRateCardRepository } from './repositories/carrier-rate-card.repository';
export { CarrierRateRowRepository } from './repositories/carrier-rate-row.repository';

// Adapter base classes
export { ApiCarrierAdapter } from './adapters/api-carrier-adapter.base';
export {
  ManualRateCarrierAdapter,
  MANUAL_DEFAULT_SERVICE_CODE,
  MANUAL_DEFAULT_SERVICE_NAME,
  weightOfQuoteInput,
} from './adapters/manual-rate-carrier-adapter.base';
export type { ZonePair } from './adapters/manual-rate-carrier-adapter.base';

// Manual-label queue port + Phase 1 adapter
export {
  InMemoryManualLabelQueue,
  MANUAL_LABEL_QUEUE,
} from './adapters/manual-label-queue.port';
export type { IManualLabelQueue } from './adapters/manual-label-queue.port';

// MVP adapter
export {
  YADRON_INTERNAL_CODE,
  YadronInternalAdapter,
} from './adapters/yadron-internal-adapter';
```

## `ICarrierAdapter`

```ts
interface ICarrierAdapter {
  readonly carrierCode: string;
  readonly capabilities: readonly CarrierCapability[];

  quote(input: QuoteInput): Promise<CarrierQuote[]>;
  purchaseLabel(input: PurchaseLabelInput): Promise<CarrierLabel>;
  cancelLabel(trackingNumber: string): Promise<void>;
  fetchTracking(trackingNumber: string): Promise<TrackingEvent[]>;
  parseWebhook(headers: WebhookHeaders, body: unknown): Promise<TrackingEvent[]>;
}
```

### Behaviour guarantees

- `quote` returns `0..N` options. An empty array means "no service
  for this lane", never an error.
- `purchaseLabel` returns a printable label + tracking number. Manual
  adapters return `MANUAL-<shipmentId>` until the operator reconciles.
- Adapters never leak raw SDK errors — they wrap everything through
  {@link normalizeCarrierError} into the `CarrierError` taxonomy.
- Adapters are stateless; the registry holds the only reference.

### Capability matrix

| Capability        | API adapters | Manual adapters |
| ----------------- | :----------: | :-------------: |
| `QUOTE`           | ✅           | ✅              |
| `PURCHASE_LABEL`  | ✅           | ✅              |
| `TRACK`           | ✅           | ❌              |
| `CANCEL`          | ✅           | ❌              |
| `WEBHOOK`         | ✅           | ❌              |

## `CarrierRegistry`

```ts
class CarrierRegistry {
  register(adapter: ICarrierAdapter): void;                  // throws on duplicate code
  getByCode(code: string): ICarrierAdapter;                  // throws CarrierNotRegisteredError
  tryGetByCode(code: string): ICarrierAdapter | null;        // non-throwing
  listRegistered(): readonly ICarrierAdapter[];
  listForCapability(cap: CarrierCapability): readonly ICarrierAdapter[];
  size(): number;
}
```

- Duplicate `carrierCode` registrations throw
  {@link CarrierDuplicateRegistrationError} (HTTP 500 — a boot-time
  misconfiguration, not a runtime condition).
- Populated at `onModuleInit` from the `CARRIER_ADAPTERS` array
  provider. Runtime `register(...)` is supported for Phase 3 tenant
  adapters.

## `CarrierCatalogService`

```ts
class CarrierCatalogService {
  list(): Promise<readonly CarrierCatalogEntry[]>;
  findById(id: string): Promise<CarrierCatalogEntry | null>;
  findByCode(code: string): Promise<CarrierCatalogEntry | null>;
  findEligible(fromCountry: string, toCountry: string):
    Promise<readonly CarrierCatalogEntry[]>;
  upsert(input: CarrierCatalogUpsertInput): Promise<CarrierCatalogEntry>;
  setActive(id: string, active: boolean): Promise<CarrierCatalogEntry>;
  delete(id: string): Promise<void>;
}
```

Country codes are normalised to uppercase on `findEligible` — callers
do not need to pre-normalise.

## `CarrierRateCardService`

```ts
class CarrierRateCardService {
  // Rate cards
  findCard(id): Promise<CarrierRateCardRow | null>;
  listCards(carrierCatalogId): Promise<readonly CarrierRateCardRow[]>;
  findActiveAt(carrierCatalogId, at): Promise<CarrierRateCardRow | null>;
  createCard(input): Promise<CarrierRateCardRow>;           // throws on overlap
  setCardActive(id, active): Promise<CarrierRateCardRow>;
  deleteCard(id): Promise<void>;

  // Rate rows
  listRows(rateCardId): Promise<readonly CarrierRateRowEntry[]>;
  createRow(input): Promise<CarrierRateRowEntry>;
  createRows(inputs): Promise<number>;
  deleteRowsForCard(rateCardId): Promise<number>;
  findMatchingRow(filter): Promise<CarrierRateRowEntry | null>;
}
```

- `createCard` refuses proposals that overlap an **active** existing
  card — the operator deactivates a card before replacing it.
- `findActiveAt(id, at)` returns the card whose window contains `at`
  and whose `active` flag is set. Windows are `[validFrom, validTo)`
  with `validTo: null` meaning open-ended.

## HTTP surface

The carriers module does not expose controllers of its own at this
task. Quoting + shipments surface the carrier data via the quoting
orchestrator (task 20.x) and the shipments controllers (task 21.x).

## Error contract

| Scenario                                        | Exception                             | HTTP | Code                          |
| ----------------------------------------------- | ------------------------------------- | ---- | ----------------------------- |
| Unknown `carrierCode`                           | `CarrierNotRegisteredError`           | 404  | `CARRIER_NOT_REGISTERED`      |
| Duplicate adapter registration                  | `CarrierDuplicateRegistrationError`   | 500  | `CARRIER_DUPLICATE_REGISTRATION` |
| Carrier unreachable / transient network failure | `CarrierUnavailableError`             | 502  | `CARRIER_UNREACHABLE`         |
| Carrier auth failure                            | `CarrierAuthFailedError`              | 502  | `CARRIER_AUTH_FAILED`         |
| Invalid address rejected by carrier             | `CarrierInvalidAddressError`          | 422  | `CARRIER_INVALID_ADDRESS`     |
| Manual-cancel path (or carrier offline)         | `CarrierServiceUnavailableError`      | 503  | `CARRIER_SERVICE_UNAVAILABLE` |
| Label already used                              | `CarrierLabelAlreadyUsedError`        | 409  | `CARRIER_LABEL_ALREADY_USED`  |
| Carrier quote expired                           | `CarrierQuoteExpiredError`            | 410  | `CARRIER_QUOTE_EXPIRED`       |
| No rate row matches lane/weight                 | `CarrierRateNotFoundError`            | 404  | `CARRIER_RATE_NOT_FOUND`      |
| Rate-card window overlap                        | `RateCardOverlapError`                | 409  | `CONFLICT`                    |
| Unknown SDK failure                             | `CarrierError` (`CARRIER_UNKNOWN`)    | 500  | `INTERNAL_ERROR`              |

Every `CarrierError` surfaces `details.carrierErrorCode` (one of the
{@link CarrierErrorCode} values) + `details.carrierCode` so the
frontend can branch without parsing a message.

## Stability

Additive changes — new fields on `CarrierQuote` / `QuoteInput` /
`NormalizedAddress`, new `CarrierCapability` values, new error codes,
new optional input fields on the services — are backward compatible.

Breaking changes include: renaming / removing any exported symbol,
changing an existing error's `code` or HTTP status, changing the
`ICarrierAdapter` method signatures, changing the shape of a
catalog / rate-card row returned by a repository.

## Changelog

- **2026-05-15** — Initial public contract.
  - Barrel: `CarriersModule`, `CarrierRegistry`, `CarrierCatalogService`,
    `CarrierRateCardService`, every repository, adapter base class,
    manual-label port + in-memory adapter, `YadronInternalAdapter`.
  - Domain: `ICarrierAdapter`, `CarrierCapability`, `QuoteInput`,
    `CarrierQuote`, `CarrierLabel`, `TrackingEvent`, `ManualLabelRequest`.
  - Error taxonomy: `CarrierError` + concrete subclasses,
    `normalizeCarrierError` helper.
  - DB: `carrier_catalog`, `carrier_rate_card`, `carrier_rate_row` tables.
  - Seed: `yadron-internal` catalog row + `2026 MX estándar` rate card
    with MX/MX brackets at 0.1 / 1 / 5 / 10 / 25 kg.
