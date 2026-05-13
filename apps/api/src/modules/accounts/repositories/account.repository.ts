/**
 * `AccountRepository` — Prisma wrapper over the `account` table,
 * specialized for the ltree-heavy access patterns the accounts
 * module needs (tasks 15.1, 15.2, 15.4, 15.6).
 *
 * Design refs:
 *   - §1.5 — `$queryRaw` / `$executeRaw` is the escape hatch for
 *     PostgreSQL-specific features. The `path` column is
 *     `Unsupported("ltree")` in the Prisma schema so every ltree
 *     operator (`<@`, `@>`, `subpath`, `text2ltree`, `nlevel`) goes
 *     through raw tagged-template SQL.
 *   - §2.3 — ltree semantics: `subtreeOf` uses `path <@ anchor`,
 *     `ancestorsOf` uses `path @> anchor ORDER BY nlevel(path) ASC`
 *     (self → root).
 *   - §3.4 — tenant-scoped queries always filter on `tenant_root_id`.
 *
 * Requirement refs:
 *   - 2.1 — hierarchy modeled with ltree `path` + nullable
 *     `parent_account_id`.
 *   - 2.2 — `depth = nlevel(path)`; non-root `path` = parent's
 *     `path` concatenated with the account's own label.
 *   - 2.5 — subtree move rewrites `path` on the moved node and every
 *     descendant in a single transaction via `subpath` arithmetic.
 *   - 2.8 / 2.9 — `ancestorsOf` / `subtreeOf` surfaces self-inclusive
 *     walks over the ltree operators.
 *   - 2.11 — first label of `path` is always the tenant root id
 *     segment; enforced by the DB `CHECK` constraint.
 *
 * The repository does NOT extend `TenantScopedRepository` because
 * every one of its public methods is self-scoping: `create` sets
 * `tenant_root_id` explicitly, the ltree walks are driven by an
 * anchor path which is itself scoped to the tenant root. That is
 * the cleaner story than post-hoc filtering in a base class — the
 * "tenant scope" for account hierarchy queries IS the anchor.
 *
 * Inputs are typed to match the Prisma transaction client OR the
 * bare service so callers inside `$transaction(async (tx) => ...)`
 * can thread the tx through without type gymnastics.
 */

import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../../infra/prisma/prisma.service';
import { ltreeLabelForAccountId } from '../../permissions/repositories/tenant-scoped.repository';
import type {
  Account,
  AccountSettingsPatch,
  BillingModality,
  InvoiceFrequency,
  TaxDataSharingPolicy,
} from '../domain/account-types';

/** Postgres `P0001` sentinel raised by the cycle trigger. */
export const HIERARCHY_CYCLE_SENTINEL = 'HIERARCHY_CYCLE_FORBIDDEN';

/**
 * Minimal surface we rely on when callers pass a
 * `Prisma.TransactionClient` — kept structural so the repository
 * also accepts an equivalent test double without the wider Prisma
 * model surface leaking through the signature.
 */
type AccountCapableClient = Pick<
  Prisma.TransactionClient,
  '$queryRaw' | '$executeRaw' | 'account'
>;

/**
 * Shape stored in `account` plus the ltree-rendered `path` string.
 * Returned by every `SELECT` helper; the mapping layer re-shapes
 * it into the domain {@link Account} with camelCase keys.
 */
interface AccountRowSnake {
  readonly id: string;
  readonly path: string;
  readonly depth: number;
  readonly parent_account_id: string | null;
  readonly tenant_root_id: string;
  readonly name: string;
  readonly tax_data_sharing_policy: TaxDataSharingPolicy;
  readonly billing_modality: BillingModality;
  /** Prisma returns NUMERIC as a string via raw queries. */
  readonly credit_limit: string | null;
  readonly default_currency_code: string;
  readonly country_code: string;
  readonly invoice_frequency: InvoiceFrequency;
  readonly disabled_at: Date | null;
  readonly created_at: Date;
  readonly updated_at: Date;
}

