/**
 * `UserPermissionRepository` — CRUD over the `user_permission`
 * table (task 22.4).
 *
 * Design refs: §3.4 — per-user overrides are the escape hatch on
 * top of the role grants; DENY overrides always win, ALLOW
 * overrides trump role grants. The resolver consumes every row
 * here verbatim.
 *
 * Requirement refs:
 *   - 5.3.2 / 5.3.3 — per-user overrides carry effect + optional
 *     scope + optional expiry.
 *   - 20.2 — admin UI CRUDs overrides by `(userId, permissionCode)`.
 *   - 5.6 — every mutation bumps `User.permVersion` in the same
 *     transaction (driven by the service layer).
 */

import { Injectable } from '@nestjs/common';
import type {
  Prisma,
  UserPermission as PrismaUserPermission,
} from '@prisma/client';

import { PrismaService } from '../../../infra/prisma/prisma.service';

import type { UserPermissionOverride } from '../domain/admin-types';
import type {
  DataScope,
  PermissionCode,
} from '../domain/permission-catalog';
import type { PermissionEffect } from '../domain/permission-resolver';

type TxClient = Pick<Prisma.TransactionClient, 'userPermission'>;

const USER_PERMISSION_SELECT = {
  userId: true,
  permissionCode: true,
  effect: true,
  dataScope: true,
  expiresAt: true,
  grantedByUserId: true,
  createdAt: true,
} as const satisfies Prisma.UserPermissionSelect;

function toOverride(
  row: Pick<PrismaUserPermission, keyof typeof USER_PERMISSION_SELECT>,
): UserPermissionOverride {
  return {
    userId: row.userId,
    permissionCode: row.permissionCode as PermissionCode,
    effect: row.effect as PermissionEffect,
    dataScope: (row.dataScope ?? null) as DataScope | null,
    expiresAt: row.expiresAt,
    grantedByUserId: row.grantedByUserId,
    createdAt: row.createdAt,
  };
}

@Injectable()
export class UserPermissionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listForUser(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<readonly UserPermissionOverride[]> {
    const client = (tx ?? this.prisma) as TxClient;
    const rows = await client.userPermission.findMany({
      where: { userId },
      select: USER_PERMISSION_SELECT,
      orderBy: { permissionCode: 'asc' },
    });
    return rows.map(toOverride);
  }

  async findOne(
    input: { userId: string; permissionCode: PermissionCode },
    tx?: Prisma.TransactionClient,
  ): Promise<UserPermissionOverride | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.userPermission.findUnique({
      where: {
        userId_permissionCode: {
          userId: input.userId,
          permissionCode: input.permissionCode,
        },
      },
      select: USER_PERMISSION_SELECT,
    });
    return row === null ? null : toOverride(row);
  }

  /**
   * Upsert an override. The composite key `(userId, permissionCode)`
   * keeps the override surface at most one row per user per code —
   * a new write replaces the previous effect / scope / expiry.
   */
  async upsert(
    input: {
      userId: string;
      permissionCode: PermissionCode;
      effect: PermissionEffect;
      dataScope: DataScope | null;
      expiresAt: Date | null;
      grantedByUserId: string | null;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<UserPermissionOverride> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.userPermission.upsert({
      where: {
        userId_permissionCode: {
          userId: input.userId,
          permissionCode: input.permissionCode,
        },
      },
      create: {
        userId: input.userId,
        permissionCode: input.permissionCode,
        effect: input.effect,
        dataScope: input.dataScope,
        expiresAt: input.expiresAt,
        grantedByUserId: input.grantedByUserId,
      },
      update: {
        effect: input.effect,
        dataScope: input.dataScope,
        expiresAt: input.expiresAt,
        grantedByUserId: input.grantedByUserId,
      },
      select: USER_PERMISSION_SELECT,
    });
    return toOverride(row);
  }

  /**
   * Delete an override. Returns whether a row existed so the
   * service layer can skip the audit fan-out on a no-op.
   */
  async delete(
    input: { userId: string; permissionCode: PermissionCode },
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const client = (tx ?? this.prisma) as TxClient;
    const result = await client.userPermission.deleteMany({
      where: {
        userId: input.userId,
        permissionCode: input.permissionCode,
      },
    });
    return result.count > 0;
  }
}
