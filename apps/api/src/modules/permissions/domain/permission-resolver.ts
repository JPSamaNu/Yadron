/**
 * Pure permission resolver (task 9.2).
 *
 * Requirements: 5.1, 5.2, 5.3.1–5.3.5, 5.4, 5.5.
 * Design refs: §1.9, §2.4, §3.4.
 *
 * Decides whether a user `u` may perform action `c` right now.
 * This file is deliberately free of NestJS decorators, Prisma, Redis
 * or any I/O. The surrounding service (task 9.5/9.6) loads the grants
 * from the DB + cache and calls `resolvePermission` with the already
 * materialised state; by keeping the decision logic pure we get:
 *
 *   1. Property-based tests (task 9.3/9.4) that exercise the decision
 *      order across thousands of arbitrary inputs with no fixtures.
 *   2. Determinism — same inputs, same output, every time.
 *   3. Clock injection (`now`) for expiry comparisons, which keeps the
 *      function testable without freezing the system clock.
 *
 * Decision order (requirement 5.3):
 *   1. `user.disabledAt !== null`            → `DENY / USER_DISABLED`
 *   2. Active `UserPermission` with DENY     → `DENY / USER_OVERRIDE`
 *   3. Active `UserPermission` with ALLOW    → `ALLOW / USER_OVERRIDE`
 *   4. Any `RolePermission` grants the code  → `ALLOW / ROLE` at widest
 *                                              granted `dataScope`
 *   5. Otherwise                             → `DENY / NO_GRANT`
 *
 * Scope widening (requirement 5.5, design §2.4 "Actually, we pick the
 * widest scope because a role granting SUBTREE trumps a role granting
 * OWN"): among multiple matching role grants, the union's scope is the
 * widest of `OWN < ACCOUNT < SUBTREE < GLOBAL`. A per-user ALLOW
 * override uses the override's scope verbatim — callers that want
 * override-narrows-role semantics apply that rule in the service
 * layer, not here. Design §2.4 is explicit: "Narrowest only applies to
 * per-user overrides reducing scope" — that policy lives one layer up.
 *
 * A missing `dataScope` on a role grant or override (`null`) falls back
 * to the permission's `defaultDataScope` from the catalog, matching the
 * seed's intent that roles inherit the catalog default unless they
 * explicitly narrow it.
 *
 * The `isDangerous` flag is pulled from the catalog and attached to
 * every decision so the audit layer / UI can render confirmation gates
 * without a second lookup.
 */

import {
  PERMISSION_CATALOG,
  type DataScope,
  type PermissionCode,
} from './permission-catalog';

/** `ALLOW` lets the caller proceed; `DENY` blocks the request. */
export type PermissionEffect = 'ALLOW' | 'DENY';

/**
 * Why the resolver reached its verdict. Mirrors the four reasons
 * enumerated by requirement 5.3 so the audit log / 403 response body
 * can surface the exact gate that fired.
 */
export type PermissionReason =
  | 'ROLE'
  | 'USER_OVERRIDE'
  | 'NO_GRANT'
  | 'USER_DISABLED';

/** The subset of `User` needed to make the decision. */
export interface ResolverUser {
  readonly id: string;
  readonly accountId: string;
  /** `null` when the user is active; any non-null value forces `DENY`. */
  readonly disabledAt: Date | null;
}

/**
 * Materialised `RolePermission` row. One entry per `(role, permission)`
 * assignment for every role the target user is a member of; the
 * resolver unions them across roles.
 */
export interface ResolverRoleGrant {
  readonly permissionCode: PermissionCode;
  /** `null` → use the catalog default. */
  readonly dataScope: DataScope | null;
  readonly isDangerous: boolean;
}

/** Materialised `UserPermission` row (per-user override). */
export interface ResolverUserOverride {
  readonly permissionCode: PermissionCode;
  readonly effect: PermissionEffect;
  /** `null` → use the catalog default. */
  readonly dataScope: DataScope | null;
  /** `null` → never expires; otherwise ignored once `now >= expiresAt`. */
  readonly expiresAt: Date | null;
}

/** All state the resolver needs to decide. Fully readonly. */
export interface PermissionResolverInput {
  readonly user: ResolverUser;
  readonly permissionCode: PermissionCode;
  readonly roleGrants: readonly ResolverRoleGrant[];
  readonly userOverrides: readonly ResolverUserOverride[];
  /** Injected clock — keeps the function pure and the tests stable. */
  readonly now: Date;
}

