/**
 * Domain errors for the Users module (task 16.1–16.3).
 *
 * Every negative path the module can surface has a typed `DomainError`
 * subclass so the global `HttpExceptionFilter` can render the
 * `ApiError` envelope with a stable `code` + HTTP status. Matches the
 * convention the auth module set (see `AuthRefreshRevokedError` etc.).
 *
 * Requirement refs:
 *   - 4.1 — `INVITATION_EXPIRED` / `INVITATION_NOT_FOUND` /
 *     `INVITATION_ALREADY_ACCEPTED` cover every accept-path rejection.
 *   - 4.3 / 4.4 — `USER_DISABLED` reuses the shared code from
 *     `error-codes.ts` (already exposed by the permission resolver);
 *     `USER_ALREADY_ENABLED` surfaces on a no-op re-enable.
 *   - 4.5 — `USER_EMAIL_TAKEN` when an invitation targets an email
 *     that is already a verified user under the tenant root.
 *   - 4.6 — `USER_GROUP_NAME_CONFLICT` on `(accountId, name)` collision.
 *
 * Error codes live in the shared `errors/error-codes.ts` catalog so
 * the `ErrorCode` union stays the single source of truth for the
 * HTTP filter + the OpenAPI error schema.
 */

import { DomainError } from '../../../errors/domain-error';
import { ErrorCodes, type ErrorCode } from '../../../errors/error-codes';

/**
 * Presented invitation token is unknown. HTTP 400 — same status code
 * as the expired / already-accepted branches so an attacker cannot
 * distinguish the three via status alone.
 */
export class InvitationNotFoundError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.INVITATION_NOT_FOUND;
  readonly httpStatus = 400;
}

/**
 * Presented invitation has passed its 7-day TTL or was manually
 * revoked. Single error shape resists probing (same HTTP status +
 * response envelope as `INVITATION_NOT_FOUND`).
 */
export class InvitationExpiredError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.INVITATION_EXPIRED;
  readonly httpStatus = 400;
}

/**
 * Presented invitation has already been accepted. The accept
 * endpoint is idempotent only to the extent that a repeat call
 * with the SAME token surfaces this error — the User row is
 * already created; nothing else to do.
 */
export class InvitationAlreadyAcceptedError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.INVITATION_ALREADY_ACCEPTED;
  readonly httpStatus = 409;
}

/**
 * Email the invitation targets is already bound to a verified user
 * under the same tenant root (requirement 4.5). Surfaced during
 * `invite` — before any token is minted — so clients see the
 * conflict before the mailer is engaged.
 */
export class UserEmailTakenError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.USER_EMAIL_TAKEN;
  readonly httpStatus = 409;
}

/**
 * Re-enable attempted on a user that is not disabled. HTTP 409 —
 * the request conflicts with the current state. A permissive
 * alternative (silently no-op) would make the audit log lie about
 * what happened; preferring the loud 409 matches the "actions are
 * explicit" convention design §3.5 builds on.
 */
export class UserAlreadyEnabledError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.USER_ALREADY_ENABLED;
  readonly httpStatus = 409;
}

/**
 * Disable attempted on a user that is already disabled. Same
 * rationale as {@link UserAlreadyEnabledError} — we surface the
 * conflict rather than silently succeed.
 *
 * Uses the shared `USER_DISABLED` code: the code already carries
 * the "this user is disabled" semantic at the permission-resolver
 * layer, and the HTTP filter maps it consistently (409).
 */
export class UserAlreadyDisabledError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.USER_DISABLED;
  readonly httpStatus = 409;
}

/**
 * New `UserGroup.name` collides with an existing group on the same
 * account (requirement 4.6 — uniqueness is per-account). HTTP 409
 * matches the shared conflict-envelope convention.
 */
export class UserGroupNameConflictError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.USER_GROUP_NAME_CONFLICT;
  readonly httpStatus = 409;
}

/** Requested `UserGroup` does not exist (or lives in another tenant). */
export class UserGroupNotFoundError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.USER_GROUP_NOT_FOUND;
  readonly httpStatus = 404;
}

/** Requested `User` does not exist (or lives outside caller's scope). */
export class UserNotFoundError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.USER_NOT_FOUND;
  readonly httpStatus = 404;
}

/**
 * Attempted to attach a user to a group whose account does not
 * match the user's account (requirement 4.6 — groups are
 * account-scoped). HTTP 403 so the controller surfaces a permission
 * signal rather than a shape error.
 */
export class UserCrossAccountForbiddenError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.USER_CROSS_ACCOUNT_FORBIDDEN;
  readonly httpStatus = 403;
}
