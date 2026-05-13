/**
 * Domain errors for the `shipments` module (tasks 21.1 / 21.3 / 21.7).
 *
 * Every negative path the module can surface has a typed
 * `DomainError` subclass so the global `HttpExceptionFilter` can
 * render the `ApiError` envelope with a stable `code` + HTTP status.
 *
 * Design refs:
 *   - §1.17 — backend error codes are canonical enums; the frontend
 *     maps `error.code` to a localized string.
 *   - §3.3 — shipment purchase + cancel + compensation paths share
 *     a single `Shipment` row; each refusal below maps to a
 *     documented failure branch.
 *
 * Requirement refs:
 *   - 10.1 — FSM transition violations (`SHIPMENT_FORBIDDEN_TRANSITION`).
 *   - 10.2 — quote expiry (`QUOTE_EXPIRED` — reuses the shared
 *     enum value from `errors/error-codes.ts`).
 *   - 10.6 — cancellation forbidden after IN_TRANSIT
 *     (`SHIPMENT_CANCEL_FORBIDDEN`).
 *   - 12.3 — PREPAID balance insufficient
 *     (`BALANCE_INSUFFICIENT_PREPAID` — shared enum).
 */

import { DomainError } from '../../../errors/domain-error';
import { ErrorCodes, type ErrorCode } from '../../../errors/error-codes';
import { QuoteExpiredError as QuotingQuoteExpiredError } from '../../quoting';

/**
 * Requested shipment does not exist (or lives outside the caller's
 * tenant scope). HTTP 404 — same shape cross-tenant reads and
 * genuine missing rows surface, so existence of a row in another
 * tenant is not leaked.
 */
export class ShipmentNotFoundError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.NOT_FOUND;
  readonly httpStatus = 404;
}

/**
 * The referenced `QuoteOption` has expired (15-minute TTL — design
 * §3.3) or has already materialised into a different shipment.
 * HTTP 410 Gone matches the "representation is no longer available"
 * semantics; the frontend prompts the user to re-quote.
 *
 * Re-exported from the quoting module so the shipments module and
 * the quoting helpers (`assertNotExpired`) throw the same concrete
 * class. Consumers that only import from `@/modules/shipments` keep
 * working; `instanceof QuoteExpiredError` is reliable across both
 * entry points.
 */
export const QuoteExpiredError = QuotingQuoteExpiredError;
export type QuoteExpiredError = InstanceType<typeof QuotingQuoteExpiredError>;

/**
 * PREPAID account has insufficient balance to cover the label
 * cost. Requirement 12.3 — hard stop at zero for PREPAID accounts;
 * operators must top up before the purchase proceeds.
 *
 * HTTP 402 Payment Required is the semantically correct status,
 * but clients commonly route 402 through their generic "something
 * failed" handler; the platform-wide convention collapses it to
 * 409 Conflict so the frontend's existing CONFLICT branch can
 * surface the balance-top-up CTA.
 */
export class BalanceInsufficientPrepaidError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.BALANCE_INSUFFICIENT_PREPAID;
  readonly httpStatus = 409;
}

/**
 * Caller attempted to cancel a shipment whose status does not
 * permit cancellation. Matches requirement 10.6 — once the
 * shipment enters IN_TRANSIT the carrier is in control and a
 * "cancel" becomes a return flow, not a label void.
 */
export class ShipmentCancelForbiddenError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.CONFLICT;
  readonly httpStatus = 409;
}

/**
 * Generic FSM guard — raised by {@link assertTransition} when the
 * requested transition is not legal. The `details` carry `from`,
 * `to`, and the full allowed-next-state list so the frontend can
 * surface a precise message.
 *
 * HTTP 409 matches the cancel / illegal-transition envelope the
 * rest of the shipment surface uses.
 */
export class ShipmentForbiddenTransitionError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.CONFLICT;
  readonly httpStatus = 409;
}
