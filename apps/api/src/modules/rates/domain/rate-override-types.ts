/**
 * Domain types for the three rate-override layers (task 19.5).
 *
 * Design refs:
 *   - §3.3 — override tables follow the same column shape
 *     (`kind`, `percent`, `flatAmount`, `flatCurrency`, `tiers`,
 *     `validFrom`, `validTo`, `active`) so the repository can
 *     discriminate by target-column name without separate types.
 *   - §1.18 — every monetary column (`flatAmount`) travels as a
 *     decimal string so Prisma's `Decimal` round-trips losslessly.
 *
 * Requirement refs:
 *   - 9.1 — override resolution walks USER → GROUP → ACCOUNT
 *     ancestors → POLICY_DEFAULT → pass-through.
 *   - 15.7 — the backoffice UI edits per-user, per-group, and
 *     per-account overrides through the same shape.
 *   - 9.5 — `percent` and `flatAmount` are non-negative at the
 *     DTO layer so `finalPrice >= baseRate`.
 *
 * The three overrides share an abstract base (`RateOverrideBase`)
 * plus a per-target id field. `RateOverrideRecord` is the
 * discriminated union the repository returns; services pick the
 * flavour they care about via the `target` field.
 */

import type { MarginPolicyKind } from './margin-policy-types';

/**
 * Serialized tier row persisted in the `tiers` JSONB column.
 * `amount` is kept as a decimal string to mirror the `Money`
 * wire contract (design §1.18). Currency sits alongside the
 * amount so a TIERED policy can mix currencies at the row level
 * even when the base rate currency is fixed — the resolver
 * rejects the row at apply time when it disagrees with the base
 * rate currency.
 */
export interface TierRowShape {
  readonly weightMaxKg: number;
  readonly amount: string;
  readonly currency: string;
}

/**
 * Fields shared by every override + the `MarginPolicy` table.
 * The repository layer uses this to project the raw Prisma row
 * onto a single shape regardless of the target table.
 */
export interface RateOverrideBase {
  readonly id: string;
  readonly carrierCatalogId: string;
  readonly serviceCode: string | null;
  readonly kind: MarginPolicyKind;
  readonly percent: string | null;
  readonly flatAmount: string | null;
  readonly flatCurrency: string | null;
  readonly tiers: readonly TierRowShape[] | null;
  readonly validFrom: Date;
  readonly validTo: Date | null;
  readonly active: boolean;
  readonly createdAt: Date;
}

/** Per-user rate override (task 19.5). */
export interface UserRateOverride extends RateOverrideBase {
  readonly target: 'USER';
  readonly userId: string;
}

/** Per-group rate override (task 19.5). */
export interface GroupRateOverride extends RateOverrideBase {
  readonly target: 'GROUP';
  readonly userGroupId: string;
}

/** Per-account rate override (task 19.5). */
export interface AccountRateOverride extends RateOverrideBase {
  readonly target: 'ACCOUNT';
  readonly accountId: string;
}

/**
 * Discriminated union covering every flavour. The repository
 * projects into this shape so the service layer can write
 * `switch (override.target) { … }` exhaustively.
 */
export type RateOverrideRecord =
  | UserRateOverride
  | GroupRateOverride
  | AccountRateOverride;

/**
 * Which override table a caller wants to read / write. The
 * repository maps this to a Prisma model reference via a private
 * lookup table — keeping the discriminant as a plain string union
 * lets DTO validation stay schema-agnostic.
 */
export type RateOverrideTarget = 'USER' | 'GROUP' | 'ACCOUNT';

/**
 * Input shape shared by every `createOverride`. The target-
 * specific id (`userId` / `userGroupId` / `accountId`) lives on
 * the discriminated `target` branch below.
 */
export interface CreateOverrideBase {
  readonly carrierCatalogId: string;
  readonly serviceCode: string | null;
  readonly kind: MarginPolicyKind;
  readonly percent: string | null;
  readonly flatAmount: string | null;
  readonly flatCurrency: string | null;
  readonly tiers: readonly TierRowShape[] | null;
  readonly validFrom: Date;
  readonly validTo: Date | null;
  readonly active: boolean;
}

/** Create shape discriminated by `target`. */
export type CreateOverrideInput =
  | ({ readonly target: 'USER'; readonly userId: string } & CreateOverrideBase)
  | ({
      readonly target: 'GROUP';
      readonly userGroupId: string;
    } & CreateOverrideBase)
  | ({
      readonly target: 'ACCOUNT';
      readonly accountId: string;
    } & CreateOverrideBase);

/**
 * Patch shape for update operations. Every field is optional; the
 * target id is not editable (the caller deletes + recreates to
 * move an override to a new user / group / account).
 */
export interface UpdateOverridePatch {
  readonly serviceCode?: string | null;
  readonly kind?: MarginPolicyKind;
  readonly percent?: string | null;
  readonly flatAmount?: string | null;
  readonly flatCurrency?: string | null;
  readonly tiers?: readonly TierRowShape[] | null;
  readonly validFrom?: Date;
  readonly validTo?: Date | null;
  readonly active?: boolean;
}
