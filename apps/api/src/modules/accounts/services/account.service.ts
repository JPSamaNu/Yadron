/**
 * `AccountService` — orchestrator for hierarchy and per-account
 * settings (tasks 15.1, 15.2, 15.4, 15.6).
 *
 * Design refs:
 *   - §2.1 / §2.3 — ltree-backed hierarchy with denormalized
 *     `tenantRootId` and `depth`.
 *   - §3.2 — the module's public surface: `create`, `ancestorsOf`,
 *     `subtreeOf`, `moveSubtree`, `getSettings`, `updateSettings`.
 *   - §3.5 — every state change lands in the same `$transaction`
 *     as its audit log entry; outbox publication goes through
 *     `OutboxPublisher` on the same transaction.
 *
 * Requirement refs:
 *   - 2.1 — `path` + `parent_account_id` model.
 *   - 2.2 — non-root `path` is parent's `path` ⋅ child label.
 *   - 2.3 / 2.4 — unbounded depth at the data layer, soft warning
 *     at configured threshold.
 *   - 2.5 — subtree move rewrites every affected path.
 *   - 2.6 / 2.7 — cycles + cross-tenant moves rejected with typed
 *     error codes.
 *   - 2.8 / 2.9 — ancestor / subtree walks.
 *   - 2.10 — settings (sharing, modality, credit limit, currency,
 *     country, invoice frequency).
 *   - 2.11 — first label of `path` is the tenant root id segment.
 *
 * Every mutating method runs inside a `$transaction` so the audit
 * log row (and any future outbox event) is written atomically with
 * the domain change. Rollback on a downstream failure takes the
 * audit write with it — never a ghost entry.
 */

import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { OutboxPublisher } from '../../../outbox/outbox-publisher.service';
import { ltreeLabelForAccountId } from '../../permissions/repositories/tenant-scoped.repository';

import type {
  Account,
  AccountSettings,
  AccountSettingsPatch,
  BillingModality,
  CreateAccountOutput,
  InvoiceFrequency,
  MoveSubtreeOutput,
  TaxDataSharingPolicy,
} from '../domain/account-types';
import {
  HierarchyCrossTenantMoveForbiddenError,
  HierarchyCycleForbiddenError,
} from '../domain/errors';
import {
  AccountRepository,
  HIERARCHY_CYCLE_SENTINEL,
} from '../repositories/account.repository';

import { DepthWarningService } from './depth-warning.service';

/**
 * Public topic constants. Emitted onto the transactional outbox so
 * downstream modules (cache invalidation, reporting roll-ups) can
 * react without a direct import.
 *
 * Design §3.2 — `AccountCreatedEvent` / `AccountMovedEvent` are the
 * events the accounts module promises to publish.
 */
export const ACCOUNTS_TOPIC = {
  CREATED: 'account.created',
  MOVED: 'account.moved',
  SETTINGS_UPDATED: 'account.settings_updated',
} as const;

/**
 * Input for {@link AccountService.create}. When `parentAccountId`
 * is null the service creates a root account — its `tenantRootId`
 * equals its own id and its `path` is a single ltree label.
 */
export interface CreateAccountInput {
  readonly parentAccountId: string | null;
  readonly name: string;
  readonly countryCode: string;
  readonly defaultCurrencyCode: string;
  readonly taxDataSharingPolicy?: TaxDataSharingPolicy;
  readonly billingModality?: BillingModality;
  readonly creditLimit?: string | null;
  readonly invoiceFrequency?: InvoiceFrequency;
  /**
   * Actor that requested the creation — propagated to the audit
   * row. Optional because system callers (seed, background jobs)
   * have no actor context.
   */
  readonly actorUserId?: string;
}

/** Input for {@link AccountService.moveSubtree}. */
export interface MoveSubtreeInput {
  readonly sourceAccountId: string;
  readonly newParentAccountId: string;
  readonly actorUserId?: string;
}

