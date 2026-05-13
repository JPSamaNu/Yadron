/**
 * `UserGroupService` — account-scoped group CRUD (task 16.3).
 *
 * Design refs: §3.2 (Users module owns group lifecycle). Requirement
 * refs: 4.6 (`(accountId, name)` uniqueness; cross-account membership
 * is forbidden).
 *
 * Groups are the target of bulk permission grouping and rate-override
 * grouping (see rates tasks in P1.5). Keeping the CRUD here — rather
 * than under a bespoke module — matches the design's rule that
 * accounts own hierarchy but users own the mutable people-side of it.
 *
 * Responsibilities:
 *   - Create / update / delete groups with the uniqueness check
 *     surfaced as {@link UserGroupNameConflictError} (HTTP 409) rather
 *     than the bare Prisma `P2002` surface.
 *   - Add / remove members, enforcing that the user and the group
 *     live in the same account (requirement 4.6).
 *   - Every mutation writes an audit row in the same transaction as
 *     the domain write so a rollback leaves no ghost audit entry
 *     (consistent with the other Users module services).
 */

import { Inject, Injectable } from '@nestjs/common';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { Clock, CLOCK } from '../../../core/clock/clock';
import { PrismaService } from '../../../infra/prisma/prisma.service';

import type {
  UserGroup,
  UserGroupMember,
  UserGroupWithMembers,
} from '../domain/user-types';
import {
  UserCrossAccountForbiddenError,
  UserGroupNameConflictError,
  UserGroupNotFoundError,
  UserNotFoundError,
} from '../domain/errors';
import { UsersModuleUserRepository } from '../repositories/user.repository';
import { UserGroupRepository } from '../repositories/user-group.repository';

/**
 * Caller context. Mirrors the shape the invitation + lifecycle
 * services accept so controllers construct one object once per
 * request.
 */
export interface UserGroupActor {
  readonly userId: string;
  readonly accountId: string;
  readonly tenantRootId: string;
}

