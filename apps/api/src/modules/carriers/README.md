# `src/modules/carriers`

The **carrier abstraction layer** for the Yadron API. Tasks 18.1 –
18.9 (`P1.4` in the spec). Owns the `ICarrierAdapter` port, the
runtime registry, the persistent carrier catalog + rate cards, the
`CarrierError` taxonomy, and the MVP `yadron-internal` manual
adapter.

## Responsibility

- Define a single uniform port (`ICarrierAdapter`) that every
  paquetería integration implements — regardless of whether the
  carrier has an HTTP API or ships as a manual-rate operator
  workflow.
- Register adapters in-process through `CarrierRegistry`, rejecting
  duplicate `carrierCode` registrations at boot (requirement 7.2).
- Persist the operator-editable catalog (`carrier_catalog`) + the
  validity-bounded rate cards (`carrier_rate_card`,
  `carrier_rate_row`) the quoting engine reads from.
- Normalise every carrier-side failure into the `CarrierError`
  taxonomy so the rest of the platform never sees a raw SDK
  exception (requirement 7.5).
- Ship with a working MVP carrier — `yadron-internal` — so the
  quoting + label-purchase path can be exercised end-to-end without
  any external integration.

## What lives here

| File                                                          | Role                                                                        |
| ------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `carriers.module.ts`                                          | Nest module wiring. Registers repositories, services, adapters, the queue port. |
| `domain/carrier-adapter.ts`                                   | The `ICarrierAdapter` port + the `CARRIER_ADAPTERS` DI token.               |
| `domain/types.ts`                                             | Value types: `QuoteInput`, `CarrierQuote`, `CarrierLabel`, `TrackingEvent`, `ManualLabelRequest`, etc. |
| `domain/errors.ts`                                            | `CarrierError` + concrete subclasses + `normalizeCarrierError` helper.      |
| `domain/carrier-catalog-types.ts`                             | Value types for the catalog + rate-card rows.                               |
| `services/carrier-registry.service.ts`                        | In-memory adapter dispatch table. Rejects duplicate registrations.          |
| `services/carrier-catalog.service.ts`                         | CRUD + `findEligible(from, to)` for `carrier_catalog`.                      |
| `services/carrier-rate-card.service.ts`                       | CRUD + overlap detection + point-in-time lookup for rate cards / rows.      |
| `adapters/api-carrier-adapter.base.ts`                        | Abstract base for carriers with an HTTP API. Routes every call through `HttpClientService` + `normalizeCarrierError`. |
| `adapters/manual-rate-carrier-adapter.base.ts`                | Abstract base for manual-rate carriers. Quotes via rate rows, enqueues label requests. |
| `adapters/manual-label-queue.port.ts`                         | `IManualLabelQueue` port + Phase-1 `InMemoryManualLabelQueue` adapter.      |
| `adapters/yadron-internal-adapter.ts`                         | MVP manual adapter (`carrier_code = 'yadron-internal'`).                    |
| `repositories/carrier-catalog.repository.ts`                  | Prisma wrapper over `carrier_catalog`.                                      |
| `repositories/carrier-rate-card.repository.ts`                | Prisma wrapper over `carrier_rate_card`; supports overlap detection.        |
| `repositories/carrier-rate-row.repository.ts`                 | Prisma wrapper over `carrier_rate_row`; supports point-in-time lookup.      |
| `tests/unit/*.spec.ts`                                        | Vitest unit tests for the registry, error normaliser, and yadron-internal adapter. |
| `index.ts`                                                    | Public barrel — every consumer imports through this file.                   |
| `CONTRACT.md`                                                 | Changelog of breaking changes to the barrel.                                |

Persistence lives in `prisma/schema.prisma::CarrierCatalog /
CarrierRateCard / CarrierRateRow`; the migration
`prisma/migrations/20260515090000_carriers/migration.sql` creates:

- the `carrier_catalog` table with a `carrier_code` unique index,
- the `carrier_rate_card` table with indexes on `(carrier_catalog_id,
  active)` + `valid_from` + `valid_to`,
- the `carrier_rate_row` table with a compound lookup index on
  `(rate_card_id, from_country, from_zone, to_country, to_zone,
  weight_min)`.

The seed script ships one `yadron-internal` carrier + one active
rate card (`2026 MX estándar`, MXN, open-ended) populated across
nine MX lanes at five weight brackets (0.1 / 1 / 5 / 10 / 25 kg).

## Usage

### Look up an adapter at runtime

```ts
import { CarrierCapability, CarrierRegistry } from '@/modules/carriers';

const adapters = registry.listForCapability(CarrierCapability.QUOTE);
const quotes = (
  await Promise.allSettled(
    adapters.map((a) =>
      a.quote({
        from: normalizedFrom,
        to: normalizedTo,
        packages: [{ weightKg: 2.5 }],
        declaredValue: Money.of(100_00n, 'MXN'),
      }),
    ),
  )
)
  .filter((r): r is PromiseFulfilledResult<CarrierQuote[]> => r.status === 'fulfilled')
  .flatMap((r) => r.value);
```

