# shipments — public contract

Every breaking change to the public surface (the re-exports in
`index.ts`) lands here with a dated note and a migration hint.

## Semver rules

- **Minor bump** — adding a new re-export (service method, error class,
  FSM state, event topic). Existing callers keep working.
- **Major bump** — renaming, removing, or narrowing an existing public
  export; changing the shape of a `Shipment` / `Label` row returned by
  the service; changing the payload shape of any `SHIPMENT_TOPIC.*`
  event.

## Changelog

### v1 — initial surface (tasks 21.1 – 21.8, 21.11)

Added public exports:

- `ShipmentsModule`.
- Domain types: `Shipment`, `ShipmentStatus`, `ShipmentLabelFormat`,
  `Label`, `PurchaseLabelServiceInput`, `ShipmentInsertInput`,
  `LabelInsertInput`, `BalanceDebitInput`, `BalanceCreditInput`.
- FSM: `SHIPMENT_FSM`, `allowed(current, target)`,
  `assertTransition(current, target, ctx?)`, `isTerminal(current)`.
- Events: `SHIPMENT_TOPIC.{REQUESTED_LABEL, EXCEPTION, CANCELLED}`,
  payload types `ShipmentRequestedLabelPayload`,
  `ShipmentExceptionPayload`, `ShipmentCancelledPayload`.
- Errors: `ShipmentNotFoundError`, `ShipmentCancelForbiddenError`,
  `ShipmentForbiddenTransitionError`, `QuoteExpiredError`,
  `BalanceInsufficientPrepaidError`.
- Port + adapter: `QUOTE_OPTION_LOOKUP`, `IQuoteOptionLookup`,
  `QuoteOptionSnapshot`, `QuoteOptionLookupAdapter`.
- Services: `ShipmentService` (`purchaseLabel`, `cancel`,
  `findByIdOrThrow`, `findById`, `list`), `ShipmentOutboxHandler`
  (`handleRequestedLabel`).
- Repositories: `ShipmentRepository`, `LabelRepository`,
  `UpdateShipmentRow`.
- DTOs: `PurchaseLabelDto` + `PurchaseLabelSchema`,
  `CancelShipmentDto` + `CancelShipmentSchema`.
- Controller: `ShipmentsController` (exported for test scaffolding).

Audit actions reserved by this module:

- `shipment.created`
- `shipment.label.ready`
- `shipment.cancelled`
- `shipment.compensated`

HTTP routes + permission codes:

- `POST /shipments` → `shipment.label.purchase`
- `GET /shipments` → `shipment.label.read`
- `GET /shipments/:id` → `shipment.label.read`
- `POST /shipments/:id/cancel` → `shipment.label.cancel`
