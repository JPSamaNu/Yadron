/**
 * `RoleService` — CRUD orchestration over the `role` table
 * (task 22.1).
 *
 * Design refs:
 *   - §3.4 — roles are tenant-visible presets; every mutation audits
 *     the before/after snapshot in the same Prisma transaction.
 *   - §2.4 — system roles live with `accountId = NULL` + `isSystem =
 *     true`; we never allow editing or deleting them over HTTP.
 *
 * Requirement refs:
 *   - 5.1 / 5.2 — roles carry `code` + `label` scoped by `(accountId,
 *     code)`. The service pre-checks the collision so the API
 *     surfaces `ROLE_CODE_CONFLICT` (HTTP 409) instead of the raw
 *     Prisma `P2002`.
 *   - 5.6 — deleting a role is blocked while any user carries it
 *     (`ROLE_IN_USE`, HTTP 409). Allowing the delete would silently
 *     strip every member of the grant without bumping their
 *     `permVersion`, leaving them with stale cached decisions.
 *   - 17.1 — every mutation writes an audit row. `role.created`,
 *     `role.updated`, and `role.deleted` match the convention the
 *     users module established.
 *   - 20.1 — admin UI consumes these services over the
 *     `backoffice.roles.edit`-gated HTTP endpoints.
 */

import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { PrismaService } from '../../../infra/prisma/prisma.service';

import {
  RoleCodeConflictError,
  RoleInUseError,
  RoleIsSystemError,
  RoleNotFoundError,
} from '../domain/admin-errors';
import type {
  RoleSummary,
  RoleWithPermissions,
} from '../domain/admin-types';
import { RolePermissionRepository } from '../repositories/role-permission.repository';
import { RoleRepository } from '../repositories/role.repository';

/**
 * Caller context threaded through every mutation. Mirrors the shape
 * the users module uses so controllers construct one object per
 * request.
 */
export interface RoleActor {
  readonly userId: string;
  readonly accountId: string;
}

