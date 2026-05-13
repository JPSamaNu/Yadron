/**
 * Domain errors for the `addresses` module (task 17.1).
 *
 * Every negative path the module can surface has a typed
 * `DomainError` subclass so the global `HttpExceptionFilter` can
 * render the `ApiError` envelope with a stable `code` + HTTP status.
 * Matches the convention the accounts / users modules set.
 */

import { DomainError } from '../../../errors/domain-error';
import { ErrorCodes, type ErrorCode } from '../../../errors/error-codes';

/**
 * Requested address does not exist (or lives outside the caller's
 * tenant). HTTP 404 — same shape cross-tenant reads and genuine
 * missing rows surface, so existence of a row in another tenant is
 * not leaked.
 */
export class AddressNotFoundError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.NOT_FOUND;
  readonly httpStatus = 404;
}

/**
 * New address `name` collides with an existing entry on the same
 * account (requirement 6.1 — uniqueness is `(accountId, name)`).
 * HTTP 409 matches the shared conflict-envelope convention.
 */
export class AddressNameConflictError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.CONFLICT;
  readonly httpStatus = 409;
}