@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly repo: AccountRepository,
    private readonly depthPolicy: DepthWarningService,
    private readonly audit: AuditLoggerService,
    private readonly outbox: OutboxPublisher,
  ) {}

  // ------------------------------------------------------------------
  // Task 15.1 — create
  // ------------------------------------------------------------------

  /**
   * Create a root or child account.
   *
   * For a root account, pass `parentAccountId: null`; the service
   * mints a new UUID, uses it as the tenant root id, and its ltree
   * label (dashes → underscores) is the single-segment `path`.
   *
   * For a child account, the service loads the parent, derives
   * `path` = `parent.path ⋅ child_label`, and inherits
   * `tenantRootId` from the parent.
   *
   * Soft-depth policy (requirement 2.4) runs AFTER the insert so
   * the warning payload carries the authoritative `depth` value
   * returned by the DB trigger.
   *
   * Audit + outbox writes live in the same transaction as the DB
   * row so a downstream failure rolls all three back together.
   */
  async create(input: CreateAccountInput): Promise<CreateAccountOutput> {
    const accountId = randomUUID();
    const childLabel = ltreeLabelForAccountId(accountId);

    return this.prisma.$transaction(async (tx) => {
      let parent: Account | null = null;
      let tenantRootId: string;
      let path: string;
      if (input.parentAccountId === null) {
        tenantRootId = accountId;
        path = childLabel;
      } else {
        parent = await this.repo.findByIdOrThrow(input.parentAccountId, tx);
        tenantRootId = parent.tenantRootId;
        path = `${parent.path}.${childLabel}`;
      }

      const account = await this.repo.insert(
        {
          id: accountId,
          path,
          parentAccountId: input.parentAccountId,
          tenantRootId,
          name: input.name,
          taxDataSharingPolicy: input.taxDataSharingPolicy ?? 'ISOLATE',
          billingModality: input.billingModality ?? 'PREPAID',
          creditLimit: input.creditLimit ?? null,
          defaultCurrencyCode: input.defaultCurrencyCode,
          countryCode: input.countryCode,
          invoiceFrequency: input.invoiceFrequency ?? 'OFF',
        },
        tx,
      );

      await this.audit.log(
        {
          action: 'account.create',
          targetType: 'Account',
          targetId: account.id,
          accountId: tenantRootId,
          after: {
            id: account.id,
            name: account.name,
            parentAccountId: account.parentAccountId,
            tenantRootId: account.tenantRootId,
            path: account.path,
            depth: account.depth,
            countryCode: account.countryCode,
            defaultCurrencyCode: account.defaultCurrencyCode,
          },
          ...(input.actorUserId !== undefined
            ? { actorUserId: input.actorUserId }
            : {}),
        },
        tx,
      );

      await this.outbox.insert(
        {
          topic: ACCOUNTS_TOPIC.CREATED,
          accountId: tenantRootId,
          payload: {
            accountId: account.id,
            parentAccountId: account.parentAccountId,
            tenantRootId: account.tenantRootId,
            path: account.path,
            depth: account.depth,
          },
        },
        tx,
      );

      const warning = this.depthPolicy.check(account.depth);
      return warning !== undefined ? { account, warning } : { account };
    });
  }

  // ------------------------------------------------------------------
  // Task 15.2 — ancestorsOf / subtreeOf
  // ------------------------------------------------------------------

  /**
   * Ancestors of `accountId` ordered self → root (requirement 2.8).
   * The repository returns root → self; we reverse before returning
   * to match the documented contract (and the rate resolver walk
   * order from design §3.3).
   */
  async ancestorsOf(accountId: string): Promise<Account[]> {
    const rootToSelf = await this.repo.ancestorsOf(accountId);
    return [...rootToSelf].reverse();
  }

  /**
   * Every descendant (inclusive of self) ordered shallowest →
   * deepest (requirement 2.9).
   */
  async subtreeOf(accountId: string): Promise<Account[]> {
    return this.repo.subtreeOf(accountId);
  }

  // ------------------------------------------------------------------
  // Task 15.4 — moveSubtree
  // ------------------------------------------------------------------

  /**
   * Move `sourceAccountId` (and every descendant) under
   * `newParentAccountId`. Single transaction; every path rewrite
   * happens atomically with the audit log entry (requirement 2.5).
   *
   * Validation order:
   *   1. Load both nodes — a missing node surfaces the repository's
   *      `not found` path, not a cycle/cross-tenant error.
   *   2. Reject cross-tenant moves with
   *      {@link HierarchyCrossTenantMoveForbiddenError}
   *      (requirement 2.7) — cheapest check and the most dangerous
   *      failure mode.
   *   3. Reject moves under a descendant with
   *      {@link HierarchyCycleForbiddenError} (requirement 2.6) —
   *      we check application-side, and the DB trigger is a
   *      defence-in-depth backstop.
   *   4. Rewrite paths.
   */
  async moveSubtree(input: MoveSubtreeInput): Promise<MoveSubtreeOutput> {
    return this.prisma.$transaction(async (tx) => {
      const source = await this.repo.findByIdOrThrow(
        input.sourceAccountId,
        tx,
      );
      const newParent = await this.repo.findByIdOrThrow(
        input.newParentAccountId,
        tx,
      );

      if (source.tenantRootId !== newParent.tenantRootId) {
        throw new HierarchyCrossTenantMoveForbiddenError(
          `Account ${source.id} cannot be moved to a parent in a different tenant.`,
          {
            sourceTenantRootId: source.tenantRootId,
            targetTenantRootId: newParent.tenantRootId,
          },
        );
      }

      // Cycle check: `newParent.path` must NOT be a descendant of
      // `source.path`. We compare the rendered ltree strings —
      // ltree "descendant-of" is prefix-of after splitting on `.`.
      if (this.isDescendantPath(newParent.path, source.path)) {
        throw new HierarchyCycleForbiddenError(
          `Account ${source.id} cannot be moved under its own descendant ${newParent.id}.`,
          {
            sourceId: source.id,
            newParentId: newParent.id,
          },
        );
      }

      const sourceLabel = ltreeLabelForAccountId(source.id);
      const newPath = `${newParent.path}.${sourceLabel}`;

      let affectedAccountIds: readonly string[];
      try {
        affectedAccountIds = await this.repo.rewriteSubtreePath(
          {
            movedAccountId: source.id,
            oldPath: source.path,
            newPath,
            newParentAccountId: newParent.id,
          },
          tx,
        );
      } catch (e) {
        // The DB cycle trigger raises a `P0001` with a
        // `HIERARCHY_CYCLE_FORBIDDEN` sentinel. Convert it into the
        // domain error even though the app-side check above should
        // have caught it — defence in depth.
        if (
          e instanceof Prisma.PrismaClientKnownRequestError ||
          (e instanceof Error && typeof e.message === 'string')
        ) {
          const message = (e as Error).message;
          if (message.includes(HIERARCHY_CYCLE_SENTINEL)) {
            throw new HierarchyCycleForbiddenError(
              `Account ${source.id} cannot be moved under its own descendant.`,
              { sourceId: source.id, newParentId: newParent.id },
              e,
            );
          }
        }
        throw e;
      }

      const moved = await this.repo.findByIdOrThrow(source.id, tx);

      await this.audit.log(
        {
          action: 'account.hierarchy.move',
          targetType: 'Account',
          targetId: source.id,
          accountId: source.tenantRootId,
          before: {
            parentAccountId: source.parentAccountId,
            path: source.path,
            depth: source.depth,
          },
          after: {
            parentAccountId: moved.parentAccountId,
            path: moved.path,
            depth: moved.depth,
            affectedAccountIds: affectedAccountIds.slice(),
          },
          ...(input.actorUserId !== undefined
            ? { actorUserId: input.actorUserId }
            : {}),
        },
        tx,
      );

      await this.outbox.insert(
        {
          topic: ACCOUNTS_TOPIC.MOVED,
          accountId: source.tenantRootId,
          payload: {
            accountId: source.id,
            oldParentAccountId: source.parentAccountId,
            newParentAccountId: moved.parentAccountId,
            oldPath: source.path,
            newPath: moved.path,
            affectedAccountIds: affectedAccountIds.slice(),
          },
        },
        tx,
      );

      return { account: moved, affectedAccountIds };
    });
  }

  // ------------------------------------------------------------------
  // Task 15.6 — per-account settings
  // ------------------------------------------------------------------

  /**
   * Return the account's current settings slice (requirement 2.10).
   */
  async getSettings(accountId: string): Promise<AccountSettings> {
    const row = await this.repo.findByIdOrThrow(accountId);
    return this.toSettings(row);
  }

  /**
   * Patch an account's settings. Only the fields the caller sent
   * are touched; `creditLimit: null` clears the column. Audit +
   * outbox emitted in the same transaction.
   */
  async updateSettings(
    accountId: string,
    patch: AccountSettingsPatch,
    actorUserId?: string,
  ): Promise<AccountSettings> {
    return this.prisma.$transaction(async (tx) => {
      const before = await this.repo.findByIdOrThrow(accountId, tx);
      const after = await this.repo.updateSettings(accountId, patch, tx);

      await this.audit.log(
        {
          action: 'account.settings.update',
          targetType: 'Account',
          targetId: accountId,
          accountId: after.tenantRootId,
          before: this.toSettings(before),
          after: this.toSettings(after),
          ...(actorUserId !== undefined ? { actorUserId } : {}),
        },
        tx,
      );

      await this.outbox.insert(
        {
          topic: ACCOUNTS_TOPIC.SETTINGS_UPDATED,
          accountId: after.tenantRootId,
          payload: {
            accountId: after.id,
            before: this.toSettings(before),
            after: this.toSettings(after),
          },
        },
        tx,
      );

      return this.toSettings(after);
    });
  }

  // ------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------

  /**
   * `candidate` is a descendant of (or equal to) `anchor` iff the
   * anchor's dot-separated labels are a prefix of candidate's.
   * Equality counts as a descendant for the cycle check — moving a
   * node under itself is the trivial cycle.
   */
  private isDescendantPath(candidate: string, anchor: string): boolean {
    if (candidate === anchor) return true;
    return candidate.startsWith(`${anchor}.`);
  }

  private toSettings(account: Account): AccountSettings {
    return {
      accountId: account.id,
      taxDataSharingPolicy: account.taxDataSharingPolicy,
      billingModality: account.billingModality,
      creditLimit: account.creditLimit,
      defaultCurrencyCode: account.defaultCurrencyCode,
      countryCode: account.countryCode,
      invoiceFrequency: account.invoiceFrequency,
    };
  }
}