/**
 * Final decision surfaced to the guard / service layer.
 *
 * `grantedDataScope` is only present on `ALLOW` decisions (a DENY has
 * no data scope because there is no data access). `isDangerous`
 * echoes the catalog flag when the permission is known.
 */
export interface PermissionDecision {
  readonly effect: PermissionEffect;
  readonly reason: PermissionReason;
  readonly grantedDataScope?: DataScope;
  readonly isDangerous?: boolean;
}

// ---------------------------------------------------------------------------
// Internal helpers — kept file-scoped so the public API stays minimal.
// ---------------------------------------------------------------------------

/**
 * Total ordering on `DataScope` from narrowest to widest. Exported as
 * a `const` map so downstream modules (e.g. the Tenant-scoped
 * repository, task 9.7) can reuse the same ranking without
 * re-declaring it.
 */
const SCOPE_WIDTH: Readonly<Record<DataScope, number>> = {
  OWN: 0,
  ACCOUNT: 1,
  SUBTREE: 2,
  GLOBAL: 3,
};

function widerScope(a: DataScope, b: DataScope): DataScope {
  return SCOPE_WIDTH[a] >= SCOPE_WIDTH[b] ? a : b;
}

function isOverrideActive(
  override: ResolverUserOverride,
  now: Date,
): boolean {
  // A `null` `expiresAt` means "no expiry"; otherwise the override is
  // live up to (but not including) `expiresAt`. Using strict `>` means
  // an override whose expiry equals `now` to the millisecond counts as
  // already expired, matching the "at most one hour" TTL semantics
  // from requirement 5.11.
  return override.expiresAt === null || override.expiresAt.getTime() > now.getTime();
}

/**
 * Build a `PermissionDecision` while respecting
 * `exactOptionalPropertyTypes: true` — optional fields are included
 * only when we have a concrete value, never assigned `undefined`.
 */
function buildDecision(
  effect: PermissionEffect,
  reason: PermissionReason,
  grantedDataScope: DataScope | undefined,
  isDangerous: boolean | undefined,
): PermissionDecision {
  return {
    effect,
    reason,
    ...(grantedDataScope !== undefined ? { grantedDataScope } : {}),
    ...(isDangerous !== undefined ? { isDangerous } : {}),
  };
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

/**
 * Decide whether `input.user` may perform `input.permissionCode` at
 * `input.now`.
 *
 * Total (never throws for valid inputs), deterministic, side-effect
 * free. Returned object is a new value on every call — safe to cache,
 * compare with `toEqual`, or serialise.
 */
export function resolvePermission(
  input: PermissionResolverInput,
): PermissionDecision {
  const { user, permissionCode, roleGrants, userOverrides, now } = input;

  const catalogEntry = PERMISSION_CATALOG.find(
    (p) => p.code === permissionCode,
  );
  const dangerous: boolean | undefined = catalogEntry?.isDangerous;
  const defaultScope: DataScope | undefined = catalogEntry?.defaultDataScope;

  // 1. Disabled user — short-circuits every other rule (requirement 5.3.1).
  if (user.disabledAt !== null) {
    return buildDecision('DENY', 'USER_DISABLED', undefined, dangerous);
  }

  // 2+3. Active user overrides for this exact code.
  const activeOverrides = userOverrides.filter(
    (o) => o.permissionCode === permissionCode && isOverrideActive(o, now),
  );

  // DENY dominates any ALLOW in the same stack (requirement 5.3.2,
  // Property 2 — "DENY dominance").
  const denyOverride = activeOverrides.find((o) => o.effect === 'DENY');
  if (denyOverride !== undefined) {
    return buildDecision('DENY', 'USER_OVERRIDE', undefined, dangerous);
  }

  const allowOverride = activeOverrides.find((o) => o.effect === 'ALLOW');
  if (allowOverride !== undefined) {
    const scope: DataScope | undefined =
      allowOverride.dataScope ?? defaultScope;
    return buildDecision('ALLOW', 'USER_OVERRIDE', scope, dangerous);
  }

  // 4. Role grants — union across every role, widest scope wins.
  const matchingGrants = roleGrants.filter(
    (g) => g.permissionCode === permissionCode,
  );
  if (matchingGrants.length > 0) {
    let widest: DataScope | undefined;
    for (const grant of matchingGrants) {
      const s: DataScope | undefined = grant.dataScope ?? defaultScope;
      if (s === undefined) continue;
      widest = widest === undefined ? s : widerScope(widest, s);
    }
    return buildDecision('ALLOW', 'ROLE', widest, dangerous);
  }

  // 5. Default deny (requirement 5.3.5).
  return buildDecision('DENY', 'NO_GRANT', undefined, dangerous);
}
