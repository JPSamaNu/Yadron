/**
 * `RolePermissionRepository` — grants join surface between roles
 * and permissions (task 22.2).
 *
 * Design refs: §3.4 — the resolver unions every `RolePermission`
 * row across a user's assigned roles and picks the widest scope;
 * mutations are driven by the PUT /admin/roles/:id/permissions
 * endpoint.
 *
 * Requirement refs:
 *   - 5.6 — the service layer bumps `permVersion` for every user
 *     carrying the role in the same transaction as the
 *     add/remove. This repository owns only the SQL.
 *
 * The repository surfaces three primitives the service composes:
 *
 *   - `listForRole(roleId)` — current grants.
 *   - `createMany(roleId, grants)` — bulk insert; the service
 *     already computed the diff so `skipDuplicates` is overkill.
 *   - `deleteMany(roleId, codes)` — bulk delete by code set.
 */

import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { PrismaService } from '../../../infra/prisma/prisma.service';

import type { RolePermissionGrant } from '../domain/admin-types';
import type { DataScope, PermissionCode } from '../domain/permission-catalog';

type TxClient = Pick<Prisma.TransactionClient, 'rolePermission'>;

@Injectable()
export class RolePermissionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listForRole(
    roleId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<readonly RolePermissionGrant[]> {
    const client = (tx ?? this.prisma) as TxClient;
    const rows = await client.rolePermission.findMany({
      where: { roleId },
      select: { permissionCode: true, dataScope: true },
      orderBy: { permissionCode: 'asc' },
    });
    return rows.map((r) => ({
      permissionCode: r.permissionCode as PermissionCode,
      dataScope: (r.dataScope ?? null) as DataScope | null,
    }));
  }

  /**
   * Insert the listed grants. Duplicates (same role + permission
   * code) surface as a unique-violation 500 — callers that compute
   * the diff first never hit this path.
   */
  async createMany(
    roleId: string,
    grants: readonly RolePermissionGrant[],
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    if (grants.length === 0) return 0;
    const client = (tx ?? this.prisma) as TxClient;
    const result = await client.rolePermission.createMany({
      data: grants.map((g) => ({
        roleId,
        permissionCode: g.permissionCode,
        dataScope: g.dataScope,
      })),
    });
    return result.count;
  }

  /**
   * Update the `dataScope` on an existing grant. Used by the PUT
   * endpoint's "kept" branch when the caller changes the scope of
   * a permission that is already granted.
   */
  async updateScope(
    input: {
      roleId: string;
      permissionCode: PermissionCode;
      dataScope: DataScope | null;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = (tx ?? this.prisma) as TxClient;
    await client.rolePermission.update({
      where: {
        roleId_permissionCode: {
          roleId: input.roleId,
          permissionCode: input.permissionCode,
        },
      },
      data: { dataScope: input.dataScope },
    });
  }

  /** Remove the grants for the listed codes. No-op on an empty list. */
  async deleteMany(
    roleId: string,
    codes: readonly PermissionCode[],
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    if (codes.length === 0) return 0;
    const client = (tx ?? this.prisma) as TxClient;
    const result = await client.rolePermission.deleteMany({
      where: {
        roleId,
        permissionCode: { in: [...codes] },
      },
    });
    return result.count;
  }

  /** Drop every grant for `roleId`. Used when a role is deleted. */
  async deleteAllForRole(
    roleId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    const client = (tx ?? this.prisma) as TxClient;
    const result = await client.rolePermission.deleteMany({
      where: { roleId },
    });
    return result.count;
  }
}
