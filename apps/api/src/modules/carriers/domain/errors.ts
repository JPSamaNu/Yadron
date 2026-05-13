/**
 * `CarrierError` taxonomy (task 18.3).
 *
 * Design refs:
 *   - §3.3 — every adapter's external SDK errors are caught and
 *     rethrown as `CarrierError`. The module's users never see raw
 *     carrier exceptions; they see one of the codes in
 *     {@link CarrierErrorCode}.
 *   - §4.2 (`src/errors`) — every domain error descends from
 *     {@link DomainError}, carries an `ErrorCode`, and maps to an
 *     HTTP status through `HttpExceptionFilter`.
 *
 * Requirement refs:
 *   - 7.5 — a normalised error vocabulary so the quoting
 *     orchestrator + the label-purchase workflow can branch on
 *     outcome without introspecting adapter-specific SDK errors.
 *
 * The six generic codes at the bottom of `error-codes.ts`
 * (`INTERNAL_ERROR`, `FORBIDDEN`, `NOT_FOUND`, ...) remain the
 * fallbacks when the filter cannot narrow further. The carrier
 * codes here are the narrower ones the adapters throw.
 */

import { DomainError } from '../../../errors/domain-error';
import { ErrorCodes, type ErrorCode } from '../../../errors/error-codes';

/**
 * Every discriminant a `CarrierError` can surface. Names preserve
 * the dotted-uppercase convention used everywhere else in the
 * platform so the HTTP filter can map them one-to-one.
 */
export const CarrierErrorCode = {
  CARRIER_NOT_REGISTERED: 'CARRIER_NOT_REGISTERED',
  CARRIER_DUPLICATE_REGISTRATION: 'CARRIER_DUPLICATE_REGISTRATION',
  CARRIER_UNREACHABLE: 'CARRIER_UNREACHABLE',
  CARRIER_AUTH_FAILED: 'CARRIER_AUTH_FAILED',
  CARRIER_INVALID_ADDRESS: 'CARRIER_INVALID_ADDRESS',
  CARRIER_SERVICE_UNAVAILABLE: 'CARRIER_SERVICE_UNAVAILABLE',
  CARRIER_LABEL_ALREADY_USED: 'CARRIER_LABEL_ALREADY_USED',
  CARRIER_QUOTE_EXPIRED: 'CARRIER_QUOTE_EXPIRED',
  CARRIER_RATE_NOT_FOUND: 'CARRIER_RATE_NOT_FOUND',
  CARRIER_PERMANENT_FAILURE: 'CARRIER_PERMANENT_FAILURE',
  CARRIER_UNKNOWN: 'CARRIER_UNKNOWN',
} as const;

export type CarrierErrorCodeValue =
  (typeof CarrierErrorCode)[keyof typeof CarrierErrorCode];

/**
 * HTTP status each carrier code maps to. Kept as a single source so
 * the subclasses below and the HTTP exception filter agree without
 * a central switch statement drifting silently.
 */
const CARRIER_CODE_TO_HTTP_STATUS: Readonly<
  Record<CarrierErrorCodeValue, number>
> = {
  CARRIER_NOT_REGISTERED: 404,
  CARRIER_DUPLICATE_REGISTRATION: 500,
  CARRIER_UNREACHABLE: 502,
  CARRIER_AUTH_FAILED: 502,
  CARRIER_INVALID_ADDRESS: 422,
  CARRIER_SERVICE_UNAVAILABLE: 503,
  CARRIER_LABEL_ALREADY_USED: 409,
  CARRIER_QUOTE_EXPIRED: 410,
  CARRIER_RATE_NOT_FOUND: 404,
  CARRIER_PERMANENT_FAILURE: 502,
  CARRIER_UNKNOWN: 500,
};

