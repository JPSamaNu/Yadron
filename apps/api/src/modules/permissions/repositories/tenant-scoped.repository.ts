/**
 * `TenantScope` — repository-layer helper that translates a
 * resolved {@link DataScope} into the clauses tenant-scoped
 * repositories inject into every query (task 9.7).
 *
 * Design refs:
 *   - §1.8 — "Access is gated at the repository layer — not ad-hoc
 *     in services — via a `TenantScopedRepository` base class that
 *     injects the caller's accessible account IDs (derived from
 *     permission `data_scope`) into every query." RLS lands in
 *     Phase 2; until then the repository guards are the single
 *     enforcement point.
 *   - §3.4 — the guard attaches the principal + resolved
 *     `dataScope` to `req.user`; repositories consume that through
 *     this helper so the three layers (route guard, service
 *     `assert`, repository filter) cannot drift apart.
 *   - §2.3 — `account.path` is a PostgreSQL `ltree` column whose
 *     labels are each account's UUID with dashes replaced by
 *     underscores. Subtree queries use the `<@` operator
 *     ("descendant of") with `text2ltree(...)` on the anchor.
 *
 * Requirement refs:
 *   - 5.8 — the resolved `DataScope` narrows the repository's
 *     query footprint to exactly what the caller is authorised to
 *     read / write.
 *   - 5.9 / 5.10 — every tenant-scoped table carries `account_id`;
 *     cross-tenant reads are blocked here (and by the contract
 *     test in task 9.8).
 *   - 23.10 — direct Prisma reads on tenant-scoped tables must
 *     route through a `TenantScopedRepository`; the companion
 *     ESLint rule ships with the lint tasks (P0.11).
 *
 * The helper itself is a plain class with no Nest decorators so
 * repositories can instantiate it directly or inject it through a
 * module provider — the surface is intentionally dependency-free
 * (every input is a value object, every output is either a plain
 * record or a `Prisma.Sql` fragment). That keeps the class safe to
 * reuse from raw-SQL call sites (ltree subtree walks, CTEs) and
 * from plain Prisma `findMany` call sites.
 */

import { Prisma } from '@prisma/client';

import { DomainError } from '../../../errors/domain-error';
import { ErrorCodes, type ErrorCode } from '../../../errors/error-codes';
import type { DataScope } from '../domain/permission-catalog';

/**
 * Principal surface required to build the scoping clauses. Mirrors
 * the subset of `UserContext` the guard attaches to `req.user`
 * plus the denormalised `tenantRootId` repositories pull from the
 * account cache; keeping it as its own interface means repositories
 * do not depend on the HTTP-layer `UserContext` shape.
 */
export interface DataScopedPrincipal {
  readonly userId: string;
  readonly accountId: string;
  readonly tenantRootId: string;
  readonly dataScope: DataScope;
}

/**
 * Result of translating a {@link DataScopedPrincipal} into a
 * repository-layer filter. Every field is optional because
 * different scopes emit different combinations:
 *
 *   - `OWN`     → `ownerUserId` + `accountId` (most restrictive).
 *   - `ACCOUNT` → `accountId` only.
 *   - `SUBTREE` → `requiresSubtreeClause = true`; the caller must
 *                 add the raw ltree clause via
 *                 {@link TenantScope.ltreeSubtreeClause}.
 *   - `GLOBAL`  → every field absent (no scoping).
 *
 * `accountFilter` is an alias surface suitable for direct spread
 * into a Prisma `where` block:
 *
 * ```ts
 * const frag = scope.buildWhereFragment(principal);
 * await prisma.shipment.findMany({
 *   where: {
 *     ...(frag.accountFilter !== undefined
 *       ? { accountId: frag.accountFilter }
 *       : {}),
 *     ...(frag.ownerUserId !== undefined
 *       ? { createdByUserId: frag.ownerUserId }
 *       : {}),
 *   },
 * });
 * ```
 *
 * `requiresSubtreeClause` flags the one case Prisma cannot express
 * through its type-safe `where`: ltree is modelled as
 * `Unsupported("ltree")` in the schema (see `prisma/schema.prisma`
 * §Account), so subtree filters are composed with
 * `Prisma.sql\`...\`` and executed through `$queryRaw`. The flag
 * lets the caller route the query through the raw path without
 * inspecting the scope value twice.
 */
