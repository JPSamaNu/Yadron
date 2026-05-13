/**
 * `UserPermissionsService` — CRUD for per-user permission overrides
 * (task 22.4).
 *
 * Design refs:
 *   - §3.4 — per-user overrides trump role grants (DENY wins over
 *     any ALLOW; an ALLOW override uses its own scope verbatim).
 *     Every edit bumps the target's `permVersion` so cached
 *     decisions invalidate on the next read.
 *   - §2.4 — `UserPermission` is uniquely keyed by
 *     `(userId, permissionCode)` so upsert matches the admin UI's
 *     "edit this one cell" workflow.
 *
 * Requirement refs:
 *   - 5.3.2 / 5.3.3 — overrides carry effect + optional scope +
 *     optional expiry.
 *   - 5.6 — every edit bumps `User.permVersion` atomically.
 *   - 17.1 — every mutation writes an audit row with before/after
 *     snapshots (including a past-override snapshot when the upsert
 *     replaces an existing row).
 *   - 20.2 / 20.4 — the admin UI operates on this surface; the
 *     permission code must exist in the canonical catalog.
 *
 * Gated by `permission.override.edit` (a dangerous permission) at
 * the controller layer — this service performs only the domain
 * writes + audit fan-out.
 */

import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { Clock, CLOCK } from '../../../core/clock/clock';
import { Inject } from '@nestjs/common';
import { PrismaService } from '../../../infra/prisma/prisma.service';

import {
  PermissionCodeUnknownError,
  UserPermissionExpiryInvalidError,
  UserPermissionNotFoundError,
} from '../domain/admin-errors';
import type { UserPermissionOverride } from '../domain/admin-types';
import {
  PERMISSION_CATALOG,
  type DataScope,
  type PermissionCode,
} from '../domain/permission-catalog';
import type { PermissionEffect } from '../domain/permission-resolver';
import { UserPermissionRepository } from '../repositories/user-permission.repository';

import { UserNotFoundError } from '../../users/domain/errors';

import type { RoleActor } from './role.service';

@Injectable()
export class UserPermissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly userPermissions: UserPermissionRepository,
    private readonly audit: AuditLoggerService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** List the overrides currently attached to `userId`. */
  async listForUser(input: {
    actor: RoleActor;
    userId: string;
  }): Promise<readonly UserPermissionOverride[]> {
    await this.loadUserInTenant(input.userId, input.actor);
    return this.userPermissions.listForUser(input.userId);
  }

  /**
   * Upsert an override. On replace, the audit row records the
   * previous effect / scope / expiry in `before` so operators can
   * reconstruct the decision timeline.
   *
   * Rejects with:
   *   - `USER_NOT_FOUND` if the target user lives outside the
   *     caller's tenant.
   *   - `PERMISSION_CODE_UNKNOWN` (HTTP 400) when `permissionCode`
   *     is not in the catalog.
   *   - `USER_PERMISSION_EXPIRY_INVALID` (HTTP 400) when
   *     `expiresAt` is in the past.
   */
  async upsert(input: {
    actor: RoleActor;
    userId: string;
    permissionCode: string;
    effect: PermissionEffect;
    dataScope: DataScope | null;
    expiresAt: Date | null;
  }): Promise<UserPermissionOverride> {
    this.assertCatalogCode(input.permissionCode);
    this.assertFutureExpiry(input.expiresAt);

    return this.prisma.$transaction(async (tx) => {
      const user = await this.loadUserInTenant(input.userId, input.actor, tx);

      const before = await this.userPermissions.findOne(
        {
          userId: user.id,
          permissionCode: input.permissionCode as PermissionCode,
        },
        tx,
      );

      const after = await this.userPermissions.upsert(
        {
          userId: user.id,
          permissionCode: input.permissionCode as PermissionCode,
          effect: input.effect,
          dataScope: input.dataScope,
          expiresAt: input.expiresAt,
          grantedByUserId: input.actor.userId,
        },
        tx,
      );

      // Bump permVersion so cached decisions invalidate. The resolver
      // probes `User.permVersion` on every call and will re-materialise
      // after this bump.
      await tx.user.update({
        where: { id: user.id },
        data: { permVersion: { increment: 1 } },
        select: { permVersion: true },
      });

      await this.audit.log(
        {
          action: before === null
            ? 'user_permission.created'
            : 'user_permission.updated',
          targetType: 'User',
          targetId: user.id,
          accountId: input.actor.accountId,
          actorUserId: input.actor.userId,
          ...(before !== null
            ? {
                before: {
                  permissionCode: before.permissionCode,
                  effect: before.effect,
                  dataScope: before.dataScope,
                  expiresAt:
                    before.expiresAt === null
                      ? null
                      : before.expiresAt.toISOString(),
                },
              }
            : {}),
          after: {
            permissionCode: after.permissionCode,
            effect: after.effect,
            dataScope: after.dataScope,
            expiresAt:
              after.expiresAt === null
                ? null
                : after.expiresAt.toISOString(),
            grantedByUserId: after.grantedByUserId,
          },
        },
        tx,
      );

      return after;
    });
  }

  /**
   * Delete an override. Returns `{ removed: boolean }` so callers
   * can distinguish first-success from an idempotent no-op.
   * Rejects with `USER_PERMISSION_NOT_FOUND` when the caller asked
   * for a non-existent row (HTTP 404) — preferred to a silent 204
   * because the admin UI should notice drift.
   */
  async delete(input: {
    actor: RoleActor;
    userId: string;
    permissionCode: string;
  }): Promise<{ removed: boolean }> {
    this.assertCatalogCode(input.permissionCode);

    return this.prisma.$transaction(async (tx) => {
      const user = await this.loadUserInTenant(input.userId, input.actor, tx);

      const before = await this.userPermissions.findOne(
        {
          userId: user.id,
          permissionCode: input.permissionCode as PermissionCode,
        },
        tx,
      );
      if (before === null) {
        throw new UserPermissionNotFoundError(
          `Override ${input.permissionCode} not set on user ${user.id}.`,
          { userId: user.id, permissionCode: input.permissionCode },
        );
      }

      const removed = await this.userPermissions.delete(
        {
          userId: user.id,
          permissionCode: input.permissionCode as PermissionCode,
        },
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
            action: 'user_permission.deleted',
            targetType: 'User',
            targetId: user.id,
            accountId: input.actor.accountId,
            actorUserId: input.actor.userId,
            before: {
              permissionCode: before.permissionCode,
              effect: before.effect,
              dataScope: before.dataScope,
              expiresAt:
                before.expiresAt === null
                  ? null
                  : before.expiresAt.toISOString(),
            },
          },
          tx,
        );
      }

      return { removed };
    });
  }

  // ------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------

  private assertCatalogCode(code: string): void {
    const known = PERMISSION_CATALOG.some((p) => p.code === code);
    if (!known) {
      throw new PermissionCodeUnknownError(
        `Permission code "${code}" is not in the canonical catalog.`,
        { unknownCodes: [code] },
      );
    }
  }

  private assertFutureExpiry(expiresAt: Date | null): void {
    if (expiresAt === null) return;
    const now = this.clock.now();
    if (expiresAt.getTime() <= now.getTime()) {
      throw new UserPermissionExpiryInvalidError(
        'expiresAt must be strictly in the future.',
        {
          expiresAt: expiresAt.toISOString(),
          now: now.toISOString(),
        },
      );
    }
  }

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
    if (
      user.accountId !== actor.accountId &&
      user.tenantRootId !== actor.accountId
    ) {
      throw new UserNotFoundError(`User ${userId} not found.`, { userId });
    }
    return user;
  }
}
