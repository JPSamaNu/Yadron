/**
 * Canonical error-code catalog for the Yadron API.
 *
 * Every error produced by the platform surfaces as an `ApiError` envelope
 * (see `http-exception.filter.ts`) whose `code` field is narrowed to the
 * {@link ErrorCode} union defined below. The frontend maps `error.code` to a
 * localized string — design §1.17 forbids the backend from localizing
 * user-facing strings — so this union is effectively the stable, public
 * contract between the API and every consumer.
 *
 * Requirement sources:
 *   - 1.3 `AUTH_EMAIL_ALREADY_REGISTERED`
 *   - 1.4 `AUTH_INVALID_CREDENTIALS`, `AUTH_USER_DISABLED`
 *   - 1.11 `AUTH_CSRF_MISMATCH`
 *   - 2.4 `HIERARCHY_SOFT_DEPTH_WARNING`
 *   - 2.6 `HIERARCHY_CYCLE_FORBIDDEN`
 *   - 2.7 `HIERARCHY_CROSS_TENANT_MOVE_FORBIDDEN`
 *   - 3.4 `TAX_PROFILE_UNAVAILABLE`
 *   - 8.7 `QUOTE_EXPIRED`
 *   - 12.2 `BALANCE_DUPLICATE_IDEMPOTENCY_KEY`
 *   - 12.3 `BALANCE_INSUFFICIENT_PREPAID`
 *   - 12.4 `BALANCE_CREDIT_LIMIT_EXCEEDED`
 *   - 17.4 `AUDIT_WRITE_FAILED`
 *   - 4.3 / 5.3.1 `USER_DISABLED`
 *   - 5.3.5 `NO_GRANT`
 *   - 5.3.2–5.3.3 `USER_OVERRIDE`
 *   - 5.3.4 `ROLE`
 *
 * The six generic codes (`VALIDATION_FAILED`, `NOT_FOUND`, `UNAUTHENTICATED`,
 * `FORBIDDEN`, `CONFLICT`, `RATE_LIMITED`, `INTERNAL_ERROR`) are the catch-all
 * envelope codes used by the global HTTP exception filter when mapping Nest
 * built-in exceptions and unknown throws.
 *
 * Both a type-level union ({@link ErrorCode}) and a runtime constant
 * ({@link ErrorCodes}) are exported so call sites can narrow statically
 * *and* reference the code value without string duplication:
 *
 * ```ts
 * throw new DomainError(ErrorCodes.QUOTE_EXPIRED, 'quote has expired');
 * ```
 */

