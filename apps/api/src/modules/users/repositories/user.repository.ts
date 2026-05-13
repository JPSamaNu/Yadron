/**
 * `UsersModuleUserRepository` — tenant-scoped read/write surface over
 * the `user` table for the Users module (task 16.1 / 16.2).
 *
 * Design refs:
 *   - §3.2 — user lifecycle (invite, disable, re-enable) is owned by
 *     the Users module; the auth module's `UserRepository` only
 *     covers the login path.
 *   - §1.8 — tenant-scoped tables are accessed through a helper
 *     that applies the resolved `DataScope` on every read.
 *
 * Requirement refs:
 *   - 4.3 / 4.4 — `disable` / `enable` methods mutate `disabledAt`
 *     and `permVersion` atomically inside the caller's Prisma tx.
 *   - 4.5 — email uniqueness is enforced by the DB via the composite
 *     `(tenantRootId, email)` unique index; the helpers here do not
 *     duplicate that check, only surface row-absence cleanly.
 *   - 5.8 / 5.9 — list reads compose `TenantScope.buildWhereFragment`
 *     into the query so cross-tenant reads return no rows.
 *
 * This repository deliberately does NOT reuse the auth module's
 * `UserRepository` class: auth owns the login-path reads (including
 * `passwordHash` + `mfaSecret`), while the Users module owns the
 * management surface (list, get, disable, enable, accept-invitation
 * creation). Splitting the reads keeps each caller from seeing
 * columns it has no business with.
 */

import { Injectable } from '@nestjs/common';
import type { Prisma, User as PrismaUser } from '@prisma/client';

import { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  TenantScope,
  type DataScopedPrincipal,
} from '../../permissions/repositories/tenant-scoped.repository';

import type { UserSummary } from '../domain/user-types';

/**
 * Client surface we accept — either the ambient `PrismaService` or a
 * caller-provided `Prisma.TransactionClient`. Typed as a structural
 * subset so repository callers can pass either without importing
 * Prisma's broader model surface.
 */
type TxClient = Pick<Prisma.TransactionClient, 'user'>;