@Injectable()
export class RoleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly roles: RoleRepository,
    private readonly rolePermissions: RolePermissionRepository,
    private readonly audit: AuditLoggerService,
  ) {}

  /**
   * List roles visible to the caller. System roles are always
   * surfaced alongside the caller's own tenant roles so the admin UI
   * can preview the seeded presets.
   */
  async list(input: { actor: RoleActor }): Promise<readonly RoleSummary[]> {
    return this.roles.list({ accountId: input.actor.accountId });
  }

  /**
   * Fetch a role by id, including its `RolePermission` rows.
   * Rejects with `ROLE_NOT_FOUND` when the row does not exist or the
   * caller may not see it (tenant role from a different account).
   */
  async findById(input: {
    actor: RoleActor;
    roleId: string;
  }): Promise<RoleWithPermissions> {
    const role = await this.roles.findByIdWithPermissions(input.roleId);
    if (role === null) {
      throw new RoleNotFoundError(`Role ${input.roleId} not found.`, {
        roleId: input.roleId,
      });
    }
    this.assertVisibleToActor(role, input.actor);
    return role;
  }

  /**
   * Create a new tenant role. Rejects with `ROLE_CODE_CONFLICT` when
   * `(accountId, code)` collides. System-scoped roles
   * (`accountId = null`) are forbidden on this path — they can only
   * be created by the seed script.
   */
  async create(input: {
    actor: RoleActor;
    accountId: string | null;
    code: string;
    label: string;
  }): Promise<RoleSummary> {
    if (input.accountId === null) {
      // Prevent tenants from creating a platform-wide system role
      // through the admin surface. Seeding is the only supported
      // path for system roles.
      throw new RoleIsSystemError(
        'System roles cannot be created through the admin surface.',
        { accountId: null },
      );
    }
    // Tenants can only create roles under their own account.
    if (input.accountId !== input.actor.accountId) {
      throw new RoleIsSystemError(
        'Cannot create a role on a different account.',
        {
          actorAccountId: input.actor.accountId,
          targetAccountId: input.accountId,
        },
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.roles.findByCode(
        { accountId: input.accountId, code: input.code },
        tx,
      );
      if (existing !== null) {
        throw new RoleCodeConflictError(
          `A role with code "${input.code}" already exists for this account.`,
          { accountId: input.accountId, code: input.code },
        );
      }

      const role = await this.roles.create(
        {
          accountId: input.accountId,
          code: input.code,
          label: input.label,
          isSystem: false,
        },
        tx,
      );

      await this.audit.log(
        {
          action: 'role.created',
          targetType: 'Role',
          targetId: role.id,
          accountId: input.actor.accountId,
          actorUserId: input.actor.userId,
          after: {
            id: role.id,
            accountId: role.accountId,
            code: role.code,
            label: role.label,
            isSystem: role.isSystem,
          },
        },
        tx,
      );

      return role;
    });
  }

  /**
   * Patch a role's `code` / `label`. System roles are read-only —
   * attempting to update one surfaces `ROLE_IS_SYSTEM` (HTTP 409).
   * Code collisions are pre-checked so the error carries the
   * meaningful `(accountId, code)` detail rather than a bare Prisma
   * `P2002`.
   */
  async update(input: {
    actor: RoleActor;
    roleId: string;
    patch: { code?: string; label?: string };
  }): Promise<RoleSummary> {
    return this.prisma.$transaction(async (tx) => {
      const role = await this.roles.findById(input.roleId, tx);
      if (role === null) {
        throw new RoleNotFoundError(`Role ${input.roleId} not found.`, {
          roleId: input.roleId,
        });
      }
      this.assertVisibleToActor(role, input.actor);
      if (role.isSystem) {
        throw new RoleIsSystemError(
          `Role ${input.roleId} is a system role and cannot be updated.`,
          { roleId: input.roleId, code: role.code },
        );
      }

      if (input.patch.code !== undefined && input.patch.code !== role.code) {
        const conflict = await this.roles.findByCode(
          { accountId: role.accountId, code: input.patch.code },
          tx,
        );
        if (conflict !== null && conflict.id !== role.id) {
          throw new RoleCodeConflictError(
            `A role with code "${input.patch.code}" already exists for this account.`,
            { accountId: role.accountId, code: input.patch.code },
          );
        }
      }

      const patch: { code?: string; label?: string } = {};
      if (input.patch.code !== undefined) patch.code = input.patch.code;
      if (input.patch.label !== undefined) patch.label = input.patch.label;

      const updated = await this.roles.update(role.id, patch, tx);

      await this.audit.log(
        {
          action: 'role.updated',
          targetType: 'Role',
          targetId: role.id,
          accountId: input.actor.accountId,
          actorUserId: input.actor.userId,
          before: { code: role.code, label: role.label },
          after: { code: updated.code, label: updated.label },
        },
        tx,
      );

      return updated;
    });
  }

  /**
   * Delete a tenant role. Blocks on three conditions:
   *   1. Role does not exist → `ROLE_NOT_FOUND` (404).
   *   2. Role is a system role → `ROLE_IS_SYSTEM` (409).
   *   3. Role still has active `UserRole` assignments →
   *      `ROLE_IN_USE` (409). Requirement 5.6 — we will not silently
   *      strip permissions from active members; the operator must
   *      explicitly revoke each membership first.
   *
   * The RolePermission rows cascade via the DB FK; we delete them
   * explicitly inside the transaction to keep the audit payload
   * complete (so the audit row records the grants that existed at
   * delete time).
   */
  async delete(input: {
    actor: RoleActor;
    roleId: string;
  }): Promise<{ roleId: string }> {
    return this.prisma.$transaction(async (tx) => {
      const role = await this.roles.findByIdWithPermissions(
        input.roleId,
        tx,
      );
      if (role === null) {
        throw new RoleNotFoundError(`Role ${input.roleId} not found.`, {
          roleId: input.roleId,
        });
      }
      this.assertVisibleToActor(role, input.actor);
      if (role.isSystem) {
        throw new RoleIsSystemError(
          `Role ${input.roleId} is a system role and cannot be deleted.`,
          { roleId: input.roleId, code: role.code },
        );
      }

      const assignmentCount = await this.roles.countAssignments(role.id, tx);
      if (assignmentCount > 0) {
        throw new RoleInUseError(
          `Role ${input.roleId} still has ${assignmentCount} user(s) assigned.`,
          { roleId: input.roleId, assignmentCount },
        );
      }

      // Drop grants first so the audit row can snapshot them. The FK
      // would cascade anyway; doing it explicitly keeps the sequence
      // deterministic and lets the audit capture the "before" state.
      await this.rolePermissions.deleteAllForRole(role.id, tx);
      await this.roles.delete(role.id, tx);

      await this.audit.log(
        {
          action: 'role.deleted',
          targetType: 'Role',
          targetId: role.id,
          accountId: input.actor.accountId,
          actorUserId: input.actor.userId,
          before: {
            id: role.id,
            accountId: role.accountId,
            code: role.code,
            label: role.label,
            isSystem: role.isSystem,
            permissions: role.permissions.map((p) => ({
              permissionCode: p.permissionCode,
              dataScope: p.dataScope,
            })),
          },
        },
        tx,
      );

      return { roleId: role.id };
    });
  }

  // ------------------------------------------------------------------
  // Internal helpers
  // ------------------------------------------------------------------

  /**
   * Enforce cross-tenant isolation on reads / writes. System roles
   * (`accountId === null`) are visible to every tenant; tenant roles
   * are only visible to their owning account. Cross-tenant access
   * surfaces as `ROLE_NOT_FOUND` to avoid leaking role existence
   * across tenants.
   */
  private assertVisibleToActor(
    role: { accountId: string | null; id: string },
    actor: RoleActor,
  ): void {
    if (role.accountId === null) return;
    if (role.accountId !== actor.accountId) {
      throw new RoleNotFoundError(`Role ${role.id} not found.`, {
        roleId: role.id,
      });
    }
  }
}

/**
 * Helper Prisma type re-exported so downstream tests can construct
 * fake transaction clients without reaching into `@prisma/client`.
 * @internal
 */
export type RoleServiceTxClient = Prisma.TransactionClient;
