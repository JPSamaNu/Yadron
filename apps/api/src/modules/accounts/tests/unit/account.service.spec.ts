/**
 * Unit tests for {@link AccountService} (tasks 15.1, 15.2, 15.4, 15.6).
 *
 * The service coordinates hierarchy writes + audit + outbox inside a
 * Prisma `$transaction`. We do NOT mock behaviour into passing; we
 * drive an in-memory {@link FakeAccountRepository} that mirrors the
 * ltree arithmetic the real repository performs so every service-
 * level invariant stays observable without a live Postgres:
 *
 *   - root-vs-child `path` + `tenantRootId` derivation (15.1).
 *   - `ancestorsOf` self → root ordering, `subtreeOf` inclusivity (15.2).
 *   - `moveSubtree` path rewrite, cycle detection, cross-tenant
 *     rejection, and the same-tx audit + outbox side effects (15.4).
 *   - `getSettings` / `updateSettings` round-trip with audit + outbox
 *     (15.6).
 *
 * The real repository's `path` arithmetic is ltree-based; the fake
 * repository treats `path` as a dotted label string (which is what
 * `ltree2text` returns anyway) so behaviour matches bit-for-bit for
 * the service's purposes.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuditLoggerService } from '../../../../audit/audit-logger.service';
import type { PrismaService } from '../../../../infra/prisma/prisma.service';
import type { OutboxPublisher } from '../../../../outbox/outbox-publisher.service';
import type {
  Account,
  AccountSettingsPatch,
} from '../../domain/account-types';
import {
  HierarchyCrossTenantMoveForbiddenError,
  HierarchyCycleForbiddenError,
} from '../../domain/errors';
import type {
  AccountRepository,
  InsertAccountInput,
} from '../../repositories/account.repository';
import { ACCOUNTS_TOPIC, AccountService } from '../../services/account.service';
import { DepthWarningService } from '../../services/depth-warning.service';

// ---------------------------------------------------------------------------
// In-memory stand-in for `AccountRepository`.
// ---------------------------------------------------------------------------

function labelFor(id: string): string {
  return id.replace(/-/g, '_');
}

class FakeAccountRepository {
  private rows = new Map<string, Account>();

  // mimic the public repo surface used by AccountService

  async insert(input: InsertAccountInput): Promise<Account> {
    if (this.rows.has(input.id)) {
      throw new Error(`duplicate account ${input.id}`);
    }
    const depth = input.path.split('.').length;
    const now = new Date('2026-01-01T00:00:00Z');
    const account: Account = {
      id: input.id,
      path: input.path,
      depth,
      parentAccountId: input.parentAccountId,
      tenantRootId: input.tenantRootId,
      name: input.name,
      taxDataSharingPolicy: input.taxDataSharingPolicy,
      billingModality: input.billingModality,
      creditLimit: input.creditLimit,
      defaultCurrencyCode: input.defaultCurrencyCode,
      countryCode: input.countryCode,
      invoiceFrequency: input.invoiceFrequency,
      disabledAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.rows.set(input.id, account);
    return account;
  }

  async findByIdOrThrow(id: string): Promise<Account> {
    const row = this.rows.get(id);
    if (row === undefined) throw new Error(`Account not found: ${id}`);
    return row;
  }

  /** Repository returns root → self; service reverses to self → root. */
  async ancestorsOf(id: string): Promise<Account[]> {
    const anchor = await this.findByIdOrThrow(id);
    const anchorLabels = anchor.path.split('.');
    const matches: Account[] = [];
    for (const row of this.rows.values()) {
      const labels = row.path.split('.');
      if (labels.length > anchorLabels.length) continue;
      const isPrefix = labels.every((lbl, i) => lbl === anchorLabels[i]);
      if (isPrefix) matches.push(row);
    }
    matches.sort((a, b) => a.depth - b.depth);
    return matches;
  }

  async subtreeOf(id: string): Promise<Account[]> {
    const anchor = await this.findByIdOrThrow(id);
    const matches: Account[] = [];
    for (const row of this.rows.values()) {
      if (row.path === anchor.path || row.path.startsWith(`${anchor.path}.`)) {
        matches.push(row);
      }
    }
    matches.sort((a, b) => a.depth - b.depth || a.id.localeCompare(b.id));
    return matches;
  }

  async rewriteSubtreePath(input: {
    movedAccountId: string;
    oldPath: string;
    newPath: string;
    newParentAccountId: string;
  }): Promise<readonly string[]> {
    const affected: Account[] = [];
    for (const row of this.rows.values()) {
      if (row.path === input.oldPath || row.path.startsWith(`${input.oldPath}.`)) {
        const suffix = row.path.slice(input.oldPath.length);
        const newPath = `${input.newPath}${suffix}`;
        const updated: Account = {
          ...row,
          path: newPath,
          depth: newPath.split('.').length,
          parentAccountId:
            row.id === input.movedAccountId
              ? input.newParentAccountId
              : row.parentAccountId,
          updatedAt: new Date(),
        };
        this.rows.set(row.id, updated);
        affected.push(updated);
      }
    }
    affected.sort((a, b) => a.depth - b.depth || a.id.localeCompare(b.id));
    return affected.map((a) => a.id);
  }

  async updateSettings(
    id: string,
    patch: AccountSettingsPatch,
  ): Promise<Account> {
    const row = await this.findByIdOrThrow(id);
    const next: Account = {
      ...row,
      taxDataSharingPolicy:
        patch.taxDataSharingPolicy ?? row.taxDataSharingPolicy,
      billingModality: patch.billingModality ?? row.billingModality,
      creditLimit:
        patch.creditLimit === undefined ? row.creditLimit : patch.creditLimit,
      defaultCurrencyCode:
        patch.defaultCurrencyCode ?? row.defaultCurrencyCode,
      countryCode: patch.countryCode ?? row.countryCode,
      invoiceFrequency: patch.invoiceFrequency ?? row.invoiceFrequency,
      updatedAt: new Date(),
    };
    this.rows.set(id, next);
    return next;
  }

  labelForId(id: string): string {
    return labelFor(id);
  }
}