/** Prisma select projection matching {@link UserSummary}. */
const USER_SUMMARY_SELECT = {
  id: true,
  accountId: true,
  tenantRootId: true,
  email: true,
  displayName: true,
  locale: true,
  verifiedAt: true,
  disabledAt: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.UserSelect;

function toUserSummary(
  row: Pick<PrismaUser, keyof typeof USER_SUMMARY_SELECT>,
): UserSummary {
  return {
    id: row.id,
    accountId: row.accountId,
    tenantRootId: row.tenantRootId,
    email: row.email,
    displayName: row.displayName,
    locale: row.locale,
    verifiedAt: row.verifiedAt,
    disabledAt: row.disabledAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class UsersModuleUserRepository {
  private readonly tenantScope = new TenantScope();

  constructor(private readonly prisma: PrismaService) {}

  /**
   * List users within the caller's resolved {@link DataScope}.
   * Applies the `TenantScope` fragment so OWN/ACCOUNT/SUBTREE/GLOBAL
   * all collapse into a single `where` clause.
   *
   * Subtree reads walk `account.path` via raw SQL (ltree is
   * `Unsupported` in the Prisma schema). Keeping the ltree path
   * behind a dedicated branch means the hot OWN/ACCOUNT path stays
   * on the typed Prisma client.
   */
  async list(
    principal: DataScopedPrincipal,
  ): Promise<readonly UserSummary[]> {
    const fragment = this.tenantScope.buildWhereFragment(principal);

    if (principal.dataScope === 'SUBTREE') {
      // Subtree = every account whose path is `@> principal`. We
      // enumerate those accounts first, then fetch users by
      // `accountId IN (...)`. The anchor label comes from the
      // principal's tenant root so every descendant is covered.
      const subtreeAccounts = await this.prisma.$queryRaw<
        { id: string }[]
      >`
        SELECT "id" FROM "account"
        WHERE "path" <@ text2ltree(${principal.tenantRootId.replace(/-/g, '_')})
      `;
      const accountIds = subtreeAccounts.map((r) => r.id);
      if (accountIds.length === 0) return [];
      const rows = await this.prisma.user.findMany({
        where: { accountId: { in: accountIds } },
        select: USER_SUMMARY_SELECT,
        orderBy: { createdAt: 'desc' },
      });
      return rows.map(toUserSummary);
    }

    const where: Prisma.UserWhereInput = {};
    if (fragment.accountId !== undefined) {
      where.accountId = fragment.accountId;
    }

    const rows = await this.prisma.user.findMany({
      where,
      select: USER_SUMMARY_SELECT,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toUserSummary);
  }

  /**
   * Fetch a single user by id, returning `null` when the user does
   * not exist OR lives outside the caller's tenant. Cross-tenant
   * reads never leak the existence of the row.
   */
  async findById(
    id: string,
    principal: DataScopedPrincipal,
  ): Promise<UserSummary | null> {
    const row = await this.prisma.user.findUnique({
      where: { id },
      select: USER_SUMMARY_SELECT,
    });
    if (row === null) return null;

    switch (principal.dataScope) {
      case 'OWN':
        if (row.accountId !== principal.accountId) return null;
        break;
      case 'ACCOUNT':
        if (row.accountId !== principal.accountId) return null;
        break;
      case 'SUBTREE':
        if (row.tenantRootId !== principal.tenantRootId) return null;
        break;
      case 'GLOBAL':
        // no restriction
        break;
    }
    return toUserSummary(row);
  }

  /**
   * Look up a user by lower-cased email within a tenant root. Used
   * by `InvitationService.invite` to reject invitations that target
   * an already-verified email (requirement 4.5). Returns `null` when
   * no such user exists.
   */
  async findByTenantEmail(
    tenantRootId: string,
    email: string,
    tx?: Prisma.TransactionClient,
  ): Promise<UserSummary | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.user.findFirst({
      where: { tenantRootId, email: email.trim().toLowerCase() },
      select: USER_SUMMARY_SELECT,
    });
    return row === null ? null : toUserSummary(row);
  }

  /**
   * Create a new user row (used by `InvitationService.accept`). The
   * caller supplies the already-hashed password + target account
   * context; this repository is only responsible for the INSERT.
   *
   * `permVersion` starts at 1 so an access JWT signed immediately
   * after creation compares cleanly against the DB value — the
   * permission guard's freshness check compares `permVersion`
   * equality (not `<=`) so matching the starting value matters.
   */
  async create(
    input: {
      accountId: string;
      tenantRootId: string;
      email: string;
      passwordHash: string;
      displayName: string;
      verifiedAt: Date;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<UserSummary> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.user.create({
      data: {
        accountId: input.accountId,
        tenantRootId: input.tenantRootId,
        email: input.email.trim().toLowerCase(),
        passwordHash: input.passwordHash,
        displayName: input.displayName,
        verifiedAt: input.verifiedAt,
        permVersion: 1,
      },
      select: USER_SUMMARY_SELECT,
    });
    return toUserSummary(row);
  }

  /**
   * Load the fields `UserLifecycleService` needs to decide whether
   * a disable / enable call is a no-op and to construct the audit
   * payload. Returns `null` when the user does not exist.
   */
  async findLifecycleById(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<{
    id: string;
    accountId: string;
    tenantRootId: string;
    email: string;
    displayName: string;
    disabledAt: Date | null;
    permVersion: number;
  } | null> {
    const client = (tx ?? this.prisma) as TxClient;
    return client.user.findUnique({
      where: { id },
      select: {
        id: true,
        accountId: true,
        tenantRootId: true,
        email: true,
        displayName: true,
        disabledAt: true,
        permVersion: true,
      },
    });
  }

  /**
   * Atomically flip `disabledAt` to `now` and bump `permVersion`.
   * Requirement 4.3 — once disabled, every subsequent permission
   * resolution returns `{ effect: DENY, reason: USER_DISABLED }`;
   * the `permVersion` bump forces any outstanding access JWT to
   * fail the freshness check at the next request.
   */
  async disable(
    id: string,
    now: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<{ permVersion: number }> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.user.update({
      where: { id },
      data: {
        disabledAt: now,
        permVersion: { increment: 1 },
      },
      select: { permVersion: true },
    });
    return row;
  }

  /**
   * Atomically clear `disabledAt` and bump `permVersion`
   * (requirement 4.4). The service layer revokes every refresh
   * token alongside this update so the user is forced back through
   * the login flow.
   */
  async enable(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<{ permVersion: number }> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.user.update({
      where: { id },
      data: {
        disabledAt: null,
        permVersion: { increment: 1 },
      },
      select: { permVersion: true },
    });
    return row;
  }
}