/**
 * Base class for every carrier-adapter failure. Narrows the generic
 * {@link DomainError} with a `carrierCode` field so the caller (and
 * the multi-carrier quote orchestrator) can correlate a failure
 * with the carrier that produced it without parsing the error
 * message.
 *
 * Intentionally non-abstract so adapters that do not warrant a
 * dedicated subclass can throw `new CarrierError(...)` with a
 * taxonomy code directly; the subclasses below are convenience
 * wrappers for the common shapes.
 */
export class CarrierError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.INTERNAL_ERROR;
  readonly httpStatus: number;

  /**
   * Narrower carrier-specific code. Surfaces on the wire as
   * `error.details.carrierErrorCode` so frontend consumers can
   * branch (e.g. "quote expired" → refresh button, "auth failed" →
   * operator alert) without a second string comparison.
   */
  readonly carrierErrorCode: CarrierErrorCodeValue;

  constructor(
    carrierErrorCode: CarrierErrorCodeValue,
    message: string,
    details?: Record<string, unknown>,
    cause?: unknown,
  ) {
    const mergedDetails: Record<string, unknown> = {
      ...(details ?? {}),
      carrierErrorCode,
    };
    super(message, mergedDetails, cause);
    this.carrierErrorCode = carrierErrorCode;
    this.httpStatus = CARRIER_CODE_TO_HTTP_STATUS[carrierErrorCode];
  }
}

// ---------------------------------------------------------------------------
// Convenience subclasses — one per common failure shape.
//
// Adapters throw these when the cause is unambiguous; the registry +
// the error-normaliser helper below fall back to the base class
// when the cause is opaque.
// ---------------------------------------------------------------------------

export class CarrierNotRegisteredError extends CarrierError {
  constructor(carrierCode: string, cause?: unknown) {
    super(
      CarrierErrorCode.CARRIER_NOT_REGISTERED,
      `Carrier "${carrierCode}" is not registered.`,
      { carrierCode },
      cause,
    );
  }
}

export class CarrierDuplicateRegistrationError extends CarrierError {
  constructor(carrierCode: string, cause?: unknown) {
    super(
      CarrierErrorCode.CARRIER_DUPLICATE_REGISTRATION,
      `Carrier "${carrierCode}" is already registered.`,
      { carrierCode },
      cause,
    );
  }
}

export class CarrierUnavailableError extends CarrierError {
  constructor(carrierCode: string, message?: string, cause?: unknown) {
    super(
      CarrierErrorCode.CARRIER_UNREACHABLE,
      message ?? `Carrier "${carrierCode}" is unreachable.`,
      { carrierCode },
      cause,
    );
  }
}

export class CarrierAuthFailedError extends CarrierError {
  constructor(carrierCode: string, message?: string, cause?: unknown) {
    super(
      CarrierErrorCode.CARRIER_AUTH_FAILED,
      message ?? `Carrier "${carrierCode}" authentication failed.`,
      { carrierCode },
      cause,
    );
  }
}

export class CarrierInvalidAddressError extends CarrierError {
  constructor(carrierCode: string, message?: string, cause?: unknown) {
    super(
      CarrierErrorCode.CARRIER_INVALID_ADDRESS,
      message ?? `Carrier "${carrierCode}" rejected the address.`,
      { carrierCode },
      cause,
    );
  }
}

export class CarrierServiceUnavailableError extends CarrierError {
  constructor(carrierCode: string, message?: string, cause?: unknown) {
    super(
      CarrierErrorCode.CARRIER_SERVICE_UNAVAILABLE,
      message ?? `Carrier "${carrierCode}" service is unavailable.`,
      { carrierCode },
      cause,
    );
  }
}

export class CarrierRateNotFoundError extends CarrierError {
  constructor(
    carrierCode: string,
    details: Record<string, unknown>,
    cause?: unknown,
  ) {
    super(
      CarrierErrorCode.CARRIER_RATE_NOT_FOUND,
      `Carrier "${carrierCode}" has no matching rate for this lane.`,
      { carrierCode, ...details },
      cause,
    );
  }
}

