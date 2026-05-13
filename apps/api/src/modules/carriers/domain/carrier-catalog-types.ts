/**
 * Domain types for the carrier catalog + rate cards (tasks 18.6 /
 * 18.7).
 *
 * Plain value shapes — framework-agnostic. Services and repositories
 * convert to/from Prisma rows at their edges.
 */

/**
 * One row in the `carrier_catalog` table. Represents a paquetería
 * the platform knows about (regardless of whether an adapter is
 * currently registered). The registry stays the source of truth for
 * "is the adapter loaded right now"; this table is the persistent
 * catalog the backoffice edits.
 */
export interface CarrierCatalogEntry {
  readonly id: string;
  readonly carrierCode: string;
  readonly displayName: string;
  readonly countryCodes: readonly string[];
  readonly capabilities: readonly string[];
  readonly active: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Input shape for `CarrierCatalogService.upsert`. */
export interface CarrierCatalogUpsertInput {
  readonly carrierCode: string;
  readonly displayName: string;
  readonly countryCodes: readonly string[];
  readonly capabilities: readonly string[];
  readonly active?: boolean | undefined;
}

/**
 * One rate card. `validFrom` is an inclusive lower bound; rate cards
 * with the same `(carrierCatalogId, name)` pair are time-bounded via
 * `validFrom` (upper bound is implicit — the next card's
 * `validFrom`). The MVP ships a single active card per carrier so
 * the overlap-detection scaffolding sits idle until task 19.x adds
 * multiple-card workflows.
 */
export interface CarrierRateCardRow {
  readonly id: string;
  readonly carrierCatalogId: string;
  readonly name: string;
  readonly currency: string;
  readonly validFrom: Date;
  readonly validTo: Date | null;
  readonly active: boolean;
  readonly createdAt: Date;
}

/**
 * One row in a rate card. `weightMin` is inclusive, `weightMax` is
 * inclusive (the lookup picks `weightMin <= w <= weightMax`). Prices
 * land here in the card's currency as a decimal string so Prisma's
 * `Decimal` round-trips without precision loss.
 */
export interface CarrierRateRowEntry {
  readonly id: string;
  readonly rateCardId: string;
  readonly fromCountry: string;
  readonly fromZone: string;
  readonly toCountry: string;
  readonly toZone: string;
  readonly weightMin: string;
  readonly weightMax: string;
  readonly price: string;
  readonly minCharge: string | null;
  readonly createdAt: Date;
}

/** Filter passed to {@link CarrierRateRowRepository.findMatching}. */
export interface RateRowLookupFilter {
  readonly rateCardId: string;
  readonly fromCountry: string;
  readonly fromZone: string;
  readonly toCountry: string;
  readonly toZone: string;
  readonly weightKg: number;
}

/** Rate-card creation input. */
export interface CarrierRateCardUpsertInput {
  readonly carrierCatalogId: string;
  readonly name: string;
  readonly currency: string;
  readonly validFrom: Date;
  readonly validTo?: Date | null | undefined;
  readonly active?: boolean | undefined;
}

/** Rate-row creation input. */
export interface CarrierRateRowInsertInput {
  readonly rateCardId: string;
  readonly fromCountry: string;
  readonly fromZone: string;
  readonly toCountry: string;
  readonly toZone: string;
  readonly weightMin: string;
  readonly weightMax: string;
  readonly price: string;
  readonly minCharge?: string | null | undefined;
}
