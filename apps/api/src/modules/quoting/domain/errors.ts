/**
 * Typed errors for the `quoting` module (tasks 20.5 / 20.6).
 *
 * Design refs:
 *   - §4.2 (`src/errors`) — every domain error descends from
 *     {@link DomainError}, carries an `ErrorCode`, and maps to an
 *     HTTP status through `HttpExceptionFilter`.
 *
 * Requirement refs:
 *   - 8.1 — `GET /quotes/:id` for an id the caller cannot see
 *     returns `QUOTE_NOT_FOUND` (404). Matches the repository
 *     contract — cross-tenant existence never leaks.
 *   - 8.7 / 10.2 — `assertNotExpired(...)` throws `QUOTE_EXPIRED`
 *     (410) so the shipments module can distinguish "too late,
 *     re-quote" from "never existed".
 *   - 8.3 / 8.4 — `QUOTE_NO_CARRIERS_AVAILABLE` (422) surfaces when
 *     no eligible carrier covers the requested lane; the caller
 *     can surface "no service in this region" rather than retry.
 */

import { DomainError } from '../../../errors/domain-error';
import { ErrorCodes, type ErrorCode } from '../../../errors/error-codes';

/**
 * Thrown when a quote id does not match any row the caller can see.
 * Matches the 404 mapping used across the rest of the platform so
 * the HTTP filter stays code-agnostic.
 */
export class QuoteNotFoundError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.QUOTE_NOT_FOUND;
  readonly httpStatus = 404;
}

/**
 * Thrown by {@link assertNotExpired} when `quote.expiresAt <= now`.
 * 410 Gone is the correct semantic: the resource existed, the
 * caller was authorised to see it, but the freshness window
 * elapsed (requirement 8.7).
 *
 * Carries the canonical {@link ErrorCodes.QUOTE_EXPIRED} so the
 * frontend can branch on the code without string-matching the
 * message — a refresh CTA is the usual next step.
 */
export class QuoteExpiredError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.QUOTE_EXPIRED;
  readonly httpStatus = 410;
}

/**
 * Thrown when the eligibility lookup returns an empty set. 422
 * matches the "request is well-formed but semantically un-servable"
 * semantic — the lane is not covered by any registered carrier.
 *
 * Callers typically surface the code as "no service from `FROM` to
 * `TO`"; retrying without changing the lane will never help.
 */
export class QuoteNoCarriersAvailableError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.QUOTE_NO_CARRIERS_AVAILABLE;
  readonly httpStatus = 422;
}
