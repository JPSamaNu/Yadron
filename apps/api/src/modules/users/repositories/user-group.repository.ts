/**
 * `UserGroupRepository` — CRUD surface over the `user_group` and
 * `user_group_member` tables (task 16.3).
 *
 * Design refs: §3.2 (Users module owns group lifecycle), §1.8
 * (repositories own queries; services own policy).
 *
 * Requirement refs:
 *   - 4.6 — groups are account-scoped; `(accountId, name)` is the
 *     uniqueness key enforced by the DB.
 *   - 5.9 — tenant-scoped reads compose through `TenantScope`;
 *     cross-tenant reads return no rows.
 *
 * Membership edits use composite-key semantics: `addMember` is an
 * idempotent `createMany({ skipDuplicates: true })`, `removeMember`
 * is a delete-by-composite-key that tolerates missing rows.
 */

import { Injectable } from '@nestjs/common';
import type {
  Prisma,
  UserGroup as PrismaUserGroup,
  UserGroupMember as PrismaUserGroupMember,
} from '@prisma/client';

import { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  TenantScope,
  type DataScopedPrincipal,
} from '../../permissions/repositories/tenant-scoped.repository';

import type {
  UserGroup,
  UserGroupMember,
  UserGroupWithMembers,
} from '../domain/user-types';

type TxClient = Pick<Prisma.TransactionClient, 'userGroup' | 'userGroupMember'>;

/** Prisma select projection matching {@link UserGroup}. */
const USER_GROUP_SELECT = {
  id: true,
  accountId: true,
  name: true,
  description: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.UserGroupSelect;

function toUserGroup(
  row: Pick<PrismaUserGroup, keyof typeof USER_GROUP_SELECT>,
): UserGroup {
  return {
    id: row.id,
    accountId: row.accountId,
    name: row.name,
    description: row.description,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toUserGroupMember(
  row: Pick<PrismaUserGroupMember, 'userGroupId' | 'userId' | 'assignedAt'>,
): UserGroupMember {
  return {
    userGroupId: row.userGroupId,
    userId: row.userId,
    assignedAt: row.assignedAt,
  };
}

@Injectable()
export class UserGroupRepository {
  private readonly tenantScope = new TenantScope();

  constructor(private readonly prisma: PrismaService) {}

  /**
   * List groups the caller is allowed to see. Applies the
   * principal's resolved `DataScope` — `OWN` / `ACCOUNT` both
   * collapse to a single `accountId` filter because groups always
   * belong to exactly one account; `SUBTREE` walks ltree; `GLOBAL`
   * returns every group.
   */
  async list(
    principal: DataScopedPrincipal,
  ): Promise<readonly UserGroup[]> {
    if (principal.dataScope === 'SUBTREE') {
      const subtreeAccounts = await this.prisma.$queryRaw<
        { id: string }[]
      >`
        SELECT "id" FROM "account"
        WHERE "path" <@ text2ltree(${principal.tenantRootId.replace(/-/g, '_')})
      `;
      const accountIds = subtreeAccounts.map((r) => r.id);
      if (accountIds.length === 0) return [];
      const rows = await this.prisma.userGroup.findMany({
        where: { accountId: { in: accountIds } },
        select: USER_GROUP_SELECT,
        orderBy: { name: 'asc' },
      });
      return rows.map(toUserGroup);
    }

    const fragment = this.tenantScope.buildWhereFragment(principal);
    const where: Prisma.UserGroupWhereInput = {};
    if (fragment.accountId !== undefined) {
      where.accountId = fragment.accountId;
    }
    const rows = await this.prisma.userGroup.findMany({
      where,
      select: USER_GROUP_SELECT,
      orderBy: { name: 'asc' },
    });
    return rows.map(toUserGroup);
  }

  /** Fetch a single group by id; tenant filtering is the caller's job. */
  async findById(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<UserGroup | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.userGroup.findUnique({
      where: { id },
      select: USER_GROUP_SELECT,
    });
    return row === null ? null : toUserGroup(row);
  }

  /**
   * Fetch a group by id along with its current members. Used by
   * the admin UI detail view so rendering the membership list
   * does not cost a second round-trip.
   */
  async findByIdWithMembers(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<UserGroupWithMembers | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.userGroup.findUnique({
      where: { id },
      select: {
        ...USER_GROUP_SELECT,
        members: {
          select: {
            userGroupId: true,
            userId: true,
            assignedAt: true,
          },
          orderBy: { assignedAt: 'asc' },
        },
      },
    });
    if (row === null) return null;
    return {
      ...toUserGroup(row),
      members: row.members.map(toUserGroupMember),
    };
  }

  /**
   * Look up a group by (accountId, name). Used by `create` /
   * `update` before the actual write so the conflict error
   * surfaces with a descriptive message rather than a raw Prisma
   * unique-constraint failure.
   */
  async findByAccountAndName(
    accountId: string,
    name: string,
    tx?: Prisma.TransactionClient,
  ): Promise<UserGroup | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.userGroup.findUnique({
      where: { accountId_name: { accountId, name } },
      select: USER_GROUP_SELECT,
    });
    return row === null ? null : toUserGroup(row);
  }

  async create(
    input: {
      accountId: string;
      name: string;
      description: string | null;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<UserGroup> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.userGroup.create({
      data: {
        accountId: input.accountId,
        name: input.name,
        description: input.description,
      },
      select: USER_GROUP_SELECT,
    });
    return toUserGroup(row);
  }

  async update(
    id: string,
    patch: { name?: string; description?: string | null },
    tx?: Prisma.TransactionClient,
  ): Promise<UserGroup> {
    const client = (tx ?? this.prisma) as TxClient;
    const data: Prisma.UserGroupUpdateInput = {};
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.description !== undefined) data.description = patch.description;
    const row = await client.userGroup.update({
      where: { id },
      data,
      select: USER_GROUP_SELECT,
    });
    return toUserGroup(row);
  }

  async delete(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = (tx ?? this.prisma) as TxClient;
    await client.userGroup.delete({ where: { id } });
  }

  /**
   * Idempotent membership insert. Skipping duplicates lets the
   * controller accept a repeat `add` request without surfacing a
   * PK-collision 500.
   */
  async addMember(
    input: { userGroupId: string; userId: string },
    tx?: Prisma.TransactionClient,
  ): Promise<UserGroupMember> {
    const client = (tx ?? this.prisma) as TxClient;
    const existing = await client.userGroupMember.findUnique({
      where: {
        userGroupId_userId: {
          userGroupId: input.userGroupId,
          userId: input.userId,
        },
      },
      select: {
        userGroupId: true,
        userId: true,
        assignedAt: true,
      },
    });
    if (existing !== null) return toUserGroupMember(existing);

    const row = await client.userGroupMember.create({
      data: {
        userGroupId: input.userGroupId,
        userId: input.userId,
      },
      select: {
        userGroupId: true,
        userId: true,
        assignedAt: true,
      },
    });
    return toUserGroupMember(row);
  }

  /**
   * Membership delete that tolerates missing rows. Remove is
   * idempotent: a repeat call with a user that was already removed
   * is a no-op.
   */
  async removeMember(
    input: { userGroupId: string; userId: string },
    tx?: Prisma.TransactionClient,
  ): Promise<boolean> {
    const client = (tx ?? this.prisma) as TxClient;
    const result = await client.userGroupMember.deleteMany({
      where: {
        userGroupId: input.userGroupId,
        userId: input.userId,
      },
    });
    return result.count > 0;
  }
}