function mapRow(row: AccountRowSnake): Account {
  return {
    id: row.id,
    path: row.path,
    depth: row.depth,
    parentAccountId: row.parent_account_id,
    tenantRootId: row.tenant_root_id,
    name: row.name,
    taxDataSharingPolicy: row.tax_data_sharing_policy,
    billingModality: row.billing_modality,
    creditLimit: row.credit_limit,
    defaultCurrencyCode: row.default_currency_code,
    countryCode: row.country_code,
    invoiceFrequency: row.invoice_frequency,
    disabledAt: row.disabled_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Input for inserting an Account row (task 15.1). */
export interface InsertAccountInput {
  readonly id: string;
  /** Pre-computed ltree string, e.g. `a_b.c_d.e_f`. */
  readonly path: string;
  readonly parentAccountId: string | null;
  readonly tenantRootId: string;
  readonly name: string;
  readonly taxDataSharingPolicy: TaxDataSharingPolicy;
  readonly billingModality: BillingModality;
  readonly creditLimit: string | null;
  readonly defaultCurrencyCode: string;
  readonly countryCode: string;
  readonly invoiceFrequency: InvoiceFrequency;
}

@Injectable()
export class AccountRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Insert a new account row. `depth` is set by the BEFORE trigger
   * `account_sync_depth_trigger`, so callers only provide `path`
   * and the trigger fills in `nlevel(path)`.
   *
   * The `text2ltree` cast coerces the dotted label string into the
   * ltree-typed column; every other field is parameterized through
   * `Prisma.sql` so the insert is injection-safe.
   */
  async insert(
    input: InsertAccountInput,
    tx?: Prisma.TransactionClient,
  ): Promise<Account> {
    const client: AccountCapableClient = tx ?? this.prisma;

    // Execute the insert…
    await client.$executeRaw`
      INSERT INTO "account" (
        "id", "path", "depth", "parent_account_id", "tenant_root_id",
        "name", "tax_data_sharing_policy", "billing_modality",
        "credit_limit", "default_currency_code", "country_code",
        "invoice_frequency", "disabled_at", "created_at", "updated_at"
      ) VALUES (
        ${input.id}::uuid,
        text2ltree(${input.path}),
        1,
        ${input.parentAccountId}::uuid,
        ${input.tenantRootId}::uuid,
        ${input.name},
        ${input.taxDataSharingPolicy}::"tax_data_sharing_policy",
        ${input.billingModality}::"billing_modality",
        ${input.creditLimit === null ? null : Prisma.sql`${input.creditLimit}::numeric`},
        ${input.defaultCurrencyCode},
        ${input.countryCode},
        ${input.invoiceFrequency}::"invoice_frequency",
        NULL,
        now(),
        now()
      )
    `;

    // …then hydrate the row we just inserted so the caller gets the
    // authoritative `depth`/`createdAt`/`updatedAt` values.
    const row = await this.findByIdOrThrow(input.id, client);
    return row;
  }

  /**
   * Fetch a single account by id, or throw if it does not exist.
   * Uses raw SQL so the ltree `path` can be rendered with
   * `ltree2text(path)` — Prisma's typed client cannot read the
   * `Unsupported` column.
   */
  async findByIdOrThrow(
    id: string,
    tx?: AccountCapableClient,
  ): Promise<Account> {
    const client: AccountCapableClient = tx ?? this.prisma;
    const rows = await client.$queryRaw<AccountRowSnake[]>`
      SELECT
        "id",
        ltree2text("path") AS "path",
        "depth",
        "parent_account_id",
        "tenant_root_id",
        "name",
        "tax_data_sharing_policy",
        "billing_modality",
        "credit_limit"::text AS "credit_limit",
        "default_currency_code",
        "country_code",
        "invoice_frequency",
        "disabled_at",
        "created_at",
        "updated_at"
      FROM "account"
      WHERE "id" = ${id}::uuid
      LIMIT 1
    `;
    const row = rows[0];
    if (row === undefined) {
      throw new Error(`Account not found: ${id}`);
    }
    return mapRow(row);
  }

  /**
   * Return the ancestors of `accountId` ordered root → self — the
   * order `AccountService.ancestorsOf` contractually reverses to
   * self → root when needed. Self-inclusive (requirement 2.8).
   */
  async ancestorsOf(
    accountId: string,
    tx?: AccountCapableClient,
  ): Promise<Account[]> {
    const client: AccountCapableClient = tx ?? this.prisma;
    const rows = await client.$queryRaw<AccountRowSnake[]>`
      SELECT
        a."id",
        ltree2text(a."path") AS "path",
        a."depth",
        a."parent_account_id",
        a."tenant_root_id",
        a."name",
        a."tax_data_sharing_policy",
        a."billing_modality",
        a."credit_limit"::text AS "credit_limit",
        a."default_currency_code",
        a."country_code",
        a."invoice_frequency",
        a."disabled_at",
        a."created_at",
        a."updated_at"
      FROM "account" a
      JOIN "account" anchor ON anchor."id" = ${accountId}::uuid
      WHERE a."path" @> anchor."path"
      ORDER BY nlevel(a."path") ASC
    `;
    return rows.map(mapRow);
  }

  /**
   * Return every descendant of `accountId` (inclusive of self)
   * ordered by depth ascending — requirement 2.9.
   */
  async subtreeOf(
    accountId: string,
    tx?: AccountCapableClient,
  ): Promise<Account[]> {
    const client: AccountCapableClient = tx ?? this.prisma;
    const rows = await client.$queryRaw<AccountRowSnake[]>`
      SELECT
        a."id",
        ltree2text(a."path") AS "path",
        a."depth",
        a."parent_account_id",
        a."tenant_root_id",
        a."name",
        a."tax_data_sharing_policy",
        a."billing_modality",
        a."credit_limit"::text AS "credit_limit",
        a."default_currency_code",
        a."country_code",
        a."invoice_frequency",
        a."disabled_at",
        a."created_at",
        a."updated_at"
      FROM "account" a
      JOIN "account" anchor ON anchor."id" = ${accountId}::uuid
      WHERE a."path" <@ anchor."path"
      ORDER BY nlevel(a."path") ASC, a."id" ASC
    `;
    return rows.map(mapRow);
  }

  /**
   * Rewrite `path` for the moved node and every descendant in a
   * single UPDATE (requirement 2.5). The math:
   *
   *   new_path = new_prefix || subpath(old_path, nlevel(old_prefix))
   *
   * which preserves the tail of every descendant's old path relative
   * to the moved node. `parent_account_id` is only updated for the
   * moved node itself — descendants keep their internal parent refs.
   *
   * The `account_prevent_cycle_trigger` fires when the new path is
   * a descendant of the old path; we catch the `P0001` Postgres code
   * at the service layer and map it to
   * {@link HierarchyCycleForbiddenError}.
   *
   * Returns the ids whose path changed, in nlevel-ascending order
   * (moved node first, then its descendants). Callers use the ids
   * to invalidate downstream caches (permission resolver, rate
   * resolver, ...).
   */
  async rewriteSubtreePath(
    input: {
      readonly movedAccountId: string;
      readonly oldPath: string;
      readonly newPath: string;
      readonly newParentAccountId: string;
    },
    tx?: AccountCapableClient,
  ): Promise<readonly string[]> {
    const client: AccountCapableClient = tx ?? this.prisma;

    // Rewrite path for the moved node and every descendant. The
    // ltree expression `text2ltree(new) || subpath(path, nlevel(old))`
    // strips the old prefix and re-parents the suffix under the
    // new anchor in a single update.
    await client.$executeRaw`
      UPDATE "account"
      SET "path" =
          text2ltree(${input.newPath})
          || subpath("path", nlevel(text2ltree(${input.oldPath})))
      WHERE "path" <@ text2ltree(${input.oldPath})
    `;

    // Parent-id pointer only changes on the moved node itself.
    await client.$executeRaw`
      UPDATE "account"
      SET "parent_account_id" = ${input.newParentAccountId}::uuid,
          "updated_at"        = now()
      WHERE "id" = ${input.movedAccountId}::uuid
    `;

    // Enumerate affected rows in nlevel-ascending order (moved node
    // first → deepest descendant last). The new-path anchor is the
    // moved node's new position.
    const rows = await client.$queryRaw<{ id: string }[]>`
      SELECT "id"
      FROM "account"
      WHERE "path" <@ text2ltree(${input.newPath})
      ORDER BY nlevel("path") ASC, "id" ASC
    `;
    return rows.map((r) => r.id);
  }

  /**
   * Apply a partial settings patch (task 15.6). `undefined` keys
   * are left untouched; `creditLimit: null` clears the column.
   *
   * Not raw-SQL because the settings fields are ordinary Prisma
   * columns — the typed client is happier here.
   */
  async updateSettings(
    accountId: string,
    patch: AccountSettingsPatch,
    tx?: Prisma.TransactionClient,
  ): Promise<Account> {
    const client: AccountCapableClient = tx ?? this.prisma;

    // Build the Prisma update payload piecewise so the
    // `exactOptionalPropertyTypes` compiler flag is satisfied.
    const data: Prisma.AccountUpdateInput = {};
    if (patch.taxDataSharingPolicy !== undefined) {
      data.taxDataSharingPolicy = patch.taxDataSharingPolicy;
    }
    if (patch.billingModality !== undefined) {
      data.billingModality = patch.billingModality;
    }
    if (patch.creditLimit !== undefined) {
      data.creditLimit = patch.creditLimit;
    }
    if (patch.defaultCurrencyCode !== undefined) {
      data.defaultCurrency = {
        connect: { code: patch.defaultCurrencyCode },
      };
    }
    if (patch.countryCode !== undefined) {
      data.country = { connect: { code: patch.countryCode } };
    }
    if (patch.invoiceFrequency !== undefined) {
      data.invoiceFrequency = patch.invoiceFrequency;
    }

    await client.account.update({
      where: { id: accountId },
      data,
      select: { id: true },
    });

    // Re-hydrate through the raw path so `path`/`depth` stay
    // in sync with the row shape callers expect.
    return this.findByIdOrThrow(accountId, client);
  }

  /** Helper used by the service to derive the anchor label. */
  labelForId(accountId: string): string {
    return ltreeLabelForAccountId(accountId);
  }
}
