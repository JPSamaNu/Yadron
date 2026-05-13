/**
 * Domain types for the `addresses` module (tasks 17.1 / 17.2 / 17.3).
 *
 * Plain, framework-agnostic value shapes every service, repository,
 * and controller in the module agrees on. No NestJS decorators, no
 * Prisma imports — same pattern as `accounts/domain/account-types.ts`.
 *
 * Design refs:
 *   - §3.2 — the `addresses` module owns the per-account address
 *     book + the MX postal-code expansion path.
 *   - §3.3 — every persisted address carries the minimum shape
 *     required by `ICarrierAdapter.QuoteInput` (requirement 6.4).
 *
 * Requirement refs:
 *   - 6.1 — `Address` is account-scoped; `name` is unique per
 *     account (enforced by a DB unique index).
 *   - 6.2 / 6.3 — `PostalCodeExpansion` captures the city/state
 *     auto-population with a `needsManualReview` fallback.
 *   - 6.4 — every `Address` carries recipient + contact shape.
 *   - 6.5 — optional `latitude`/`longitude` (Phase 1 stub).
 */

/**
 * Canonical address row returned by the repository. `latitude` /
 * `longitude` are rendered as decimal strings because Prisma's
 * `Decimal` wire format is string-based; callers that need numeric
 * math convert at the point of use.
 */
export interface Address {
  readonly id: string;
  readonly accountId: string;
  readonly name: string;
  readonly recipientName: string;
  readonly companyName: string | null;
  readonly phone: string;
  readonly email: string | null;
  readonly street: string;
  readonly numExt: string;
  readonly numInt: string | null;
  readonly colonia: string;
  readonly municipality: string;
  readonly state: string;
  readonly postalCode: string;
  readonly countryCode: string;
  readonly notes: string | null;
  readonly isDefault: boolean;
  readonly latitude: string | null;
  readonly longitude: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/**
 * Input shape for `AddressService.create`. The service is the only
 * place that applies postal-code expansion, so callers pass the
 * values they have; `municipality` / `state` / `colonia` are left
 * optional at this level — if the postal code expands, the service
 * fills in the missing fields from the cache (requirement 6.2).
 */
export interface CreateAddressInput {
  readonly accountId: string;
  readonly name: string;
  readonly recipientName: string;
  readonly companyName?: string | null | undefined;
  readonly phone: string;
  readonly email?: string | null | undefined;
  readonly street: string;
  readonly numExt: string;
  readonly numInt?: string | null | undefined;
  readonly colonia?: string | undefined;
  readonly municipality?: string | undefined;
  readonly state?: string | undefined;
  readonly postalCode: string;
  readonly countryCode: string;
  readonly notes?: string | null | undefined;
  readonly isDefault?: boolean | undefined;
  readonly actorUserId?: string | undefined;
}

/**
 * Input shape for `AddressService.update`. Every field is optional
 * (PATCH-style semantics) — only the keys the caller sends are
 * touched. Nullable fields accept `null` to explicitly clear.
 */
export interface UpdateAddressInput {
  readonly name?: string | undefined;
  readonly recipientName?: string | undefined;
  readonly companyName?: string | null | undefined;
  readonly phone?: string | undefined;
  readonly email?: string | null | undefined;
  readonly street?: string | undefined;
  readonly numExt?: string | undefined;
  readonly numInt?: string | null | undefined;
  readonly colonia?: string | undefined;
  readonly municipality?: string | undefined;
  readonly state?: string | undefined;
  readonly postalCode?: string | undefined;
  readonly countryCode?: string | undefined;
  readonly notes?: string | null | undefined;
  readonly isDefault?: boolean | undefined;
  readonly actorUserId?: string | undefined;
}

/**
 * Result of creating/updating an address — the persisted row plus
 * the postal-code expansion info so the caller can warn the user
 * when the code did not resolve (requirement 6.3).
 */
export interface CreateAddressOutput {
  readonly address: Address;
  readonly postalCodeExpansion: PostalCodeExpansion;
}

/**
 * Shape returned by `PostalCodeService.lookup` (task 17.2).
 *
 * When the code resolves, `colonias` holds every colonia in the
 * municipality that shares this code (MX codes routinely cover
 * multiple colonias) and `needsManualReview` is `false`.
 *
 * When the code does not resolve (requirement 6.3), every field
 * except `needsManualReview` is empty and `needsManualReview` is
 * `true`; the caller keeps the user-supplied city/state as-is.
 */
export interface PostalCodeExpansion {
  /** Every colonia that shares this postal code in this country. */
  readonly colonias: readonly string[];
  /** Resolved municipality, or `null` when the code is unknown. */
  readonly municipality: string | null;
  /** Resolved state code, or `null` when the code is unknown. */
  readonly state: string | null;
  /** `true` iff the code was not in the cache (requirement 6.3). */
  readonly needsManualReview: boolean;
}
