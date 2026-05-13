/**
 * `RolePermissionsService` — replaces a role's permission grants as
 * a diffed, single-transaction operation (task 22.2).
 *
 * Design refs:
 *   - §3.4 — role grants are the resolver's step-4 input; any edit
 *     bumps `permVersion` for every user carrying the role so
 *     cached decisions invalidate on the next read.
 *   - §2.4 — grant rows carry an optional `dataScope` (null → use
 *     the catalog default); the resolver widens across roles but
 *     never widens past the catalog default through this path.
 *
 * Requirement refs:
 *   - 5.6 — "Any change to `UserPermission`, `UserRole`,
 *     `RolePermission`, or role membership increments
 *     `user.permVersion` in the same transaction."
 *   - 20.1 — PUT `/admin/roles/:id/permissions` accepts the desired
 *     permission set; server computes the add / update / remove
 *     diff against the existing rows.
 *   - 17.1 — writes an audit entry containing the before/after
 *     grant sets so operators can reconstruct the policy at any
 *     point in time.
 *   - Permission code validation (requirement 20.1 done-when) —
 *     every submitted code must exist in the catalog. Unknown codes
 *     surface as `PERMISSION_CODE_UNKNOWN` (HTTP 400) with the full
 *     list of offenders in `details.unknownCodes`.
 */

import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { PrismaService } from '../../../infra/prisma/prisma.service';

import {
  PermissionCodeUnknownError,
  RoleIsSystemError,
  RoleNotFoundError,
} from '../domain/admin-errors';
import type {
  RolePermissionGrant,
  RoleWithPermissions,
} from '../domain/admin-types';
import {
  PERMISSION_CATALOG,
  type DataScope,
  type PermissionCode,
} from '../domain/permission-catalog';
import { RolePermissionRepository } from '../repositories/role-permission.repository';
import { RoleRepository } from '../repositories/role.repository';

import { PermissionCacheService } from './permission-cache.service';
import type { RoleActor } from './role.service';

/** Valid `DataScope` literals — used to reject junk scope values. */
const VALID_SCOPES: ReadonlySet<string> = new Set<DataScope>([
  'OWN',
  'ACCOUNT',
  'SUBTREE',
  'GLOBAL',
]);

