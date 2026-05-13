/**
 * Domain types for the `accounts` module (tasks 15.1–15.7).
 *
 * Design refs:
 *   - §2.1 conceptual `Account` shape.
 *   - §2.3 ltree hierarchy: `path` is the column of record,
 *     `depth = nlevel(path)`, `tenantRootId` denormalizes the root
 *     segment.
 *
 * Requirement refs:
 *   - 2.1 — hierarchy via `ltree` `path` + nullable `parentAccountId`.
 *   - 2.2 — `path` of a non-root equals parent's `path` concatenated
 *     with the account's own label; `depth = nlevel(path)`.
 *   - 2.10 — per-account settings: sharing policy, billing modality,
 *     credit limit, default currency, country, invoice frequency.
 *   - 2.11 — first label of `path` is always the tenant root id
 *     segment.
 *
 * The repository layer reads `path` as an already-rendered ltree
 * string (labels separated by `.`). ltree labels disallow `-`, so
 * the canonical translation swaps dashes for underscores; the shared
 * helper `ltreeLabelForAccountId` lives in the permissions module
 * and is reused here so a second implementation cannot drift.
 */

/** `taxDataSharingPolicy` domain enum, mirrors the Prisma enum. */
export type TaxDataSharingPolicy = 'SHARE_DOWN' | 'ISOLATE';

/** `billingModality` domain enum, mirrors the Prisma enum. */
export type BillingModality = 'PREPAID' | 'CREDIT';

/** `invoiceFrequency` domain enum, mirrors the Prisma enum. */
export type InvoiceFrequency =
  | 'PER_SHIPMENT'
  | 'DAILY'
  | 'WEEKLY'
  | 'MONTHLY'
  | 'OFF';

/**
 * Canonical account row returned by the repository. `path` is the
 * ltree rendered as a dotted string (e.g. `a_b.c_d`) — the repository
 * is the only place the raw ltree type is touched.
 */
export interface Account {
  readonly id: string;
  readonly path: string;
  readonly depth: number;
  readonly parentAccountId: string | null;
  readonly tenantRootId: string;
  readonly name: string;
  readonly taxDataSharingPolicy: TaxDataSharingPolicy;
  readonly billingModality: BillingModality;
  readonly creditLimit: string | null;
  readonly defaultCurrencyCode: string;
  readonly countryCode: string;
  readonly invoiceFrequency: InvoiceFrequency;
  readonly disabledAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/**
 * Mutable subset of {@link Account} surfaced by the settings
 * controller (task 15.6). `creditLimit` accepts a decimal string so
 * callers don't have to deal with `bigint`/`Decimal` wire formats at
 * the DTO boundary; the repository performs the numeric cast.
 *
 * Every field is optional — PATCH-style semantics: only the keys the
 * caller sends are updated, the rest are left untouched. Optional
 * fields carry an explicit `| undefined` tail to match zod's
 * `.optional()` output under `exactOptionalPropertyTypes: true`.
 */
export interface AccountSettingsPatch {
  readonly taxDataSharingPolicy?: TaxDataSharingPolicy | undefined;
  readonly billingModality?: BillingModality | undefined;
  readonly creditLimit?: string | null | undefined;
  readonly defaultCurrencyCode?: string | undefined;
  readonly countryCode?: string | undefined;
  readonly invoiceFrequency?: InvoiceFrequency | undefined;
}

/**
 * Read-only view of an account's settings — the response shape of
 * the settings endpoint.
 */
export interface AccountSettings {
  readonly accountId: string;
  readonly taxDataSharingPolicy: TaxDataSharingPolicy;
  readonly billingModality: BillingModality;
  readonly creditLimit: string | null;
  readonly defaultCurrencyCode: string;
  readonly countryCode: string;
  readonly invoiceFrequency: InvoiceFrequency;
}

/**
 * Soft-depth warning payload attached to a `create` response when
 * the resulting account exceeds the tenant's soft depth limit
 * (requirement 2.4). The account is still created; this is purely
 * informational.
 */
export interface SoftDepthWarning {
  readonly code: 'HIERARCHY_SOFT_DEPTH_WARNING';
  readonly softLimit: number;
  readonly actualDepth: number;
}

/**
 * Result of a successful `AccountService.create(...)` — the new
 * account plus an optional soft-depth warning.
 */
export interface CreateAccountOutput {
  readonly account: Account;
  readonly warning?: SoftDepthWarning;
}

/**
 * Result of a successful `AccountService.moveSubtree(...)`.
 * `affectedAccountIds` lists every account whose `path` was
 * rewritten (the moved node plus all descendants), in self→leaf
 * order — useful for downstream cache invalidation.
 */
export interface MoveSubtreeOutput {
  readonly account: Account;
  readonly affectedAccountIds: readonly string[];
}
