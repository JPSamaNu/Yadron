/**
 * Domain errors specific to the `accounts` module (tasks 15.1–15.6).
 *
 * Every error class extends `DomainError` and carries the platform's
 * canonical {@link ErrorCode} so the HTTP exception filter (task 2.7)
 * maps it to the `ApiError` envelope without special-casing. The
 * frontend i18n layer maps `error.code` to a localized message per
 * design §1.17.
 *
 * Requirement refs:
 *   - 2.4 — `HIERARCHY_SOFT_DEPTH_WARNING` is emitted as a warning
 *     (non-blocking) when a tenant's soft depth limit is exceeded.
 *     The warning is NOT thrown; it is attached to the response
 *     body. Exported here as a constructor for the rare case where
 *     a caller wants to surface it as a throwable — but the
 *     service itself only hands back the warning payload.
 *   - 2.6 — `HIERARCHY_CYCLE_FORBIDDEN` rejects moving an account
 *     under one of its own descendants (409).
 *   - 2.7 — `HIERARCHY_CROSS_TENANT_MOVE_FORBIDDEN` rejects moving
 *     an account into a different tenant root (403).
 */

import { DomainError } from '../../../errors/domain-error';
import { ErrorCodes, type ErrorCode } from '../../../errors/error-codes';

/**
 * Reject moving an account under one of its own descendants.
 *
 * Also raised when the database trigger (`account_prevent_cycle_trigger`
 * in migration `20260510222920_account_hierarchy`) fires — the
 * repository catches PostgreSQL's `P0001` with the
 * `HIERARCHY_CYCLE_FORBIDDEN` sentinel and re-throws this typed
 * error.
 *
 * HTTP 409 — the request semantically is a conflict with the
 * existing hierarchy structure.
 */
export class HierarchyCycleForbiddenError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.HIERARCHY_CYCLE_FORBIDDEN;
  readonly httpStatus = 409;
}

/**
 * Reject moving an account into a different tenant root.
 *
 * The tenant root is the first label of `path` (requirement 2.11).
 * Requirement 2.7 treats cross-tenant moves as an isolation breach,
 * not just a logical error — hence HTTP 403.
 */
export class HierarchyCrossTenantMoveForbiddenError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.HIERARCHY_CROSS_TENANT_MOVE_FORBIDDEN;
  readonly httpStatus = 403;
}

/**
 * `HIERARCHY_SOFT_DEPTH_WARNING` — non-blocking warning emitted when
 * an account is created at a depth exceeding the tenant's configured
 * soft limit (default 6).
 *
 * Exported as a `DomainError` subclass for the rare code path where a
 * tenant has converted the soft limit into a hard limit (requirement
 * 2.4) and wants to reject the create outright. The normal flow
 * returns a {@link SoftDepthWarning} alongside the created account
 * rather than throwing.
 *
 * HTTP 422 mirrors the "your input was structurally valid but
 * violates policy" category — closer to the semantics of a
 * non-blocking warning converted to an error than 400.
 */
export class HierarchySoftDepthWarningError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.HIERARCHY_SOFT_DEPTH_WARNING;
  readonly httpStatus = 422;
}