export const ErrorCodes = {
  // ---- Auth (Requirement 1) -------------------------------------------
  AUTH_EMAIL_ALREADY_REGISTERED: 'AUTH_EMAIL_ALREADY_REGISTERED',
  AUTH_CSRF_MISMATCH: 'AUTH_CSRF_MISMATCH',
  AUTH_TOKEN_INVALID: 'AUTH_TOKEN_INVALID',
  AUTH_REFRESH_THEFT_DETECTED: 'AUTH_REFRESH_THEFT_DETECTED',
  AUTH_REFRESH_REVOKED: 'AUTH_REFRESH_REVOKED',
  AUTH_INVALID_CREDENTIALS: 'AUTH_INVALID_CREDENTIALS',
  AUTH_USER_DISABLED: 'AUTH_USER_DISABLED',
  AUTH_MFA_REQUIRED: 'AUTH_MFA_REQUIRED',
  AUTH_EMAIL_VERIFICATION_INVALID: 'AUTH_EMAIL_VERIFICATION_INVALID',
  AUTH_PASSWORD_RESET_INVALID: 'AUTH_PASSWORD_RESET_INVALID',

  // ---- Hierarchy (Requirement 2) --------------------------------------
  HIERARCHY_SOFT_DEPTH_WARNING: 'HIERARCHY_SOFT_DEPTH_WARNING',
  HIERARCHY_CYCLE_FORBIDDEN: 'HIERARCHY_CYCLE_FORBIDDEN',
  HIERARCHY_CROSS_TENANT_MOVE_FORBIDDEN: 'HIERARCHY_CROSS_TENANT_MOVE_FORBIDDEN',

  // ---- Tax profile (Requirement 3) ------------------------------------
  TAX_PROFILE_UNAVAILABLE: 'TAX_PROFILE_UNAVAILABLE',

  // ---- Quoting (Requirement 8) ----------------------------------------
  QUOTE_EXPIRED: 'QUOTE_EXPIRED',
  QUOTE_NOT_FOUND: 'QUOTE_NOT_FOUND',
  QUOTE_NO_CARRIERS_AVAILABLE: 'QUOTE_NO_CARRIERS_AVAILABLE',

  // ---- Balance (Requirement 12) ---------------------------------------
  BALANCE_DUPLICATE_IDEMPOTENCY_KEY: 'BALANCE_DUPLICATE_IDEMPOTENCY_KEY',
  BALANCE_INSUFFICIENT_PREPAID: 'BALANCE_INSUFFICIENT_PREPAID',
  BALANCE_CREDIT_LIMIT_EXCEEDED: 'BALANCE_CREDIT_LIMIT_EXCEEDED',

  // ---- Audit (Requirement 17) -----------------------------------------
  AUDIT_WRITE_FAILED: 'AUDIT_WRITE_FAILED',

  // ---- Users (Requirement 4) ------------------------------------------
  // Invitation + user-lifecycle + user-group errors. Surfaced by the
  // `src/modules/users` module; each has an `instanceof`-matching
  // subclass in `users/domain/errors.ts`.
  INVITATION_NOT_FOUND: 'INVITATION_NOT_FOUND',
  INVITATION_EXPIRED: 'INVITATION_EXPIRED',
  INVITATION_ALREADY_ACCEPTED: 'INVITATION_ALREADY_ACCEPTED',
  USER_EMAIL_TAKEN: 'USER_EMAIL_TAKEN',
  USER_ALREADY_ENABLED: 'USER_ALREADY_ENABLED',
  USER_NOT_FOUND: 'USER_NOT_FOUND',
  USER_GROUP_NOT_FOUND: 'USER_GROUP_NOT_FOUND',
  USER_GROUP_NAME_CONFLICT: 'USER_GROUP_NAME_CONFLICT',
  USER_CROSS_ACCOUNT_FORBIDDEN: 'USER_CROSS_ACCOUNT_FORBIDDEN',

  // ---- Permission resolution reasons (Requirement 4 & 5) --------------
  // Surfaced as the `reason` field of a permission decision today, and
  // reused here so denied-access responses can carry a consistent code.
  USER_DISABLED: 'USER_DISABLED',
  NO_GRANT: 'NO_GRANT',
  USER_OVERRIDE: 'USER_OVERRIDE',
  ROLE: 'ROLE',

  // ---- Roles + per-user permission overrides (Requirement 5 & 20) -----
  // Surfaced by the permissions admin endpoints (tasks 22.1 – 22.5).
  ROLE_NOT_FOUND: 'ROLE_NOT_FOUND',
  ROLE_CODE_CONFLICT: 'ROLE_CODE_CONFLICT',
  ROLE_IN_USE: 'ROLE_IN_USE',
  ROLE_IS_SYSTEM: 'ROLE_IS_SYSTEM',
  PERMISSION_CODE_UNKNOWN: 'PERMISSION_CODE_UNKNOWN',
  USER_PERMISSION_NOT_FOUND: 'USER_PERMISSION_NOT_FOUND',
  USER_PERMISSION_EXPIRY_INVALID: 'USER_PERMISSION_EXPIRY_INVALID',

  // ---- Generic envelope fallbacks -------------------------------------
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  NOT_FOUND: 'NOT_FOUND',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

/**
 * Union of every known platform error code. TypeScript narrows
 * `typeof ErrorCodes[K]` to the exact string literal, so passing a
 * non-enumerated string to `DomainError#code` is a compile error.
 */
export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];
