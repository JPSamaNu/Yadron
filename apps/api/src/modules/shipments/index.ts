/**
 * Public barrel for the `src/modules/shipments` module
 * (tasks 21.1 – 21.8, 21.11).
 *
 * Feature modules should import the shipment service, FSM helpers,
 * event constants, and error classes from `@/modules/shipments`
 * (never from the file-level paths) so the `boundaries/no-private`
 * ESLint rule keeps the module surface intentionally small.
 *
 * Design refs: §1.8, §3.3, §4.2.
 * Requirement refs: 10.1 – 10.6, 29.2, 29.8, 29.9.
 */

// ---- Module ---------------------------------------------------------------

export { ShipmentsModule } from './shipments.module';

// ---- Domain types + constants --------------------------------------------

export type {
  Shipment,
  ShipmentStatus,
  ShipmentLabelFormat,
  Label,
  PurchaseLabelServiceInput,
  ShipmentInsertInput,
  LabelInsertInput,
  BalanceDebitInput,
  BalanceCreditInput,
} from './domain/shipment-types';

// ---- FSM -----------------------------------------------------------------

export {
  SHIPMENT_FSM,
  allowed,
  assertTransition,
  isTerminal,
} from './domain/fsm';

// ---- Events --------------------------------------------------------------

export {
  SHIPMENT_TOPIC,
  type ShipmentCancelledPayload,
  type ShipmentExceptionPayload,
  type ShipmentRequestedLabelPayload,
} from './domain/events';

// ---- Errors --------------------------------------------------------------

export {
  BalanceInsufficientPrepaidError,
  QuoteExpiredError,
  ShipmentCancelForbiddenError,
  ShipmentForbiddenTransitionError,
  ShipmentNotFoundError,
} from './domain/errors';

// ---- Quote-option port ---------------------------------------------------

export {
  QUOTE_OPTION_LOOKUP,
  type IQuoteOptionLookup,
  type QuoteOptionSnapshot,
} from './domain/quote-lookup.port';

// ---- Services ------------------------------------------------------------

export {
  ShipmentService,
  type CancelShipmentInput,
} from './services/shipment.service';
export { ShipmentOutboxHandler } from './services/shipment-outbox-handler';

// ---- Repositories --------------------------------------------------------

export {
  ShipmentRepository,
  type UpdateShipmentRow,
} from './repositories/shipment.repository';
export { LabelRepository } from './repositories/label.repository';

// ---- DTOs ----------------------------------------------------------------

export {
  CancelShipmentDto,
  CancelShipmentSchema,
  type CancelShipmentDtoInput,
} from './dto/cancel-shipment.dto';
export {
  PurchaseLabelDto,
  PurchaseLabelSchema,
  type PurchaseLabelDtoInput,
} from './dto/purchase-label.dto';

// ---- Controller (exported for test scaffolding) --------------------------

export { ShipmentsController } from './controllers/shipments.controller';

// ---- Adapters ------------------------------------------------------------

export { QuoteOptionLookupAdapter } from './adapters/quote-option-lookup.adapter';