// ---------------------------------------------------------------------------
// Fixture wiring
// ---------------------------------------------------------------------------

interface Fixture {
  service: AccountService;
  repo: FakeAccountRepository;
  audit: { log: ReturnType<typeof vi.fn> };
  outbox: { insert: ReturnType<typeof vi.fn> };
}

function makeFixture(depthLimit = 5): Fixture {
  const repo = new FakeAccountRepository();
  // PrismaService.$transaction just invokes the callback with a stub tx.
  const prisma = {
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({} as unknown),
    ),
  } as unknown as PrismaService;
  const audit = { log: vi.fn().mockResolvedValue(undefined) };
  const outbox = {
    insert: vi.fn().mockResolvedValue({
      id: 1n,
      topic: 'x',
      createdAt: new Date(),
    }),
  };
  const depth = new DepthWarningService(depthLimit);
  const service = new AccountService(
    prisma,
    repo as unknown as AccountRepository,
    depth,
    audit as unknown as AuditLoggerService,
    outbox as unknown as OutboxPublisher,
  );
  return { service, repo, audit, outbox };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('AccountService.create', () => {
  let fx: Fixture;
  beforeEach(() => {
    fx = makeFixture();
  });

  it('creates a root account whose path equals its own ltree label', async () => {
    const { account, warning } = await fx.service.create({
      parentAccountId: null,
      name: 'Tenant Root',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });

    expect(account.parentAccountId).toBeNull();
    expect(account.tenantRootId).toBe(account.id);
    expect(account.path).toBe(labelFor(account.id));
    expect(account.depth).toBe(1);
    expect(warning).toBeUndefined();
  });

  it('creates a child account under an existing parent', async () => {
    const { account: root } = await fx.service.create({
      parentAccountId: null,
      name: 'Root',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });
    const { account: child } = await fx.service.create({
      parentAccountId: root.id,
      name: 'Child',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });

    expect(child.parentAccountId).toBe(root.id);
    expect(child.tenantRootId).toBe(root.id);
    expect(child.path).toBe(`${root.path}.${labelFor(child.id)}`);
    expect(child.depth).toBe(2);
  });

  it('writes an audit entry and an outbox event for every create', async () => {
    await fx.service.create({
      parentAccountId: null,
      name: 'Root',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
      actorUserId: 'user-1',
    });

    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const auditCall = fx.audit.log.mock.calls[0]?.[0] as {
      action: string;
      actorUserId?: string;
    };
    expect(auditCall.action).toBe('account.create');
    expect(auditCall.actorUserId).toBe('user-1');

    expect(fx.outbox.insert).toHaveBeenCalledTimes(1);
    const outboxCall = fx.outbox.insert.mock.calls[0]?.[0] as {
      topic: string;
    };
    expect(outboxCall.topic).toBe(ACCOUNTS_TOPIC.CREATED);
  });

  it('attaches a soft-depth warning when the new account exceeds the limit', async () => {
    // limit = 2 → depth 3 triggers the warning
    fx = makeFixture(2);
    const { account: a } = await fx.service.create({
      parentAccountId: null,
      name: 'a',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });
    const { account: b } = await fx.service.create({
      parentAccountId: a.id,
      name: 'b',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });
    const { account: c, warning } = await fx.service.create({
      parentAccountId: b.id,
      name: 'c',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });

    expect(c.depth).toBe(3);
    expect(warning).toEqual({
      code: 'HIERARCHY_SOFT_DEPTH_WARNING',
      softLimit: 2,
      actualDepth: 3,
    });
  });
});

