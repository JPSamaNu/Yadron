/**
 * Unit tests for {@link UserGroupService} (task 16.3).
 *
 * Requirement refs:
 *   - 4.6 — `(accountId, name)` uniqueness; cross-account members
 *     forbidden.
 *
 * Drives in-memory fakes for the group + user repositories so the
 * service's policy decisions (conflict detection, cross-account
 * rejection, audit fan-out) are observable without a live
 * Postgres.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuditLoggerService } from '../../../../audit/audit-logger.service';
import { FixedClock } from '../../../../core/clock/clock';
import type { PrismaService } from '../../../../infra/prisma/prisma.service';

import {
  UserCrossAccountForbiddenError,
  UserGroupNameConflictError,
  UserGroupNotFoundError,
  UserNotFoundError,
} from '../../domain/errors';
import type { UserGroup } from '../../domain/user-types';
import type { UserGroupRepository } from '../../repositories/user-group.repository';
import type { UsersModuleUserRepository } from '../../repositories/user.repository';
import { UserGroupService } from '../../services/user-group.service';

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

class FakeUserGroupRepo {
  readonly groups = new Map<string, UserGroup>();
  readonly members = new Set<string>();
  private nextId = 0;

  seed(group: UserGroup): void {
    this.groups.set(group.id, group);
  }

  async findById(id: string): Promise<UserGroup | null> {
    const row = this.groups.get(id);
    return row === undefined ? null : { ...row };
  }

  async findByIdWithMembers(id: string): Promise<unknown> {
    const row = this.groups.get(id);
    if (row === undefined) return null;
    const members = [...this.members]
      .filter((k) => k.startsWith(`${id}:`))
      .map((k) => ({
        userGroupId: id,
        userId: k.split(':')[1] as string,
        assignedAt: new Date('2026-05-13'),
      }));
    return { ...row, members };
  }

  async findByAccountAndName(
    accountId: string,
    name: string,
  ): Promise<UserGroup | null> {
    for (const g of this.groups.values()) {
      if (g.accountId === accountId && g.name === name) return { ...g };
    }
    return null;
  }

  async create(input: {
    accountId: string;
    name: string;
    description: string | null;
  }): Promise<UserGroup> {
    this.nextId += 1;
    const now = new Date('2026-05-13');
    const group: UserGroup = {
      id: `group-${this.nextId}`,
      accountId: input.accountId,
      name: input.name,
      description: input.description,
      createdAt: now,
      updatedAt: now,
    };
    this.groups.set(group.id, group);
    return { ...group };
  }

  async update(
    id: string,
    patch: { name?: string; description?: string | null },
  ): Promise<UserGroup> {
    const row = this.groups.get(id);
    if (row === undefined) throw new Error(`missing ${id}`);
    const updated: UserGroup = {
      ...row,
      name: patch.name ?? row.name,
      description:
        patch.description === undefined ? row.description : patch.description,
      updatedAt: new Date('2026-05-13T01:00:00Z'),
    };
    this.groups.set(id, updated);
    return { ...updated };
  }

  async delete(id: string): Promise<void> {
    this.groups.delete(id);
    for (const key of [...this.members]) {
      if (key.startsWith(`${id}:`)) this.members.delete(key);
    }
  }

  async addMember(input: {
    userGroupId: string;
    userId: string;
  }): Promise<{
    userGroupId: string;
    userId: string;
    assignedAt: Date;
  }> {
    this.members.add(`${input.userGroupId}:${input.userId}`);
    return {
      userGroupId: input.userGroupId,
      userId: input.userId,
      assignedAt: new Date('2026-05-13T02:00:00Z'),
    };
  }

  async removeMember(input: {
    userGroupId: string;
    userId: string;
  }): Promise<boolean> {
    const key = `${input.userGroupId}:${input.userId}`;
    if (!this.members.has(key)) return false;
    this.members.delete(key);
    return true;
  }
}

class FakeUsersRepo {
  readonly users = new Map<string, { id: string; accountId: string }>();

  seed(id: string, accountId: string): void {
    this.users.set(id, { id, accountId });
  }

  async findLifecycleById(id: string): Promise<
    | {
        id: string;
        accountId: string;
        tenantRootId: string;
        email: string;
        displayName: string;
        disabledAt: Date | null;
        permVersion: number;
      }
    | null
  > {
    const row = this.users.get(id);
    if (row === undefined) return null;
    return {
      id: row.id,
      accountId: row.accountId,
      tenantRootId: row.accountId,
      email: `u-${row.id}@example.mx`,
      displayName: 'U',
      disabledAt: null,
      permVersion: 1,
    };
  }
}

// ---------------------------------------------------------------------------
// Fixture
// ---------------------------------------------------------------------------

const ACCOUNT_A = '11111111-1111-1111-1111-111111111111';
const ACCOUNT_B = '22222222-2222-2222-2222-222222222222';
const ADMIN = '33333333-3333-3333-3333-333333333333';
const USER_A = '44444444-4444-4444-4444-444444444444';
const USER_B = '55555555-5555-5555-5555-555555555555';

interface Fixture {
  service: UserGroupService;
  groups: FakeUserGroupRepo;
  users: FakeUsersRepo;
  audit: { log: ReturnType<typeof vi.fn> };
}

function makeFixture(): Fixture {
  const groups = new FakeUserGroupRepo();
  const users = new FakeUsersRepo();
  users.seed(USER_A, ACCOUNT_A);
  users.seed(USER_B, ACCOUNT_B);

  const prisma = {
    $transaction: vi.fn(
      async (fn: (tx: unknown) => Promise<unknown>) => fn({} as unknown),
    ),
  } as unknown as PrismaService;

  const audit = { log: vi.fn().mockResolvedValue(undefined) };

  const service = new UserGroupService(
    prisma,
    groups as unknown as UserGroupRepository,
    users as unknown as UsersModuleUserRepository,
    audit as unknown as AuditLoggerService,
    new FixedClock('2026-05-13T12:00:00Z'),
  );

  return { service, groups, users, audit };
}

const ACTOR = {
  userId: ADMIN,
  accountId: ACCOUNT_A,
  tenantRootId: ACCOUNT_A,
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('UserGroupService.create', () => {
  it('creates a new group and writes an audit row', async () => {
    const fx = makeFixture();
    const group = await fx.service.create({
      actor: ACTOR,
      accountId: ACCOUNT_A,
      name: 'Operaciones',
      description: 'Equipo de ops',
    });
    expect(group.name).toBe('Operaciones');
    expect(group.accountId).toBe(ACCOUNT_A);
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as { action: string };
    expect(audited.action).toBe('user_group.created');
  });

  it('rejects duplicate (accountId, name) with USER_GROUP_NAME_CONFLICT', async () => {
    const fx = makeFixture();
    await fx.service.create({
      actor: ACTOR,
      accountId: ACCOUNT_A,
      name: 'Ops',
      description: null,
    });
    await expect(
      fx.service.create({
        actor: ACTOR,
        accountId: ACCOUNT_A,
        name: 'Ops',
        description: null,
      }),
    ).rejects.toBeInstanceOf(UserGroupNameConflictError);
  });

  it('allows the same name on a different account', async () => {
    const fx = makeFixture();
    await fx.service.create({
      actor: ACTOR,
      accountId: ACCOUNT_A,
      name: 'Ops',
      description: null,
    });
    const onB = await fx.service.create({
      actor: ACTOR,
      accountId: ACCOUNT_B,
      name: 'Ops',
      description: null,
    });
    expect(onB.accountId).toBe(ACCOUNT_B);
  });
});

describe('UserGroupService.update', () => {
  it('patches name + description and writes audit', async () => {
    const fx = makeFixture();
    const created = await fx.service.create({
      actor: ACTOR,
      accountId: ACCOUNT_A,
      name: 'Ops',
      description: null,
    });
    fx.audit.log.mockClear();

    const updated = await fx.service.update({
      actor: ACTOR,
      groupId: created.id,
      patch: { name: 'Operations', description: 'EN naming' },
    });

    expect(updated.name).toBe('Operations');
    expect(updated.description).toBe('EN naming');
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as { action: string };
    expect(audited.action).toBe('user_group.updated');
  });

  it('rejects renaming into an existing name', async () => {
    const fx = makeFixture();
    const a = await fx.service.create({
      actor: ACTOR,
      accountId: ACCOUNT_A,
      name: 'Ops',
      description: null,
    });
    await fx.service.create({
      actor: ACTOR,
      accountId: ACCOUNT_A,
      name: 'Ops-X',
      description: null,
    });

    await expect(
      fx.service.update({
        actor: ACTOR,
        groupId: a.id,
        patch: { name: 'Ops-X' },
      }),
    ).rejects.toBeInstanceOf(UserGroupNameConflictError);
  });

  it('rejects an unknown group id', async () => {
    const fx = makeFixture();
    await expect(
      fx.service.update({
        actor: ACTOR,
        groupId: 'missing',
        patch: { name: 'Foo' },
      }),
    ).rejects.toBeInstanceOf(UserGroupNotFoundError);
  });
});

describe('UserGroupService.addMember', () => {
  it('attaches a user in the same account and writes audit', async () => {
    const fx = makeFixture();
    const group = await fx.service.create({
      actor: ACTOR,
      accountId: ACCOUNT_A,
      name: 'Ops',
      description: null,
    });
    fx.audit.log.mockClear();

    const member = await fx.service.addMember({
      actor: ACTOR,
      groupId: group.id,
      userId: USER_A,
    });
    expect(member.userId).toBe(USER_A);
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as { action: string };
    expect(audited.action).toBe('user_group.member.added');
  });

  it('rejects attaching a user from a different account', async () => {
    const fx = makeFixture();
    const group = await fx.service.create({
      actor: ACTOR,
      accountId: ACCOUNT_A,
      name: 'Ops',
      description: null,
    });

    await expect(
      fx.service.addMember({
        actor: ACTOR,
        groupId: group.id,
        userId: USER_B,
      }),
    ).rejects.toBeInstanceOf(UserCrossAccountForbiddenError);
  });

  it('rejects when the user does not exist', async () => {
    const fx = makeFixture();
    const group = await fx.service.create({
      actor: ACTOR,
      accountId: ACCOUNT_A,
      name: 'Ops',
      description: null,
    });

    await expect(
      fx.service.addMember({
        actor: ACTOR,
        groupId: group.id,
        userId: '00000000-0000-0000-0000-000000000000',
      }),
    ).rejects.toBeInstanceOf(UserNotFoundError);
  });
});

describe('UserGroupService.removeMember', () => {
  it('detaches a member and is idempotent', async () => {
    const fx = makeFixture();
    const group = await fx.service.create({
      actor: ACTOR,
      accountId: ACCOUNT_A,
      name: 'Ops',
      description: null,
    });
    await fx.service.addMember({
      actor: ACTOR,
      groupId: group.id,
      userId: USER_A,
    });
    fx.audit.log.mockClear();

    const first = await fx.service.removeMember({
      actor: ACTOR,
      groupId: group.id,
      userId: USER_A,
    });
    expect(first.removed).toBe(true);
    expect(fx.audit.log).toHaveBeenCalledTimes(1);

    fx.audit.log.mockClear();
    const second = await fx.service.removeMember({
      actor: ACTOR,
      groupId: group.id,
      userId: USER_A,
    });
    expect(second.removed).toBe(false);
    expect(fx.audit.log).not.toHaveBeenCalled();
  });
});

describe('UserGroupService.delete', () => {
  it('removes the group and writes audit', async () => {
    const fx = makeFixture();
    const group = await fx.service.create({
      actor: ACTOR,
      accountId: ACCOUNT_A,
      name: 'Ops',
      description: null,
    });
    fx.audit.log.mockClear();

    await fx.service.delete({ actor: ACTOR, groupId: group.id });

    expect(await fx.groups.findById(group.id)).toBeNull();
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as { action: string };
    expect(audited.action).toBe('user_group.deleted');
  });

  it('rejects deleting an unknown group', async () => {
    const fx = makeFixture();
    await expect(
      fx.service.delete({ actor: ACTOR, groupId: 'missing' }),
    ).rejects.toBeInstanceOf(UserGroupNotFoundError);
  });
});
