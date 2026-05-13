/**
 * Shared ambient types for the frontend (task 10.1).
 *
 * These mirror the API shape documented at
 *   - `apps/api/src/modules/permissions/controllers/me.controller.ts`
 *   - `apps/api/src/modules/permissions/domain/permission-catalog.ts`
 *
 * They live here as hand-written mirrors until task 10.6 wires the
 * `openapi-typescript-codegen` generator; once that lands, `PermissionCode`
 * et al. will be re-exported from `@yadron/contracts`.
 */

/** Authenticated principal's user + account anchor (login response). */
export interface UserContext {
  readonly userId: string;
  readonly accountId: string;
}

/**
 * Every permission code the platform understands. Kept as a broad string
 * today; regenerated as a literal union from the OpenAPI schema in 10.6.
 */
export type PermissionCode = string;

/** Total-order enum used by ALLOW decisions to describe row visibility. */
export type DataScope = 'OWN' | 'ACCOUNT' | 'SUBTREE' | 'GLOBAL';

/** `ALLOW` lets the caller proceed; `DENY` blocks the request. */
export type PermissionEffect = 'ALLOW' | 'DENY';

/** Why the resolver reached its verdict (requirement 5.3). */
export type PermissionReason =
  | 'ROLE'
  | 'USER_OVERRIDE'
  | 'NO_GRANT'
  | 'USER_DISABLED';

/** One entry in the `GET /me/permissions` response body. */
export interface PermissionDecision {
  readonly code: PermissionCode;
  readonly effect: PermissionEffect;
  readonly reason: PermissionReason;
  readonly dataScope?: DataScope;
  readonly isDangerous?: boolean;
}

/** Full `GET /me/permissions` response envelope. */
export interface MePermissionsResponse {
  readonly userId: string;
  readonly accountId: string;
  readonly permVersion: number;
  readonly permissions: readonly PermissionDecision[];
}

/**
 * Shared API error envelope.
 *
 * The backend wraps every failure in `{ ok: false, error: { code, message, ... } }`
 * via the global HTTP exception filter. The frontend maps `code` to a
 * localized string (design §1.17 — FE localizes, BE does not).
 */
export interface ApiErrorEnvelope {
  readonly ok: false;
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly details?: Record<string, unknown>;
  };
}

/** Successful envelope: a generic `{ ok: true, ...data }` for wrapped responses. */
export interface ApiOkEnvelope<T> {
  readonly ok: true;
  readonly data?: T;
}