export interface TenantScopeWhereFragment {
  readonly ownerUserId?: string;
  readonly accountId?: string;
  readonly accountFilter?: { readonly equals: string };
  readonly requiresSubtreeClause: boolean;
}

/**
 * Thrown when the caller passes a {@link DataScope} value the
 * helper does not understand. This is a defensive guard against
 * a future scope value being added to the type without updating
 * the repository layer — the runtime `DENY` is safer than silently
 * returning an un-scoped query.
 *
 * Surfaced as `FORBIDDEN / 403` so the HTTP filter maps it to the
 * same envelope shape operators already see for
 * {@link PermissionDeniedError}.
 */
export class TenantScopeViolationError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.FORBIDDEN;
  readonly httpStatus = 403;
}

/**
 * Convert a UUID to the ltree label we store in `account.path`.
 * PostgreSQL's `ltree` forbids `-` in labels, so the registration
 * service (see `registration.service.ts` §Happy path) and every
 * subtree query converts dashes to underscores. Exported so other
 * modules that deal with `account.path` directly (admin
 * tooling, reporting jobs) share the same canonical translation
 * — a second implementation would be a bug waiting to happen.
 */
export function ltreeLabelForAccountId(accountId: string): string {
  return accountId.replace(/-/g, '_');
}

/**
 * Build repository-layer scoping clauses from a resolved
 * {@link DataScope}. Stateless; safe to instantiate once per
 * module or allocate per request.
 */
export class TenantScope {
  /**
   * Translate `principal.dataScope` into the where-fragment every
   * tenant-scoped repository spreads into its query. See
   * {@link TenantScopeWhereFragment} for the semantics of each
   * field.
   *
   * @throws {TenantScopeViolationError} when the caller passes an
   *         unknown scope value (future enum entry, malformed
   *         cache revival, test stub drift).
   */
  buildWhereFragment(
    principal: DataScopedPrincipal,
  ): TenantScopeWhereFragment {
    switch (principal.dataScope) {
      case 'OWN':
        return {
          ownerUserId: principal.userId,
          accountId: principal.accountId,
          accountFilter: { equals: principal.accountId },
          requiresSubtreeClause: false,
        };
      case 'ACCOUNT':
        return {
          accountId: principal.accountId,
          accountFilter: { equals: principal.accountId },
          requiresSubtreeClause: false,
        };
      case 'SUBTREE':
        // Subtree narrowing requires an ltree clause composed by
        // the caller via `ltreeSubtreeClause(...)`; the flag tells
        // the caller to take the raw-SQL path instead of Prisma's
        // typed `where` (ltree is `Unsupported` in the schema).
        return { requiresSubtreeClause: true };
      case 'GLOBAL':
        // Platform-wide access (e.g. backoffice rate editors).
        // No scoping fragments emitted; the caller's remaining
        // filters act as the only constraint.
        return { requiresSubtreeClause: false };
      default: {
        // `never` here proves exhaustiveness at compile time; the
        // runtime throw is the defence-in-depth backstop.
        const exhaustive: never = principal.dataScope;
        throw new TenantScopeViolationError(
          `Unknown DataScope: ${String(exhaustive)}.`,
        );
      }
    }
  }

  /**
   * Return the raw-SQL fragment every subtree query composes into
   * its `WHERE` clause. The anchor label is the caller's tenant
   * root or sub-tree root translated via
   * {@link ltreeLabelForAccountId}.
   *
   * The fragment is safe to spread into any `Prisma.sql\`...\``
   * template because `anchorLabel` is parameterised — Prisma's
   * tagged template performs the escaping — and `text2ltree(...)`
   * casts the label into the ltree-typed column's native form.
   *
   * Usage:
   *
   * ```ts
   * const anchor = ltreeLabelForAccountId(principal.accountId);
   * const clause = scope.ltreeSubtreeClause(anchor);
   * const rows = await prisma.$queryRaw<Row[]>`
   *   SELECT "account".*
   *   FROM "account"
   *   WHERE ${clause}
   * `;
   * ```
   */
  ltreeSubtreeClause(anchorLabel: string): Prisma.Sql {
    return Prisma.sql`"account"."path" <@ text2ltree(${anchorLabel})`;
  }
}
