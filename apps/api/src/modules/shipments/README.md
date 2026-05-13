# shipments module

Owns the end-to-end shipment lifecycle: the finite-state machine, the
transactional label-purchase flow, the async carrier dispatch through the
outbox, compensation on permanent carrier failure, and cancellation.

## Responsibility

- Persist and transition `Shipment` + `Label` rows (see `prisma/schema.prisma`
  — `shipment`, `label`, `shipment_status`, `label_format`).
- Enforce the FSM at the service layer; the repository never validates
  transitions (`domain/fsm.ts` holds the single source of truth).
- Debit balance through the Phase-1 `IBalanceService` stub inside the same
  `prisma.$transaction` as the shipment insert + outbox publication.
- Publish `shipment.requested_label` events; the outbox drainer routes them
  onto the `CARRIER` BullMQ queue where `ShipmentOutboxHandler` invokes the
  adapter and materialises the label.
- Run the compensation flow on `CarrierPermanentFailureError` — credit the
  balance back, flip the shipment to `EXCEPTION`, emit `shipment.exception`.

## Public API (import from `@/modules/shipments`)

| Export | Purpose |
|---|---|
| `ShipmentsModule` | NestJS module wiring. |
| `ShipmentService` | Orchestrator: `purchaseLabel`, `cancel`, `findByIdOrThrow`, `list`. |
| `ShipmentOutboxHandler` | Handler for `shipment.requested_label` (success + compensation). |
| `ShipmentRepository`, `LabelRepository` | Tenant-scoped Prisma wrappers. |
| `QuoteOptionLookupAdapter` | Binding for the `IQuoteOptionLookup` port. |
| `SHIPMENT_FSM`, `allowed`, `assertTransition`, `isTerminal` | FSM helpers. |
| `SHIPMENT_TOPIC`, payload types | Outbox event constants. |
| `ShipmentNotFoundError`, `ShipmentCancelForbiddenError`, `ShipmentForbiddenTransitionError`, `QuoteExpiredError`, `BalanceInsufficientPrepaidError` | Typed domain errors. |
| `PurchaseLabelDto`, `CancelShipmentDto` (+ zod schemas) | Request validation. |

## Invariants

- **Status transitions go through `assertTransition` (domain/fsm.ts).**
  Illegal transitions throw `ShipmentForbiddenTransitionError` (409).
- **Balance + shipment + outbox + audit commit atomically.** The purchase
  flow runs every mutation inside one `prisma.$transaction`; a failure
  anywhere rolls the whole thing back (requirement 10.3).
- **Idempotent outbox consumer.** `ShipmentOutboxHandler` short-circuits
  when the shipment is already past `REQUESTED_LABEL`, so at-least-once
  delivery produces at most one label row per shipment.
- **Tenant scope is repository-enforced.** Reads filter on `accountId`
  using the `TenantScope` helper; cross-tenant existence never leaks
  (a hit in another tenant returns 404 just like a genuine miss).
- **`Money` is the arithmetic currency.** Every cost / declared value
  on the service surface is a `Money` value object; repositories
  serialize to `(amount, currency)` pairs on write and reconstruct on
  read.

## FSM

```
     ┌──────┐
     │ DRAFT│ (implicit; never persisted)
     └──┬───┘
        ▼
  RESERVED_BALANCE ──────▶ CANCELLED / EXCEPTION
        │
        ▼
  REQUESTED_LABEL ──────▶ EXCEPTION
        │
        ▼
  LABEL_READY ──────────▶ CANCELLED / EXCEPTION
        │
        ▼
  IN_TRANSIT ───────────▶ EXCEPTION (no cancel)
        │
        ▼
  DELIVERED (terminal)
```

The user-facing cancel flow only accepts `DRAFT`, `RESERVED_BALANCE`, and
`LABEL_READY`. Compensation (triggered by a permanent carrier failure)
moves the shipment from `REQUESTED_LABEL` into `EXCEPTION`.

## Audit actions

- `shipment.created` — purchase transaction committed.
- `shipment.label.ready` — outbox handler materialised the label.
- `shipment.cancelled` — user-initiated cancel completed.
- `shipment.compensated` — compensation transaction credited the balance
  and flipped the shipment to `EXCEPTION`.

## Open questions

- Tracking polling → IN_TRANSIT / DELIVERED transitions land in the
  tracking module (task 22.x); this module only exposes `LABEL_READY` as
  a reachable state from the sync outbox handler path.
- The Phase-1 `IBalanceService` stub always accepts. Real PREPAID /
  CREDIT enforcement lands in task 42.x; the port shape stays the same
  so no caller changes.

See `.kiro/specs/yadron-platform/design.md` §3.3 and
`.kiro/specs/yadron-platform/requirements.md` §10 for the full contract.