@Injectable()
export class UserGroupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly groups: UserGroupRepository,
    private readonly users: UsersModuleUserRepository,
    private readonly audit: AuditLoggerService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * Create a new group. Rejects with `USER_GROUP_NAME_CONFLICT`
   * (HTTP 409) when `(accountId, name)` is already taken.
   */
  async create(input: {
    actor: UserGroupActor;
    accountId: string;
    name: string;
    description: string | null;
  }): Promise<UserGroup> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await this.groups.findByAccountAndName(
        input.accountId,
        input.name,
        tx,
      );
      if (existing !== null) {
        throw new UserGroupNameConflictError(
          `A group named "${input.name}" already exists on this account.`,
          { accountId: input.accountId, name: input.name },
        );
      }

      const group = await this.groups.create(
        {
          accountId: input.accountId,
          name: input.name,
          description: input.description,
        },
        tx,
      );

      await this.audit.log(
        {
          action: 'user_group.created',
          targetType: 'UserGroup',
          targetId: group.id,
          accountId: group.accountId,
          actorUserId: input.actor.userId,
          after: {
            id: group.id,
            name: group.name,
            description: group.description,
          },
        },
        tx,
      );

      return group;
    });
  }

  /**
   * Patch a group. Touches only the fields the caller supplied so
   * `{ description: null }` clears the description and
   * `{ name: 'X' }` leaves description unchanged.
   *
   * Name collisions surface as `USER_GROUP_NAME_CONFLICT` — we check
   * before the write so the error carries the meaningful
   * `(accountId, name)` detail rather than a raw Prisma `P2002`.
   */
  async update(input: {
    actor: UserGroupActor;
    groupId: string;
    patch: { name?: string; description?: string | null };
  }): Promise<UserGroup> {
    return this.prisma.$transaction(async (tx) => {
      const group = await this.groups.findById(input.groupId, tx);
      if (group === null) {
        throw new UserGroupNotFoundError(
          `Group ${input.groupId} not found.`,
          { groupId: input.groupId },
        );
      }

      if (
        input.patch.name !== undefined &&
        input.patch.name !== group.name
      ) {
        const conflict = await this.groups.findByAccountAndName(
          group.accountId,
          input.patch.name,
          tx,
        );
        if (conflict !== null && conflict.id !== group.id) {
          throw new UserGroupNameConflictError(
            `A group named "${input.patch.name}" already exists on this account.`,
            { accountId: group.accountId, name: input.patch.name },
          );
        }
      }

      const patch: { name?: string; description?: string | null } = {};
      if (input.patch.name !== undefined) patch.name = input.patch.name;
      if (input.patch.description !== undefined) {
        patch.description = input.patch.description;
      }

      const updated = await this.groups.update(group.id, patch, tx);

      await this.audit.log(
        {
          action: 'user_group.updated',
          targetType: 'UserGroup',
          targetId: updated.id,
          accountId: updated.accountId,
          actorUserId: input.actor.userId,
          before: { name: group.name, description: group.description },
          after: { name: updated.name, description: updated.description },
        },
        tx,
      );

      return updated;
    });
  }

  /**
   * Delete a group. Members are cascade-removed by the DB FK; the
   * service does not need to delete them explicitly. Audit row
   * records the pre-delete snapshot for the audit viewer.
   */
  async delete(input: {
    actor: UserGroupActor;
    groupId: string;
  }): Promise<{ groupId: string }> {
    return this.prisma.$transaction(async (tx) => {
      const group = await this.groups.findById(input.groupId, tx);
      if (group === null) {
        throw new UserGroupNotFoundError(
          `Group ${input.groupId} not found.`,
          { groupId: input.groupId },
        );
      }

      await this.groups.delete(group.id, tx);

      await this.audit.log(
        {
          action: 'user_group.deleted',
          targetType: 'UserGroup',
          targetId: group.id,
          accountId: group.accountId,
          actorUserId: input.actor.userId,
          before: {
            id: group.id,
            name: group.name,
            description: group.description,
          },
        },
        tx,
      );

      return { groupId: group.id };
    });
  }

  /**
   * Idempotent group-membership attach. Re-adding a user that is
   * already a member is a no-op at the repository level; the audit
   * row still records the call so operators can see repeat
   * intentions (handy for ops troubleshooting).
   */
  async addMember(input: {
    actor: UserGroupActor;
    groupId: string;
    userId: string;
  }): Promise<UserGroupMember> {
    return this.prisma.$transaction(async (tx) => {
      const group = await this.groups.findById(input.groupId, tx);
      if (group === null) {
        throw new UserGroupNotFoundError(
          `Group ${input.groupId} not found.`,
          { groupId: input.groupId },
        );
      }

      const user = await this.users.findLifecycleById(input.userId, tx);
      if (user === null) {
        throw new UserNotFoundError(
          `User ${input.userId} not found.`,
          { userId: input.userId },
        );
      }

      // Requirement 4.6 — groups are account-scoped. Attaching a
      // user whose account differs from the group's account would
      // break the "bulk grant within one account" semantics, so we
      // reject with `USER_CROSS_ACCOUNT_FORBIDDEN` (HTTP 403).
      if (user.accountId !== group.accountId) {
        throw new UserCrossAccountForbiddenError(
          `User ${user.id} does not belong to group ${group.id}'s account.`,
          {
            userId: user.id,
            groupAccountId: group.accountId,
            userAccountId: user.accountId,
          },
        );
      }

      const member = await this.groups.addMember(
        { userGroupId: group.id, userId: user.id },
        tx,
      );

      await this.audit.log(
        {
          action: 'user_group.member.added',
          targetType: 'UserGroup',
          targetId: group.id,
          accountId: group.accountId,
          actorUserId: input.actor.userId,
          after: { userGroupId: group.id, userId: user.id },
        },
        tx,
      );

      return member;
    });
  }

  /**
   * Idempotent group-membership detach. Returns whether the row
   * existed so the controller can surface 200 vs 204 if desired;
   * the HTTP layer currently treats both as 204.
   */
  async removeMember(input: {
    actor: UserGroupActor;
    groupId: string;
    userId: string;
  }): Promise<{ removed: boolean }> {
    return this.prisma.$transaction(async (tx) => {
      const group = await this.groups.findById(input.groupId, tx);
      if (group === null) {
        throw new UserGroupNotFoundError(
          `Group ${input.groupId} not found.`,
          { groupId: input.groupId },
        );
      }

      const removed = await this.groups.removeMember(
        { userGroupId: group.id, userId: input.userId },
        tx,
      );

      if (removed) {
        await this.audit.log(
          {
            action: 'user_group.member.removed',
            targetType: 'UserGroup',
            targetId: group.id,
            accountId: group.accountId,
            actorUserId: input.actor.userId,
            before: { userGroupId: group.id, userId: input.userId },
          },
          tx,
        );
      }

      return { removed };
    });
  }

  /**
   * Fetch one group with its current members. Used by the admin UI
   * detail view; read-only so no audit row.
   */
  async findById(input: {
    groupId: string;
  }): Promise<UserGroupWithMembers> {
    const group = await this.groups.findByIdWithMembers(input.groupId);
    if (group === null) {
      throw new UserGroupNotFoundError(
        `Group ${input.groupId} not found.`,
        { groupId: input.groupId },
      );
    }
    return group;
  }
}
