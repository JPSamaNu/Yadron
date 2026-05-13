/**
 * Domain errors surfaced by the permissions admin endpoints
 * (tasks 22.1 – 22.5).
 *
 * Every negative path on the admin surface has a typed
 * `DomainError` subclass so the global `HttpExceptionFilter` can
 * emit the `ApiError` envelope with a stable `code` + HTTP status
 * (matching the convention set by the users module in
 * `modules/users/domain/errors.ts`).
 *
 * Requirement refs:
 *   - 5.1 / 5.2 — `ROLE_NOT_FOUND`, `ROLE_CODE_CONFLICT`,
 *     `ROLE_IS_SYSTEM` guard the CRUD paths.
 *   - 5.6 — `ROLE_IN_USE` blocks deleting a role that still has
 *     `UserRole` members (avoids orphan grants + the silent
 *     permission loss that would follow).
 *   - 5.3.2 / 5.3.3 — `USER_PERMISSION_NOT_FOUND` + expiry
 *     validation errors cover the override CRUD edges.
 *   - 20.1 — admin CRUD rejects unknown permission codes with a
 *     descriptive message rather than letting the DB FK surface
 *     as a bare `P2003`.
 */

import { DomainError } from '../../../errors/domain-error';
import { ErrorCodes, type ErrorCode } from '../../../errors/error-codes';

/** Requested `Role` does not exist (or lives outside the caller's tenant). */
export class RoleNotFoundError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.ROLE_NOT_FOUND;
  readonly httpStatus = 404;
}

/**
 * New role `code` collides with an existing role.
 *
 * Uniqueness is partial: two partial unique indexes enforce
 * global uniqueness for system roles (`accountId IS NULL`) and
 * `(accountId, code)` for tenant roles. The service pre-checks
 * before the INSERT so the error carries the meaningful
 * `(accountId, code)` detail rather than a raw Prisma `P2002`.
 */
export class RoleCodeConflictError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.ROLE_CODE_CONFLICT;
  readonly httpStatus = 409;
}

/**
 * Role delete blocked — one or more users still carry the role.
 *
 * Requirement 5.6 — deleting a role with active assignments would
 * silently strip every member of a grant without bumping their
 * `permVersion`, leaving them with stale cached permissions that
 * included the role. We reject at the boundary and require the
 * operator to revoke each `UserRole` first.
 */
export class RoleInUseError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.ROLE_IN_USE;
  readonly httpStatus = 409;
}

/**
 * Edit / delete attempted on a system role. System roles are
 * seeded at bootstrap and shared across every tenant; mutating
 * them would leak changes cross-tenant.
 */
export class RoleIsSystemError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.ROLE_IS_SYSTEM;
  readonly httpStatus = 409;
}

/**
 * Caller submitted a permission code that is not present in the
 * canonical `PERMISSION_CATALOG`. Surfaced as HTTP 400
 * (VALIDATION_FAILED-adjacent) so the admin UI can highlight the
 * offending code(s) without having to re-fetch the catalog.
 *
 * `details.unknownCodes` lists every offending code — the admin
 * UI can show them all at once instead of iterating.
 */
export class PermissionCodeUnknownError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.PERMISSION_CODE_UNKNOWN;
  readonly httpStatus = 400;
}

/** Requested `UserPermission` override row does not exist. */
export class UserPermissionNotFoundError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.USER_PERMISSION_NOT_FOUND;
  readonly httpStatus = 404;
}

/**
 * `expiresAt` lives in the past. A per-user override that expires
 * before "now" is already dead at the moment of creation — rather
 * than writing an immediately-inert row we reject at the boundary
 * so operators notice the clock skew / stale form input.
 */
export class UserPermissionExpiryInvalidError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.USER_PERMISSION_EXPIRY_INVALID;
  readonly httpStatus = 400;
}