describe('AccountService.ancestorsOf / subtreeOf', () => {
  it('returns ancestors self → root', async () => {
    const fx = makeFixture();
    const { account: root } = await fx.service.create({
      parentAccountId: null,
      name: 'root',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });
    const { account: mid } = await fx.service.create({
      parentAccountId: root.id,
      name: 'mid',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });
    const { account: leaf } = await fx.service.create({
      parentAccountId: mid.id,
      name: 'leaf',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });

    const ancestors = await fx.service.ancestorsOf(leaf.id);
    expect(ancestors.map((a) => a.id)).toEqual([leaf.id, mid.id, root.id]);
  });

  it('returns a subtree inclusive of self, shallowest first', async () => {
    const fx = makeFixture();
    const { account: root } = await fx.service.create({
      parentAccountId: null,
      name: 'root',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });
    const { account: childA } = await fx.service.create({
      parentAccountId: root.id,
      name: 'a',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });
    const { account: childB } = await fx.service.create({
      parentAccountId: root.id,
      name: 'b',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });

    const subtree = await fx.service.subtreeOf(root.id);
    expect(subtree[0]?.id).toBe(root.id);
    expect(subtree.map((a) => a.id)).toContain(childA.id);
    expect(subtree.map((a) => a.id)).toContain(childB.id);
    expect(subtree).toHaveLength(3);
  });
});

