/**
 * `UserRoleRepository` — join surface between users and roles
 * (task 22.3).
 *
 * Design refs: §3.4 — role membership is the source of the
 * resolver's role-grant union; changes here bump `permVersion`
 * (driven by the service layer).
 *
 * Requirement refs:
 *   - 5.6 — the service layer bumps `User.permVersion` in the
 *     same transaction as the `UserRole` insert/delete so cached
 *     decisions invalidate on the next read.
 *   - 20.1 — admin UI grants + revokes roles by id.
 *
 * Membership is composite-keyed on `(userId, roleId)`. Both ops
 * are idempotent: `assign` creates once and then returns the
 * existing row; `revoke` tolerates a missing edge.
 */

import { Injectable } from '@nestjs/common';
import type { Prisma, UserRole as PrismaUserRole } from '@prisma/client';

import { PrismaService } from '../../../infra/prisma/prisma.service';

import type { UserRoleAssignment } from '../domain/admin-types';

type TxClient = Pick<Prisma.TransactionClient, 'userRole'>;

type PrismaUserRoleWithRole = PrismaUserRole & {
  role: { id: string; code: string; label: string };
};

function toAssignment(row: PrismaUserRoleWithRole): UserRoleAssignment {
  return {
    userId: row.userId,
    roleId: row.roleId,
    roleCode: row.role.code,
    roleLabel: row.role.label,
    assignedAt: row.assignedAt,
  };
}

@Injectable()
export class UserRoleRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** List roles currently assigned to `userId`, joined for display. */
  async listForUser(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<readonly UserRoleAssignment[]> {
    const client = (tx ?? this.prisma) as TxClient;
    const rows = await client.userRole.findMany({
      where: { userId },
      include: {
        role: { select: { id: true, code: true, label: true } },
      },
      orderBy: { assignedAt: 'asc' },
    });
    return (rows as readonly PrismaUserRoleWithRole[]).map(toAssignment);
  }

  /** Lookup a specific edge by composite key. */
  async findEdge(
    input: { userId: string; roleId: string },
    tx?: Prisma.TransactionClient,
  ): Promise<{ userId: string; roleId: string; assignedAt: Date } | null> {
    const client = (tx ?? this.prisma) as TxClient;
    return client.userRole.findUnique({
      where: {
        userId_roleId: { userId: input.userId, roleId: input.roleId },
      },
      select: { userId: true, roleId: true, assignedAt: true },
    });
  }

  /**
   * Idempotent grant. Returns the assignment row along with the
   * joined role so the controller can echo the denormalised view.
   */
  async assign(
    input: { userId: string; roleId: string },
    tx?: Prisma.TransactionClient,
  ): Promise<UserRoleAssignment> {
    const client = (tx ?? this.prisma) as TxClient;
    const existing = await client.userRole.findUnique({
      where: {
        userId_roleId: { userId: input.userId, roleId: input.roleId },
      },
      include: {
        role: { select: { id: true, code: true, label: true } },
      },
    });
    if (existing !== null) {
      return toAssignment(existing as unknown as PrismaUserRoleWithRole);
    }
    const row = await client.userRole.create({
      data: { userId: input.userId, roleId: input.roleId },
      include: {
        role: { select: { id: true, code: true, label: true } },
      },
    });
    return toAssignment(row as unknown as PrismaUserRoleWithRole);
  }

  /**
   * Idempotent revoke. Returns whether a row existed — callers
   * can skip the audit fan-out on a no-op.
   */
  async revoke(
    input: { userId: string; roleId: string },
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const client = (tx ?? this.prisma) as TxClient;
    const result = await client.userRole.deleteMany({
      where: { userId: input.userId, roleId: input.roleId },
    });
    return result.count > 0;
  }
}
