/**
 * Base class for every platform-thrown domain error plus a small set of
 * reusable concrete subclasses covering the six generic HTTP envelope codes.
 *
 * Design refs: §4.2 (`src/errors`), §1.17 (message is the original developer
 * string; i18n happens on the frontend by mapping `error.code` to a
 * localized string).
 *
 * Contract:
 *   - Every `DomainError` carries a narrowed {@link ErrorCode} and an HTTP
 *     status that the global `HttpExceptionFilter` uses verbatim when
 *     building the `ApiError` envelope.
 *   - `details` is an optional structured payload surfaced to the client;
 *     the filter only echoes it when it exists so the wire format stays
 *     minimal for the common case.
 *   - `cause` is assigned via `Error#cause` when provided so `err.stack`
 *     chains the originating failure (useful in 5xx logs, requirement
 *     25.1).
 *
 * The base class is `abstract` to force every concrete subclass to declare a
 * `code` / `httpStatus`. Instantiating `new DomainError(...)` directly is
 * therefore a compile error.
 */

import type { ErrorCode } from './error-codes';
import { ErrorCodes } from './error-codes';

/**
 * Minimum HTTP-like status space for domain errors. Kept as `number` rather
 * than a branded type — matching the Fastify reply signature — but callers
 * should stay inside the 400–599 range because the global exception filter
 * will log a stack trace for any status ≥ 500.
 */
export abstract class DomainError extends Error {
  abstract readonly code: ErrorCode;
  abstract readonly httpStatus: number;
  readonly details: Record<string, unknown> | undefined;

  constructor(
    message: string,
    details?: Record<string, unknown>,
    cause?: unknown,
  ) {
    super(message);
    // `Error#name` is used by the default Nest logger and by pino's `err`
    // serializer. Matching the concrete class name keeps stack traces
    // readable without a custom serializer.
    this.name = new.target.name;
    this.details = details;
    if (cause !== undefined) {
      // TypeScript models `cause` on `ErrorOptions`; assigning it after
      // `super()` works on every Node version we support and avoids the
      // `super(msg, { cause })` overload which confuses older toolchains.
      (this as { cause?: unknown }).cause = cause;
    }
    // Preserve `instanceof DomainError` across transpilation targets where
    // the intrinsic `Error` subclass chain gets flattened.
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ---------------------------------------------------------------------------
// Generic HTTP-status-aligned subclasses.
//
// Every other error class in the codebase is expected to extend `DomainError`
// directly and carry a domain-specific code (e.g. `QuoteExpiredError` with
// code `QUOTE_EXPIRED` and status 410). The six below are the generic
// fallbacks for modules that only need "HTTP 404 with a message" without
// inventing a new code. They map 1:1 with the status→code mapping used by
// `HttpExceptionFilter` when a plain `NestHttpException` is thrown.
// ---------------------------------------------------------------------------

export class ValidationError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.VALIDATION_FAILED;
  readonly httpStatus = 400;
}

export class UnauthenticatedError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.UNAUTHENTICATED;
  readonly httpStatus = 401;
}

export class ForbiddenError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.FORBIDDEN;
  readonly httpStatus = 403;
}

export class NotFoundError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.NOT_FOUND;
  readonly httpStatus = 404;
}

export class ConflictError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.CONFLICT;
  readonly httpStatus = 409;
}

export class RateLimitedError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.RATE_LIMITED;
  readonly httpStatus = 429;
}