describe('AccountService.moveSubtree', () => {
  it('rewrites the moved node and its descendants under the new parent', async () => {
    const fx = makeFixture();
    const { account: root } = await fx.service.create({
      parentAccountId: null,
      name: 'root',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });
    const { account: a } = await fx.service.create({
      parentAccountId: root.id,
      name: 'a',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });
    const { account: b } = await fx.service.create({
      parentAccountId: root.id,
      name: 'b',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });
    const { account: aChild } = await fx.service.create({
      parentAccountId: a.id,
      name: 'a-child',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });

    // Move `a` (with its child) under `b`.
    const { account: movedA, affectedAccountIds } = await fx.service.moveSubtree({
      sourceAccountId: a.id,
      newParentAccountId: b.id,
    });

    expect(movedA.parentAccountId).toBe(b.id);
    expect(movedA.path).toBe(`${b.path}.${labelFor(a.id)}`);
    expect(affectedAccountIds).toContain(a.id);
    expect(affectedAccountIds).toContain(aChild.id);

    const reparentedChild = await fx.service
      .ancestorsOf(aChild.id)
      .then((list) => list[0]);
    expect(reparentedChild?.path).toBe(`${movedA.path}.${labelFor(aChild.id)}`);
  });

  it('rejects moving a node under itself (cycle)', async () => {
    const fx = makeFixture();
    const { account: root } = await fx.service.create({
      parentAccountId: null,
      name: 'root',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });
    const { account: a } = await fx.service.create({
      parentAccountId: root.id,
      name: 'a',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });

    await expect(
      fx.service.moveSubtree({
        sourceAccountId: a.id,
        newParentAccountId: a.id,
      }),
    ).rejects.toBeInstanceOf(HierarchyCycleForbiddenError);
  });

  it('rejects moving a node under one of its own descendants', async () => {
    const fx = makeFixture();
    const { account: root } = await fx.service.create({
      parentAccountId: null,
      name: 'root',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });
    const { account: a } = await fx.service.create({
      parentAccountId: root.id,
      name: 'a',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });
    const { account: aChild } = await fx.service.create({
      parentAccountId: a.id,
      name: 'a-child',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });

    await expect(
      fx.service.moveSubtree({
        sourceAccountId: a.id,
        newParentAccountId: aChild.id,
      }),
    ).rejects.toBeInstanceOf(HierarchyCycleForbiddenError);
  });

  it('rejects moves across tenant roots', async () => {
    const fx = makeFixture();
    const { account: tenantA } = await fx.service.create({
      parentAccountId: null,
      name: 'A',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });
    const { account: tenantB } = await fx.service.create({
      parentAccountId: null,
      name: 'B',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });
    const { account: child } = await fx.service.create({
      parentAccountId: tenantA.id,
      name: 'child',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });

    await expect(
      fx.service.moveSubtree({
        sourceAccountId: child.id,
        newParentAccountId: tenantB.id,
      }),
    ).rejects.toBeInstanceOf(HierarchyCrossTenantMoveForbiddenError);
  });

  it('writes a single audit + outbox entry per successful move', async () => {
    const fx = makeFixture();
    const { account: root } = await fx.service.create({
      parentAccountId: null,
      name: 'root',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });
    const { account: a } = await fx.service.create({
      parentAccountId: root.id,
      name: 'a',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });
    const { account: b } = await fx.service.create({
      parentAccountId: root.id,
      name: 'b',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });

    fx.audit.log.mockClear();
    fx.outbox.insert.mockClear();

    await fx.service.moveSubtree({
      sourceAccountId: a.id,
      newParentAccountId: b.id,
    });

    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const action = (fx.audit.log.mock.calls[0]?.[0] as { action: string }).action;
    expect(action).toBe('account.hierarchy.move');

    expect(fx.outbox.insert).toHaveBeenCalledTimes(1);
    const topic = (fx.outbox.insert.mock.calls[0]?.[0] as { topic: string })
      .topic;
    expect(topic).toBe(ACCOUNTS_TOPIC.MOVED);
  });
});

describe('AccountService.updateSettings', () => {
  it('round-trips a settings patch and emits audit + outbox', async () => {
    const fx = makeFixture();
    const { account } = await fx.service.create({
      parentAccountId: null,
      name: 'root',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });

    fx.audit.log.mockClear();
    fx.outbox.insert.mockClear();

    const updated = await fx.service.updateSettings(
      account.id,
      { invoiceFrequency: 'MONTHLY', billingModality: 'CREDIT' },
      'user-1',
    );

    expect(updated.invoiceFrequency).toBe('MONTHLY');
    expect(updated.billingModality).toBe('CREDIT');

    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const auditArg = fx.audit.log.mock.calls[0]?.[0] as { actorUserId?: string };
    expect(auditArg.actorUserId).toBe('user-1');

    expect(fx.outbox.insert).toHaveBeenCalledTimes(1);
    const outboxArg = fx.outbox.insert.mock.calls[0]?.[0] as { topic: string };
    expect(outboxArg.topic).toBe(ACCOUNTS_TOPIC.SETTINGS_UPDATED);
  });

  it('getSettings returns the current settings slice', async () => {
    const fx = makeFixture();
    const { account } = await fx.service.create({
      parentAccountId: null,
      name: 'root',
      countryCode: 'MX',
      defaultCurrencyCode: 'MXN',
    });

    const settings = await fx.service.getSettings(account.id);
    expect(settings.accountId).toBe(account.id);
    expect(settings.countryCode).toBe('MX');
    expect(settings.defaultCurrencyCode).toBe('MXN');
  });
});
