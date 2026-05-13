/**
 * Admin-surface domain value types for the permissions module
 * (tasks 22.1 – 22.5).
 *
 * These plain value shapes travel between services, repositories,
 * and controllers inside the admin CRUD surface. No NestJS /
 * Prisma imports — the domain layer stays framework-agnostic,
 * matching the permission catalog + resolver that already live in
 * `domain/`.
 *
 * Requirement refs:
 *   - 5.1 / 5.2 — roles are named bundles of permissions; tenants
 *     own their own roles while system roles have `accountId = null`.
 *   - 5.3.2 / 5.3.3 — per-user overrides carry an explicit effect,
 *     optional scope and optional expiry. The pure resolver
 *     consumes them verbatim (see `permission-resolver.ts`).
 *   - 5.6 — every mutation that touches these shapes bumps the
 *     owning user's `permVersion` so the resolver's cache
 *     invalidates on the next read.
 *   - 20.1 / 20.2 — admin UI surfaces roles, their permissions,
 *     and per-user overrides for preview + edit.
 *   - 20.3 — the effective-permission preview endpoint composes
 *     these shapes into a resolved map for a single user.
 */

import type {
  DataScope,
  PermissionCode,
} from './permission-catalog';
import type {
  PermissionEffect,
  PermissionReason,
} from './permission-resolver';

/**
 * Narrow view of a `Role` row exposed through the admin API.
 *
 * System roles carry `accountId = null` and `isSystem = true`;
 * tenant roles carry a concrete `accountId` and `isSystem = false`.
 * The DB enforces `(accountId, code)` uniqueness through two
 * partial unique indexes (see
 * `prisma/migrations/20260510223524_permissions/migration.sql`).
 */
export interface RoleSummary {
  readonly id: string;
  readonly accountId: string | null;
  readonly code: string;
  readonly label: string;
  readonly isSystem: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/**
 * A single `(permissionCode, dataScope)` grant attached to a role
 * (`RolePermission` row). A `null` scope means the resolver falls
 * back to the catalog's `defaultDataScope` for that permission.
 */
export interface RolePermissionGrant {
  readonly permissionCode: PermissionCode;
  readonly dataScope: DataScope | null;
}

/**
 * Full role read surface. `permissions` is the denormalised set of
 * grants the admin UI renders in the role editor.
 */
export interface RoleWithPermissions extends RoleSummary {
  readonly permissions: readonly RolePermissionGrant[];
}

/**
 * Narrow view of a `UserRole` join row. Emitted by the user-role
 * endpoints so the admin UI can render the membership list without
 * a second round-trip to load role metadata.
 */
export interface UserRoleAssignment {
  readonly userId: string;
  readonly roleId: string;
  readonly roleCode: string;
  readonly roleLabel: string;
  readonly assignedAt: Date;
}

/**
 * Per-user permission override. Mirrors the `UserPermission` row
 * plus a few denormalised fields the admin UI needs. `expiresAt`
 * is nullable — `null` means "never expires".
 */
export interface UserPermissionOverride {
  readonly userId: string;
  readonly permissionCode: PermissionCode;
  readonly effect: PermissionEffect;
  readonly dataScope: DataScope | null;
  readonly expiresAt: Date | null;
  readonly grantedByUserId: string | null;
  readonly createdAt: Date;
}

/**
 * One row in the effective-permission preview response. Matches
 * the `MePermissionEntry` shape (used by `/me/permissions`) so the
 * admin UI can reuse the permission renderer.
 *
 * `dataScope` is only populated on ALLOW decisions; DENY has no
 * scope because there is no data access. `isDangerous` echoes the
 * catalog flag so the UI can render the confirmation gate without
 * a second lookup.
 */
export interface EffectivePermissionEntry {
  readonly code: PermissionCode;
  readonly effect: PermissionEffect;
  readonly reason: PermissionReason;
  readonly dataScope?: DataScope;
  readonly isDangerous?: boolean;
}

/**
 * Envelope for the effective-permission preview endpoint. Carries
 * the target user id, their current `permVersion`, and the
 * fully-resolved decision for every code in the catalog.
 */
export interface EffectivePermissionsResponse {
  readonly userId: string;
  readonly accountId: string;
  readonly permVersion: number;
  readonly permissions: readonly EffectivePermissionEntry[];
}