### Add a new API carrier

```ts
@Injectable()
export class FedexAdapter extends ApiCarrierAdapter {
  readonly carrierCode = 'fedex';
  readonly capabilities = [
    CarrierCapability.QUOTE,
    CarrierCapability.PURCHASE_LABEL,
    CarrierCapability.TRACK,
    CarrierCapability.CANCEL,
    CarrierCapability.WEBHOOK,
  ] as const;

  async quote(input: QuoteInput): Promise<CarrierQuote[]> {
    const res = await this.request<FedexQuoteResponse>(
      {
        method: 'POST',
        url: this.config.fedexBaseUrl + '/quote',
        body: toFedexQuote(input),
      },
      'quote',
    );
    return res.body.options.map(toCarrierQuote);
  }

  // …
}
```

Add `FedexAdapter` to the module's `providers` + include it in the
`CARRIER_ADAPTERS` factory. No core code changes.

### Add a new manual carrier

```ts
@Injectable()
export class LocalDeliveryAdapter extends ManualRateCarrierAdapter {
  readonly carrierCode = 'local-delivery';
  readonly currency = 'MXN';
  rateCardId = '';

  async onModuleInit() {
    const catalog = await this.catalog.findByCode(this.carrierCode);
    const card = await this.cards.findActiveAt(catalog!.id, new Date());
    this.rateCardId = card!.id;
  }
}
```

Seed the matching catalog row + rate card, and you're done.

### Trigger a purchase via the MVP manual carrier

```ts
const yadron = registry.getByCode('yadron-internal');
const label = await yadron.purchaseLabel({
  shipmentId,
  serviceCode: 'default',
  from,
  to,
  packages,
  declaredValue,
  quotedCost,
});
// `label.trackingNumber === 'MANUAL-<shipmentId>'`
// One `ManualLabelRequest` is now queued in InMemoryManualLabelQueue.
```

## Invariants

- **Duplicate registration is fatal.** A second adapter with an
  existing `carrierCode` raises
  `CarrierDuplicateRegistrationError` at registration time, not
  the first call. The boot path fails loudly.
- **`quote` never throws on "no service".** It returns an empty
  array. Only exceptional conditions (unreachable, auth failure,
  malformed address) throw a `CarrierError`.
- **Manual adapters do not cancel / track / webhook.** Those
  methods throw `CarrierServiceUnavailableError` and return empty
  streams respectively so callers surface a manual path.
- **Rate-card overlap is rejected at create time.** Two active
  cards for the same carrier cannot overlap on the validity
  window. Operators flip a card to `active = false` before
  replacing it.
- **Prices stay in `Money`.** The manual adapter wraps the rate
  row's decimal string into a `Money` value with the card's
  currency; the float path does not exist.
- **Idempotent manual queue.** Re-enqueuing the same
  `(carrierCode, shipmentId)` pair is a no-op — the drainer + the
  outbox retry loop will not double-enqueue.

## Permissions

The carriers module does not expose controllers at this task. Once
the backoffice CRUD endpoints land (task 22.x), the following
permissions will gate them:

| Resource                     | Permission                     |
| ---------------------------- | ------------------------------ |
| `carrier_catalog` read       | `backoffice.carriers.read`     |
| `carrier_catalog` write      | `backoffice.carriers.edit`     |
| `carrier_rate_card` read     | `backoffice.rates.read`        |
| `carrier_rate_card` write    | `backoffice.rates.edit`        |

## Mexican-Spanish vocabulary

- **Paquetería** surfaces as `Carrier` / `carrier_catalog` in code;
  the UI translates.
- **Guía** surfaces as `CarrierLabel` / `label`; code stays in
  English.
- **Tarifa** surfaces as `CarrierRateCard` / `CarrierRateRow` — the
  rate the end user sees is `EffectiveRate` once the margin policy
  + overrides land (task 19.x).
- **Zona** surfaces as `fromZone` / `toZone` on a rate row; each
  carrier owns its own zone taxonomy.

## Non-goals

- **Dimensional weight.** The MVP bracket is purely weight-based.
  Volumetric weight lands in Phase 3 when a real API carrier joins
  and the rate-card row shape extends.
- **Carrier-specific zone maps.** `ManualRateCarrierAdapter`
  resolves zones via a subclass hook; the MVP adapter uses state
  codes verbatim. Carrier-specific mapping tables land with the
  Phase 3 integrations.
- **Automated label generation.** The MVP manual adapter returns a
  minimal placeholder PDF. Branded / barcoded label templates are
  a Phase 3 concern once label printing surfaces in the UI.
- **Carrier health metrics.** Per-adapter success / failure rate
  dashboards live with the observability tasks (P0.2 + follow-ups).
- **Shopify / ERP carrier bindings.** Those tasks (Phase 7) bind
  adapters per account; the current registry is process-global.