export class CarrierQuoteExpiredError extends CarrierError {
  constructor(carrierCode: string, cause?: unknown) {
    super(
      CarrierErrorCode.CARRIER_QUOTE_EXPIRED,
      `Carrier "${carrierCode}" quote has expired; re-quote the lane.`,
      { carrierCode },
      cause,
    );
  }
}

export class CarrierLabelAlreadyUsedError extends CarrierError {
  constructor(carrierCode: string, trackingNumber: string, cause?: unknown) {
    super(
      CarrierErrorCode.CARRIER_LABEL_ALREADY_USED,
      `Carrier "${carrierCode}" label "${trackingNumber}" is already used.`,
      { carrierCode, trackingNumber },
      cause,
    );
  }
}

/**
 * Non-retryable failure originating in the carrier backend. Distinct
 * from `CarrierUnavailableError` (which the retry layer keeps
 * replaying) — a permanent failure means the caller should NOT
 * retry and should surface the condition to the operator.
 */
export class CarrierPermanentFailureError extends CarrierError {
  constructor(
    carrierCode: string,
    message: string,
    details?: Record<string, unknown>,
    cause?: unknown,
  ) {
    super(
      CarrierErrorCode.CARRIER_PERMANENT_FAILURE,
      message,
      { carrierCode, ...(details ?? {}) },
      cause,
    );
  }
}

// ---------------------------------------------------------------------------
// Normalisation helper (task 18.3).
// ---------------------------------------------------------------------------

/**
 * Best-effort inspection of an arbitrary error to decide whether it
 * "looks" like a transient network failure. Used by the
 * normaliser below so an `ECONNRESET`/`ETIMEDOUT`-ish cause becomes
 * `CARRIER_UNREACHABLE` rather than the catch-all `CARRIER_UNKNOWN`.
 */
const TRANSIENT_ERROR_CODES: ReadonlySet<string> = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'UND_ERR_SOCKET',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'CIRCUIT_BREAKER_OPEN',
]);

function readErrorField(
  err: unknown,
  field: 'code' | 'name',
): string | undefined {
  if (err === null || typeof err !== 'object') return undefined;
  const candidate = (err as Record<string, unknown>)[field];
  if (typeof candidate === 'string') return candidate;
  const cause = (err as { cause?: unknown }).cause;
  if (cause !== undefined && cause !== null) {
    return readErrorField(cause, field);
  }
  return undefined;
}

/**
 * Wrap an arbitrary adapter-raised failure into the `CarrierError`
 * taxonomy (task 18.3 — "wrapping helper hides raw SDK errors").
 *
 * Behaviour:
 *   - Already-a-`CarrierError` passes through unchanged.
 *   - A transient network-level code (`ECONNRESET` et al.) maps to
 *     `CARRIER_UNREACHABLE`.
 *   - Anything else maps to `CARRIER_UNKNOWN` with the original
 *     error attached as `cause` so the HTTP filter can chain the
 *     stack trace for 5xx logs.
 *
 * `carrierCode` is required so every wrapped error carries the
 * originating carrier in `details.carrierCode` — critical for the
 * quoting orchestrator's fan-out logging (design §3.3).
 */
export function normalizeCarrierError(
  carrierCode: string,
  err: unknown,
  fallbackMessage?: string,
): CarrierError {
  if (err instanceof CarrierError) {
    return err;
  }

  const errorCode = readErrorField(err, 'code');
  if (errorCode !== undefined && TRANSIENT_ERROR_CODES.has(errorCode)) {
    return new CarrierUnavailableError(
      carrierCode,
      `Carrier "${carrierCode}" unreachable (${errorCode}).`,
      err,
    );
  }

  const message =
    fallbackMessage ??
    (err instanceof Error
      ? err.message
      : `Carrier "${carrierCode}" raised an unknown error.`);

  return new CarrierError(
    CarrierErrorCode.CARRIER_UNKNOWN,
    message,
    { carrierCode },
    err,
  );
}
