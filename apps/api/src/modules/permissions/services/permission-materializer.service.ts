/**
 * `PermissionMaterializerService` — loads everything the pure
 * {@link resolvePermission} function needs to decide (task 9.5/9.6).
 *
 * Design refs:
 *   - §3.4 — the resolver reads `user_permission`, `user_role`,
 *     `role_permission` joined with `permission` to build the
 *     decision inputs.
 *   - §1.5 — Prisma is the ORM of record; this service uses the
 *     generated client without raw SQL.
 *   - §2.4 — the permission tables are the authoritative source; any
 *     cache (task 9.5) is a downstream optimisation.
 *
 * Requirement refs:
 *   - 5.3.1–5.3.5 — the materialiser surfaces the exact state shape
 *     the pure resolver consumes; it does NOT pre-filter expired
 *     overrides beyond the `now` boundary so the resolver's
 *     decision order stays the single source of truth.
 *   - 5.6 — `permVersion` is returned alongside the state so the
 *     cache layer can pin the snapshot to the correct revision.
 *
 * The service is intentionally read-only. Writing to the permission
 * tables (role edits, override management) lands in later tasks and
 * lives in its own repository + service pair so the read path stays
 * hot-path friendly.
 */

import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../../infra/prisma/prisma.service';
import type {
  PermissionCode,
  DataScope,
} from '../domain/permission-catalog';
import type {
  PermissionEffect,
  ResolverRoleGrant,
  ResolverUserOverride,
  ResolverUser,
} from '../domain/permission-resolver';

/**
 * Snapshot surfaced to the resolver orchestrator. Every field matches
 * the pure resolver's input contract so the caller can pass the object
 * through with a single spread.
 */
export interface MaterializedPermissionState {
  /** Minimal user fields the resolver needs (id, accountId, disabledAt). */
  readonly user: ResolverUser;
  /**
   * Revision counter read from `User.permVersion` at materialisation
   * time. The cache layer uses it to detect stale entries without a
   * second round trip to Prisma.
   */
  readonly permVersion: number;
  /** Union of every role grant the user inherits through `UserRole`. */
  readonly roleGrants: readonly ResolverRoleGrant[];
  /**
   * Per-user overrides with `expiresAt` already filtered against the
   * caller-supplied clock — expired rows are dropped eagerly so the
   * cached payload stays small and future reads skip useless entries.
   */
  readonly userOverrides: readonly ResolverUserOverride[];
}

/**
 * Raised when the target user no longer exists. The resolver treats it
 * as a hard `DENY`; we hoist it into its own class so higher layers can
 * return a cookie-cleared 401 rather than a generic 403.
 */
export class PermissionUserNotFoundError extends Error {
  override readonly name = 'PermissionUserNotFoundError';
}

@Injectable()
export class PermissionMaterializerService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Load the full decision input for `userId` at wall-clock `now`.
   *
   * We issue a single round trip that fans out into three Prisma
   * `include` / `select` branches so the resolver can start consuming
   * the snapshot without waiting on additional queries. Prisma emits
   * this as a handful of SQL statements behind the scenes — the raw
   * SQL tuning is deferred until the P0.9 load test proves it matters.
   *
   * Expired user overrides are filtered using the injected `now` so
   * the clock stays testable; role grants are not date-bounded, so
   * every row survives through to the resolver.
   */
  async loadForUser(
    userId: string,
    now: Date,
  ): Promise<MaterializedPermissionState> {
    const row = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        accountId: true,
        disabledAt: true,
        permVersion: true,
        userRoles: {
          select: {
            role: {
              select: {
                rolePermissions: {
                  select: {
                    permissionCode: true,
                    dataScope: true,
                    permission: { select: { isDangerous: true } },
                  },
                },
              },
            },
          },
        },
        userPermissions: {
          select: {
            permissionCode: true,
            effect: true,
            dataScope: true,
            expiresAt: true,
          },
        },
      },
    });

    if (row === null) {
      throw new PermissionUserNotFoundError(
        `No user found for id ${userId}.`,
      );
    }

    const roleGrants: ResolverRoleGrant[] = [];
    for (const userRole of row.userRoles) {
      for (const rp of userRole.role.rolePermissions) {
        roleGrants.push({
          permissionCode: rp.permissionCode as PermissionCode,
          dataScope: (rp.dataScope ?? null) as DataScope | null,
          isDangerous: rp.permission.isDangerous,
        });
      }
    }

    const nowMs = now.getTime();
    const userOverrides: ResolverUserOverride[] = [];
    for (const up of row.userPermissions) {
      // Drop rows that expired strictly before `now`. Matches the
      // pure resolver's `>` check so a row whose `expiresAt` equals
      // `now` is already considered dead.
      if (up.expiresAt !== null && up.expiresAt.getTime() <= nowMs) {
        continue;
      }
      userOverrides.push({
        permissionCode: up.permissionCode as PermissionCode,
        effect: up.effect as PermissionEffect,
        dataScope: (up.dataScope ?? null) as DataScope | null,
        expiresAt: up.expiresAt,
      });
    }

    const user: ResolverUser = {
      id: row.id,
      accountId: row.accountId,
      disabledAt: row.disabledAt,
    };

    return {
      user,
      permVersion: row.permVersion,
      roleGrants,
      userOverrides,
    };
  }
}
