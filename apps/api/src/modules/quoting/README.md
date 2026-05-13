# `src/modules/quoting`

The **multi-carrier quote engine** for the Yadron API (tasks 20.1 –
20.6, 20.10; P1.6 in the spec). Owns the eligibility lookup, the
parallel fanout, the effective-rate application step, and the
persisted `Quote` + `QuoteOption` surface.

## Responsibility

- Accept a `QuoteInput` (lane + packages + declared value).
- Resolve every eligible carrier for the lane through
  `CarrierCatalogService.findEligible` + `CarrierRegistry`.
- Fan out to every eligible `ICarrierAdapter.quote` in parallel
  with a 5-second per-carrier timeout (`AbortController`).
  Failed / timed-out carriers are logged and excluded without
  failing the overall request.
- Apply `RateResolverService.resolveEffectiveRate` to every
  returned `CarrierQuote` so the persisted option carries the
  post-margin price + the resolution basis.
- Persist a parent `Quote` + one `QuoteOption` per surviving
  option, stamp `expiresAt = createdAt + 15 min`, emit a
  `quote.created` audit entry, and return the full result.
- Expose `assertNotExpired(quote, now)` so the shipments module
  can reject stale quotes at purchase time (requirement 10.2).

## What lives here

| File                                              | Role                                                                    |
| ------------------------------------------------- | ----------------------------------------------------------------------- |
| `quoting.module.ts`                               | Nest module wiring. Registers repositories, services, the controller.   |
| `domain/quote-types.ts`                           | `Quote`, `QuoteOption`, `QuoteStatus`, `QUOTE_EXPIRY_MINUTES`.          |
| `domain/quote-fanout.ts`                          | Pure `fanoutQuote(...)` with per-adapter `AbortController` timeout.     |
| `domain/quote-aggregator.ts`                      | Pure projection `CarrierQuote` + `EffectiveRate` → persistence shape.   |
| `domain/quote-expiry.ts`                          | Pure `isExpired` / `assertNotExpired` helpers.                          |
| `domain/errors.ts`                                | `QuoteExpiredError`, `QuoteNotFoundError`, `QuoteNoCarriersAvailableError`. |
| `services/quoting.service.ts`                     | Orchestrator. Eligibility → fanout → resolver → persistence → audit.    |
| `services/eligibility.service.ts`                 | `findEligibleCarriers(fromCountry, toCountry)` over catalog + registry. |
| `services/quote-expiry.service.ts`                | Nest-injectable facade around the pure expiry helpers.                  |
| `repositories/quote.repository.ts`                | Prisma wrapper (`quote` + `quote_option`). Tenant-scoped reads.         |
| `controllers/quotes.controller.ts`                | `POST /quotes` + `GET /quotes/:id`. Gated by `shipment.quote.create`.  |
| `dto/quote-input.dto.ts`                          | Zod validation + translation into `carriers.QuoteInput`.                |
| `tests/unit/*.spec.ts`                            | Vitest unit tests for fanout, eligibility, expiry, aggregator.          |
| `index.ts`                                        | Public barrel — every consumer imports through this file.               |
| `CONTRACT.md`                                     | Changelog of breaking changes to the barrel.                            |

Persistence lives in `prisma/schema.prisma::Quote / QuoteOption`;
migration `prisma/migrations/20260519090000_quoting/migration.sql`
creates:

- The `quote_status` enum (`PENDING | READY | EXPIRED`).
- `quote` (parent) with indexes on `(account_id)`, `(user_id)`,
  `(expires_at)`, `(status)`.
- `quote_option` (child) with unique `(quote_id, carrier_code,
  service_code)` and an index on `(quote_id)`.

## Fanout contract

```
 input: QuoteInput   (from / to / packages / declaredValue)
 ↓
 EligibilityService.findEligibleCarriers(fromCountry, toCountry)
 ↓ (adapters[])
 fanoutQuote({ adapters, input, timeoutMs: 5000 })
 ├─ Promise.allSettled over per-adapter runOneAdapter(...)
 ├─ per-adapter AbortController with timeoutMs budget
 └─ returns readonly AdapterFanoutResult[]
 ↓
 for each fulfilled result's CarrierQuote[]:
   RateResolverService.resolveEffectiveRate(...)
 ↓
 QuoteRepository.create({ ...snapshot, options })
   + AuditLoggerService.log('quote.created', ..., tx)
 ↓
 { quoteId, quote }
```

## Invariants

- **Parallelism:** every eligible adapter is dispatched at the
  same time; no adapter waits on a sibling.
- **Bounded latency:** the whole fanout returns in at most
  `timeoutMs + ε` — the timer aborts the slow path, the race
  resolves, and the service moves on.
- **Single-carrier failure does not fail the request** — failing
  carriers produce no options; the persisted `Quote` still
  carries the surviving ones (may be empty, status `READY`).
- **Money-safe:** every monetary value flows as `Money`; the
  effective rate's `finalPrice = baseRate + margin` invariant
  comes from `applyMargin` inside the resolver.
- **Deterministic persistence:** two fanouts with identical
  inputs + identical adapter responses produce structurally
  identical `QuoteOption` rows (modulo timestamps) — Property 13
  at the quoting layer.
- **Expiry is absolute:** `expiresAt = createdAt + 15 min` is
  computed server-side; the client cannot extend the window.

## Permissions

| Resource             | Permission                |
| -------------------- | ------------------------- |
| `POST /quotes`       | `shipment.quote.create`   |
| `GET /quotes/:id`    | `shipment.quote.create`   |

The shipments module's own handlers additionally require
`shipment.label.purchase`; the quote resource sits behind
`shipment.quote.create` alone.

## Audit actions

| Action          | Written by                 |
| --------------- | -------------------------- |
| `quote.created` | `QuotingService.quote`     |

## Mexican-Spanish vocabulary

- **Cotización** → `Quote`.
- **Opción de cotización** / **opción de tarifa** → `QuoteOption`.
- **Paquetería** → `carrierCode`.

## Non-goals

- **Property-based tests (tasks 20.7 – 20.9).** Marked optional in
  the spec; the existing unit tests exercise fanout success /
  timeout / empty-result paths qualitatively.
- **Quote revalidation API.** When a quote expires the client
  re-quotes; no explicit `refresh` endpoint today.
- **Per-package declared value.** The MVP keeps declared value
  at the top level; per-package values are a Phase 3 concern.
