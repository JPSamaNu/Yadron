/**
 * `UserRolesService` — grant / revoke roles on a user (task 22.3).
 *
 * Design refs:
 *   - §3.4 — role membership is the source of the resolver's step-4
 *     input; a change here bumps `permVersion` in the same
 *     transaction so cached decisions invalidate on the next read.
 *   - §1.9 — roles never deny; revoking a role only removes ALLOW
 *     grants the user otherwise inherited through the role.
 *
 * Requirement refs:
 *   - 5.6 — every assignment / revocation increments
 *     `User.permVersion` atomically with the domain write.
 *   - 20.1 — admin UI grants and revokes by `(userId, roleId)`.
 *   - 17.1 — every mutation writes an audit row.
 *
 * Tenant guarantees:
 *   - The target user must live within the caller's tenant root.
 *   - Tenant roles must belong to the caller's account (or be a
 *     system role with `accountId = null`). Cross-tenant grants
 *     are rejected with `ROLE_NOT_FOUND`.
 */

import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { PrismaService } from '../../../infra/prisma/prisma.service';

import { RoleNotFoundError } from '../domain/admin-errors';
import type { UserRoleAssignment } from '../domain/admin-types';
import { RoleRepository } from '../repositories/role.repository';
import { UserRoleRepository } from '../repositories/user-role.repository';

import type { RoleActor } from './role.service';

/**
 * Thrown when the target user is missing or outside the caller's
 * tenant. We reuse the typed error class shape the users module
 * already defines.
 */
import { UserNotFoundError } from '../../users/domain/errors';

@Injectable()
export class UserRolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly roles: RoleRepository,
    private readonly userRoles: UserRoleRepository,
    private readonly audit: AuditLoggerService,
  ) {}

  /** List the roles currently assigned to a user. */
  async listForUser(input: {
    actor: RoleActor;
    userId: string;
  }): Promise<readonly UserRoleAssignment[]> {
    // Tenant isolation: callers can only read memberships for users
    // in their own tenant. We query first and filter on the fly —
    // the repository returns the joined role rows.
    await this.assertUserInTenant(input.userId, input.actor);
    return this.userRoles.listForUser(input.userId);
  }

  /**
   * Assign a role to a user. Idempotent — re-assigning the same role
   * is a no-op. We still bump `permVersion` on the first grant so
   * any stale cache entry invalidates. On the idempotent second
   * call we skip the audit fan-out and the version bump.
   */
  async assign(input: {
    actor: RoleActor;
    userId: string;
    roleId: string;
  }): Promise<UserRoleAssignment> {
    return this.prisma.$transaction(async (tx) => {
      const user = await this.loadUserInTenant(input.userId, input.actor, tx);

      const role = await this.roles.findById(input.roleId, tx);
      if (role === null) {
        throw new RoleNotFoundError(`Role ${input.roleId} not found.`, {
          roleId: input.roleId,
        });
      }
      // Tenant roles must belong to the caller's account.
      if (role.accountId !== null && role.accountId !== input.actor.accountId) {
        throw new RoleNotFoundError(`Role ${input.roleId} not found.`, {
          roleId: input.roleId,
        });
      }

      const existing = await this.userRoles.findEdge(
        { userId: user.id, roleId: role.id },
        tx,
      );

      const assignment = await this.userRoles.assign(
        { userId: user.id, roleId: role.id },
        tx,
      );

      if (existing === null) {
        // Fresh grant — bump permVersion + audit.
        await tx.user.update({
          where: { id: user.id },
          data: { permVersion: { increment: 1 } },
          select: { permVersion: true },
        });
        await this.audit.log(
          {
            action: 'user_role.assigned',
            targetType: 'User',
            targetId: user.id,
            accountId: input.actor.accountId,
            actorUserId: input.actor.userId,
            after: {
              userId: user.id,
              roleId: role.id,
              roleCode: role.code,
            },
          },
          tx,
        );
      }

      return assignment;
    });
  }

  /**
   * Revoke a role from a user. Returns `{ revoked: boolean }` so
   * callers can distinguish the first-success path from an
   * idempotent no-op.
   */
  async revoke(input: {
    actor: RoleActor;
    userId: string;
    roleId: string;
  }): Promise<{ revoked: boolean }> {
    return this.prisma.$transaction(async (tx) => {
      const user = await this.loadUserInTenant(input.userId, input.actor, tx);

      const role = await this.roles.findById(input.roleId, tx);
      if (role === null) {
        throw new RoleNotFoundError(`Role ${input.roleId} not found.`, {
          roleId: input.roleId,
        });
      }
      if (role.accountId !== null && role.accountId !== input.actor.accountId) {
        throw new RoleNotFoundError(`Role ${input.roleId} not found.`, {
          roleId: input.roleId,
        });
      }

      const removed = await this.userRoles.revoke(
        { userId: user.id, roleId: role.id },
        tx,
      );

      if (removed) {
        await tx.user.update({
          where: { id: user.id },
          data: { permVersion: { increment: 1 } },
          select: { permVersion: true },
        });
        await this.audit.log(
          {
            action: 'user_role.revoked',
            targetType: 'User',
            targetId: user.id,
            accountId: input.actor.accountId,
            actorUserId: input.actor.userId,
            before: {
              userId: user.id,
              roleId: role.id,
              roleCode: role.code,
            },
          },
          tx,
        );
      }

      return { revoked: removed };
    });
  }

  // ------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------

  private async assertUserInTenant(
    userId: string,
    actor: RoleActor,
  ): Promise<void> {
    await this.loadUserInTenant(userId, actor);
  }

  /**
   * Load the minimal user fields required + enforce tenant
   * isolation. Returns the in-tenant user row or throws
   * `USER_NOT_FOUND` so cross-tenant existence never leaks.
   */
  private async loadUserInTenant(
    userId: string,
    actor: RoleActor,
    tx?: Prisma.TransactionClient,
  ): Promise<{ id: string; tenantRootId: string; accountId: string }> {
    const client = tx ?? this.prisma;
    const user = await client.user.findUnique({
      where: { id: userId },
      select: { id: true, tenantRootId: true, accountId: true },
    });
    if (user === null) {
      throw new UserNotFoundError(`User ${userId} not found.`, { userId });
    }
    // Tenant check: accept when the user lives on the actor's
    // account or when the user's tenant root matches the actor's
    // account (root-admin session). Sub-account admin scope will
    // tighten in a later phase once `tenantRootId` is on the JWT.
    if (
      user.accountId !== actor.accountId &&
      user.tenantRootId !== actor.accountId
    ) {
      throw new UserNotFoundError(`User ${userId} not found.`, { userId });
    }
    return user;
  }
}
