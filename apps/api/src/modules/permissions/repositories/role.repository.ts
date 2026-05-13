/**
 * `RoleRepository` — CRUD over the `role` table (task 22.1).
 *
 * Design refs:
 *   - §3.4 — roles are the tenant-visible preset; the resolver
 *     never branches on role identity, only on the union of
 *     grants via `RolePermission`.
 *   - §2.4 — system roles live with `accountId = NULL` + `isSystem = true`;
 *     tenant roles are scoped to a concrete account. Uniqueness is
 *     enforced by two partial indexes on the DB side.
 *
 * Requirement refs:
 *   - 5.1 / 5.2 — roles + permissions are separable resources; the
 *     service layer enforces the rule that system roles are
 *     read-only over HTTP.
 *   - 5.6 — every write that touches a role bumps `permVersion` for
 *     every affected user. That bump is driven by the service layer
 *     (so the audit row + the bump live in the same transaction) —
 *     this repository owns only the SQL.
 */

import { Injectable } from '@nestjs/common';
import type { Prisma, Role as PrismaRole } from '@prisma/client';

import { PrismaService } from '../../../infra/prisma/prisma.service';

import type {
  RolePermissionGrant,
  RoleSummary,
  RoleWithPermissions,
} from '../domain/admin-types';
import type { DataScope, PermissionCode } from '../domain/permission-catalog';

type TxClient = Pick<
  Prisma.TransactionClient,
  'role' | 'rolePermission' | 'userRole'
>;

/** Prisma select projection matching {@link RoleSummary}. */
const ROLE_SUMMARY_SELECT = {
  id: true,
  accountId: true,
  code: true,
  label: true,
  isSystem: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.RoleSelect;

function toRoleSummary(
  row: Pick<PrismaRole, keyof typeof ROLE_SUMMARY_SELECT>,
): RoleSummary {
  return {
    id: row.id,
    accountId: row.accountId,
    code: row.code,
    label: row.label,
    isSystem: row.isSystem,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class RoleRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * List roles visible to the caller.
   *
   * When `accountId` is supplied, returns that account's tenant
   * roles plus every system role (`accountId IS NULL`). When
   * omitted, returns every role (admin / platform-operator view).
   * Ordered by `code` so the admin UI renders a stable list.
   */
  async list(
    input: { accountId?: string | null } = {},
    tx?: Prisma.TransactionClient,
  ): Promise<readonly RoleSummary[]> {
    const client = (tx ?? this.prisma) as TxClient;
    const where: Prisma.RoleWhereInput =
      input.accountId === undefined
        ? {}
        : {
            OR: [{ accountId: null }, { accountId: input.accountId }],
          };
    const rows = await client.role.findMany({
      where,
      select: ROLE_SUMMARY_SELECT,
      orderBy: [{ isSystem: 'desc' }, { code: 'asc' }],
    });
    return rows.map(toRoleSummary);
  }

  /** Fetch a role by id. Tenant filtering is the caller's job. */
  async findById(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<RoleSummary | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.role.findUnique({
      where: { id },
      select: ROLE_SUMMARY_SELECT,
    });
    return row === null ? null : toRoleSummary(row);
  }

  /**
   * Fetch a role by id, including its `RolePermission` rows.
   *
   * Used by the admin detail view and by the role-permissions
   * PUT endpoint to snapshot the "before" state for the audit
   * log.
   */
  async findByIdWithPermissions(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<RoleWithPermissions | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.role.findUnique({
      where: { id },
      select: {
        ...ROLE_SUMMARY_SELECT,
        rolePermissions: {
          select: {
            permissionCode: true,
            dataScope: true,
          },
          orderBy: { permissionCode: 'asc' },
        },
      },
    });
    if (row === null) return null;
    const permissions: RolePermissionGrant[] = row.rolePermissions.map((rp) => ({
      permissionCode: rp.permissionCode as PermissionCode,
      dataScope: (rp.dataScope ?? null) as DataScope | null,
    }));
    return {
      ...toRoleSummary(row),
      permissions,
    };
  }

  /**
   * Look up a role by `(accountId | null, code)`. Used by create +
   * update before the actual write so the conflict error surfaces
   * with a descriptive message.
   */
  async findByCode(
    input: { accountId: string | null; code: string },
    tx?: Prisma.TransactionClient,
  ): Promise<RoleSummary | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.role.findFirst({
      where: { accountId: input.accountId, code: input.code },
      select: ROLE_SUMMARY_SELECT,
    });
    return row === null ? null : toRoleSummary(row);
  }

  async create(
    input: {
      accountId: string | null;
      code: string;
      label: string;
      isSystem: boolean;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<RoleSummary> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.role.create({
      data: {
        accountId: input.accountId,
        code: input.code,
        label: input.label,
        isSystem: input.isSystem,
      },
      select: ROLE_SUMMARY_SELECT,
    });
    return toRoleSummary(row);
  }

  async update(
    id: string,
    patch: { code?: string; label?: string },
    tx?: Prisma.TransactionClient,
  ): Promise<RoleSummary> {
    const client = (tx ?? this.prisma) as TxClient;
    const data: Prisma.RoleUpdateInput = {};
    if (patch.code !== undefined) data.code = patch.code;
    if (patch.label !== undefined) data.label = patch.label;
    const row = await client.role.update({
      where: { id },
      data,
      select: ROLE_SUMMARY_SELECT,
    });
    return toRoleSummary(row);
  }

  async delete(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = (tx ?? this.prisma) as TxClient;
    await client.role.delete({ where: { id } });
  }

  /**
   * Count the `UserRole` rows referencing a role id.
   *
   * Requirement 5.6 — a role delete is blocked while any user is
   * still assigned to it; the controller surfaces the count via
   * `ROLE_IN_USE` (HTTP 409) so the operator can decide whether to
   * bulk-revoke or keep the role alive.
   */
  async countAssignments(
    roleId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    const client = (tx ?? this.prisma) as TxClient;
    return client.userRole.count({ where: { roleId } });
  }

  /**
   * Return every user id currently assigned to the role. Used by
   * the role-permissions PUT endpoint to bump every affected user's
   * `permVersion` in the same transaction.
   */
  async listAssignedUserIds(
    roleId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<readonly string[]> {
    const client = (tx ?? this.prisma) as TxClient;
    const rows = await client.userRole.findMany({
      where: { roleId },
      select: { userId: true },
    });
    return rows.map((r) => r.userId);
  }
}
