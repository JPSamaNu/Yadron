# `src/modules/quoting` — public contract

This is the surface the rest of the API depends on. Anything *not*
listed here is internal and can change without notice. Breaking
changes land as a new entry under [Changelog](#changelog).

## Exports (via `./index.ts`)

```ts
// Module
export { QuotingModule } from './quoting.module';

// Domain value types + constants
export type { Quote, QuoteOption, QuoteStatus } from './domain/quote-types';
export { QUOTE_EXPIRY_MINUTES } from './domain/quote-types';

// Expiry helpers (pure + service facade)
export {
  assertNotExpired,
  isExpired,
  type QuoteExpirable,
} from './domain/quote-expiry';

// Fanout helpers (pure)
export {
  fanoutQuote,
  runOneAdapter,
  QUOTE_FANOUT_TIMEOUT_MS,
  type AdapterFanoutResult,
} from './domain/quote-fanout';

// Error taxonomy
export {
  QuoteExpiredError,
  QuoteNoCarriersAvailableError,
  QuoteNotFoundError,
} from './domain/errors';

// Services
export {
  QuotingService,
  type QuoteRequest,
  type QuoteResult,
} from './services/quoting.service';
export {
  EligibilityService,
  type EligibleCarrier,
} from './services/eligibility.service';
export { QuoteExpiryService } from './services/quote-expiry.service';

// Repositories
export {
  QuoteRepository,
  type CreateQuoteInput,
  type CreateQuoteOptionInput,
} from './repositories/quote.repository';

// DTOs
export {
  QuoteInputDto,
  QuoteInputSchema,
  toCarrierQuoteInput,
  type QuoteInputDtoInput,
} from './dto/quote-input.dto';

// Controllers (exported for test scaffolding)
export { QuotesController } from './controllers/quotes.controller';
```

## `QuotingService`

```ts
interface QuoteRequest {
  readonly input: QuoteInput;     // from carriers module
  readonly userId: string;
  readonly accountId: string;
  readonly tenantRootId: string;
  readonly timeoutMs?: number;    // defaults to 5_000
}

interface QuoteResult {
  readonly quoteId: string;
  readonly quote: Quote;          // includes options[]
}

class QuotingService {
  quote(request: QuoteRequest): Promise<QuoteResult>;
  findByIdOrThrow(id: string, principal: DataScopedPrincipal): Promise<Quote>;
}
```

### Behaviour

- **Empty eligible set** → throws `QuoteNoCarriersAvailableError`
  (HTTP 422, code `QUOTE_NO_CARRIERS_AVAILABLE`).
- **Individual carrier failure / timeout** → logged at WARN,
  carrier excluded from the persisted option list; the overall
  call still succeeds.
- **Expiry** → `expiresAt = createdAt + QUOTE_EXPIRY_MINUTES`
  (15 minutes). `status` lands as `READY` after the transaction
  commits.
- **Audit** → one `quote.created` entry per persisted `Quote`.

## `QuoteExpiryService`

```ts
class QuoteExpiryService {
  isExpired(quote: QuoteExpirable, now?: Date): boolean;
  assertNotExpired(quote: QuoteExpirable, now?: Date): void; // throws QuoteExpiredError
}
```

The pure `assertNotExpired` / `isExpired` functions (same names)
are also exported for call sites that prefer them without a Nest
facade.

## `EligibilityService`

```ts
class EligibilityService {
  findEligibleCarriers(
    fromCountry: string,
    toCountry: string,
  ): Promise<readonly EligibleCarrier[]>;
}

interface EligibleCarrier {
  readonly catalog: CarrierCatalogEntry;  // from carriers module
  readonly adapter: ICarrierAdapter;       // from carriers module
}
```

The lookup returns only catalog rows whose adapter is loaded in
the `CarrierRegistry` and advertises `CarrierCapability.QUOTE`.

## `fanoutQuote` / `runOneAdapter`

```ts
type AdapterFanoutResult =
  | { kind: 'fulfilled'; carrierCode: string; quotes: readonly CarrierQuote[] }
  | { kind: 'rejected'; carrierCode: string; reason: 'timeout' | 'error'; error?: unknown };

function fanoutQuote(args: {
  adapters: readonly ICarrierAdapter[];
  input: QuoteInput;
  timeoutMs?: number;                 // default QUOTE_FANOUT_TIMEOUT_MS (5_000)
  logger?: Logger;
}): Promise<readonly AdapterFanoutResult[]>;

function runOneAdapter(
  adapter: ICarrierAdapter,
  input: QuoteInput,
  timeoutMs: number,
  logger?: Logger,
): Promise<AdapterFanoutResult>;
```

- Pure (no DI, no hidden singletons).
- Never throws; every failure mode is encoded in the result
  discriminator.
- Runs through `Promise.allSettled`; slow / failing carriers
  never block siblings.

## HTTP surface

| Method + route          | Required permission         |
| ----------------------- | --------------------------- |
| `POST   /quotes`        | `shipment.quote.create`     |
| `GET    /quotes/:id`    | `shipment.quote.create`     |

### `POST /quotes`

Body:

```jsonc
{
  "from": { "countryCode": "MX", "postalCode": "11550", "state": "CDMX", "municipality": "Miguel Hidalgo" },
  "to":   { "countryCode": "MX", "postalCode": "44100", "state": "JAL",  "municipality": "Guadalajara" },
  "packages": [{ "weightKg": 2.5 }],
  "declaredValue": { "amount": "1500.00", "currency": "MXN", "scale": 2 }
}
```

Response envelope: `{ data: QuoteResponse }`.

```jsonc
{
  "data": {
    "id": "…",
    "accountId": "…",
    "userId": "…",
    "status": "READY",
    "declaredValue": { "amount": "1500.00", "currency": "MXN", "scale": 2 },
    "createdAt": "…",
    "expiresAt": "…",
    "options": [
      {
        "id": "…",
        "carrierCode": "yadron-internal",
        "serviceCode": "default",
        "serviceName": "Estándar",
        "baseRate":   { "amount": "120.00", "currency": "MXN", "scale": 2 },
        "margin":     { "amount":   "0.00", "currency": "MXN", "scale": 2 },
        "finalPrice": { "amount": "120.00", "currency": "MXN", "scale": 2 },
        "effectiveRateBasis": "ROLE",
        "estimatedTransitDays": { "min": 2, "max": 5 },
        "meta": { "rateRowId": "…", "weightKg": "2.50", "fromZone": "CDMX", "toZone": "JAL" }
      }
    ]
  }
}
```

## Error contract

| Scenario                                       | Exception                        | HTTP | Code                          |
| ---------------------------------------------- | -------------------------------- | ---- | ----------------------------- |
| Invalid request body                            | `ValidationError`                | 400  | `VALIDATION_FAILED`           |
| No carrier covers the lane                      | `QuoteNoCarriersAvailableError`  | 422  | `QUOTE_NO_CARRIERS_AVAILABLE` |
| Quote id does not exist / is cross-tenant       | `QuoteNotFoundError`             | 404  | `QUOTE_NOT_FOUND`             |
| Quote expired (shipments module at purchase)    | `QuoteExpiredError`              | 410  | `QUOTE_EXPIRED`               |

## Audit actions

| Action          | Written by                 |
| --------------- | -------------------------- |
| `quote.created` | `QuotingService.quote`     |

## Stability

Additive changes — new optional DTO fields, new response fields,
new option metadata keys — are backward compatible.

Breaking changes include: renaming / removing any exported symbol,
changing an error's `code`, changing `QUOTE_EXPIRY_MINUTES`,
changing a required permission code, changing the `quote.created`
audit action string, changing the wire shape of `Money` values on
responses.

## Changelog

- **2026-05-19** — Initial public contract.
  - Barrel: `QuotingModule`, `QuotingService`, `QuoteExpiryService`,
    `EligibilityService`, `QuoteRepository`, pure `fanoutQuote` /
    `assertNotExpired` / `isExpired` helpers, `QuoteInputDto`.
  - Domain: `Quote`, `QuoteOption`, `QuoteStatus`.
  - Errors: `QuoteExpiredError`, `QuoteNotFoundError`,
    `QuoteNoCarriersAvailableError`.
  - HTTP: `POST /quotes`, `GET /quotes/:id`.
  - DB: `quote`, `quote_option` tables + `quote_status` enum.