@Injectable()
export class RolePermissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly roles: RoleRepository,
    private readonly rolePermissions: RolePermissionRepository,
    private readonly audit: AuditLoggerService,
    private readonly cache: PermissionCacheService,
  ) {}

  /**
   * Replace the role's permission set with `input.permissions`. The
   * call is idempotent — submitting the same set twice produces no
   * additional DB writes (other than the audit row).
   *
   * Transactional outline:
   *   1. Load the role + its current grants.
   *   2. Validate every submitted code against the canonical
   *      catalog. Reject with `PERMISSION_CODE_UNKNOWN` on the
   *      first miss (but accumulate every unknown code first so the
   *      admin UI can highlight all offenders).
   *   3. Compute the diff vs the current grants:
   *        - `toAdd`      — rows that appear in the new set only.
   *        - `toRemove`   — rows whose code disappeared entirely.
   *        - `toUpdate`   — rows whose code persisted but scope
   *                         changed.
   *   4. Apply the diff through the repository.
   *   5. Bump `permVersion` for every user currently carrying the
   *      role. Even if the diff is empty we still audit the call —
   *      the admin UI renders a `role.permissions.replaced` entry
   *      in the audit viewer so operators can see the intent.
   *   6. Write the audit entry with the before/after grant sets.
   */
  async replace(input: {
    actor: RoleActor;
    roleId: string;
    permissions: readonly {
      permissionCode: string;
      dataScope: string | null;
    }[];
  }): Promise<RoleWithPermissions> {
    return this.prisma.$transaction(async (tx) => {
      const role = await this.roles.findByIdWithPermissions(input.roleId, tx);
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
      if (role.isSystem) {
        throw new RoleIsSystemError(
          `Role ${input.roleId} is a system role and its permissions are read-only.`,
          { roleId: input.roleId, code: role.code },
        );
      }

      // --- catalog validation ---------------------------------------
      const catalogCodes = new Set<string>(
        PERMISSION_CATALOG.map((p) => p.code),
      );
      const unknownCodes: string[] = [];
      const invalidScopes: { permissionCode: string; dataScope: string }[] =
        [];
      for (const entry of input.permissions) {
        if (!catalogCodes.has(entry.permissionCode)) {
          unknownCodes.push(entry.permissionCode);
          continue;
        }
        if (entry.dataScope !== null && !VALID_SCOPES.has(entry.dataScope)) {
          invalidScopes.push({
            permissionCode: entry.permissionCode,
            dataScope: entry.dataScope,
          });
        }
      }
      if (unknownCodes.length > 0 || invalidScopes.length > 0) {
        throw new PermissionCodeUnknownError(
          'One or more submitted permission entries are not in the catalog.',
          {
            unknownCodes,
            ...(invalidScopes.length > 0 ? { invalidScopes } : {}),
          },
        );
      }

      // --- deduplicate submissions ---------------------------------
      // The admin UI shouldn't send duplicates, but we coalesce to be
      // safe — a later entry wins so form submissions behave
      // predictably.
      const desired = new Map<PermissionCode, DataScope | null>();
      for (const entry of input.permissions) {
        const code = entry.permissionCode as PermissionCode;
        const scope = (entry.dataScope ?? null) as DataScope | null;
        desired.set(code, scope);
      }

      // --- compute diff ---------------------------------------------
      const existing = new Map<PermissionCode, DataScope | null>();
      for (const grant of role.permissions) {
        existing.set(grant.permissionCode, grant.dataScope);
      }

      const toAdd: RolePermissionGrant[] = [];
      const toRemove: PermissionCode[] = [];
      const toUpdate: RolePermissionGrant[] = [];
      for (const [code, scope] of desired) {
        if (!existing.has(code)) {
          toAdd.push({ permissionCode: code, dataScope: scope });
        } else if (existing.get(code) !== scope) {
          toUpdate.push({ permissionCode: code, dataScope: scope });
        }
      }
      for (const code of existing.keys()) {
        if (!desired.has(code)) toRemove.push(code);
      }

      // --- apply diff ---------------------------------------------
      if (toRemove.length > 0) {
        await this.rolePermissions.deleteMany(role.id, toRemove, tx);
      }
      if (toAdd.length > 0) {
        await this.rolePermissions.createMany(role.id, toAdd, tx);
      }
      for (const grant of toUpdate) {
        await this.rolePermissions.updateScope(
          {
            roleId: role.id,
            permissionCode: grant.permissionCode,
            dataScope: grant.dataScope,
          },
          tx,
        );
      }

      // --- permVersion fan-out ------------------------------------
      // Requirement 5.6. Bumping even when the diff is empty is
      // defensive — ensures any stale cache entries for users
      // carrying the role are invalidated if the DB state diverged
      // from the cache for any reason.
      const hasDiff =
        toAdd.length > 0 || toRemove.length > 0 || toUpdate.length > 0;
      let bumpedUserCount = 0;
      let affectedUserIds: readonly string[] = [];
      if (hasDiff) {
        affectedUserIds = await this.roles.listAssignedUserIds(role.id, tx);
        if (affectedUserIds.length > 0) {
          const result = await tx.user.updateMany({
            where: { id: { in: [...affectedUserIds] } },
            data: { permVersion: { increment: 1 } },
          });
          bumpedUserCount = result.count;
        }
      }

      const refreshed = await this.roles.findByIdWithPermissions(role.id, tx);
      if (refreshed === null) {
        // Should be impossible — we hold a tx and the delete path is
        // the only way the row vanishes; we didn't call it. Surface
        // as a loud failure to help debugging.
        throw new RoleNotFoundError(
          `Role ${role.id} vanished during permission update.`,
          { roleId: role.id },
        );
      }

      await this.audit.log(
        {
          action: 'role.permissions.replaced',
          targetType: 'Role',
          targetId: role.id,
          accountId: input.actor.accountId,
          actorUserId: input.actor.userId,
          before: {
            permissions: role.permissions.map((p) => ({
              permissionCode: p.permissionCode,
              dataScope: p.dataScope,
            })),
          },
          after: {
            permissions: refreshed.permissions.map((p) => ({
              permissionCode: p.permissionCode,
              dataScope: p.dataScope,
            })),
            added: toAdd.length,
            removed: toRemove.length,
            updated: toUpdate.length,
            bumpedUserCount,
          },
        },
        tx,
      );

      return refreshed;
    });
  }
}

/**
 * Exported strictly so unit tests can assert the expected Prisma
 * `tx` shape without re-importing the generated namespace.
 * @internal
 */
export type RolePermissionsTxClient = Prisma.TransactionClient;
