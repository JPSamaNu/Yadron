/**
 * `EligibilityService` — resolves the set of carriers eligible to
 * quote a given `(fromCountry, toCountry)` lane (task 20.1).
 *
 * Design refs:
 *   - §3.3 — the quoting orchestrator fans out only to adapters
 *     whose catalog row covers both endpoints of the lane. The
 *     eligibility lookup is the gate in front of the fanout.
 *   - §2.1 — `carrier_catalog.country_codes` is the persistent
 *     surface the eligibility query reads from; the in-memory
 *     `CarrierRegistry` is the runtime dispatch table.
 *
 * Requirement refs:
 *   - 8.1 — an invalid lane (no carrier covers it) returns an empty
 *     eligible set; the controller translates that into a 422
 *     `QUOTE_NO_CARRIERS_AVAILABLE` (see `QuotingService.quote`).
 *   - 7.1 / 7.2 — the registry is the source of truth for "is the
 *     adapter loaded right now". A catalog row without a loaded
 *     adapter is skipped so the fanout never dispatches into nothing.
 *   - 23.1 — pure read path; validation of the lane itself happens
 *     earlier at the DTO layer.
 */

import { Injectable, Logger } from '@nestjs/common';

import {
  CarrierCapability,
  CarrierCatalogService,
  CarrierRegistry,
  type CarrierCatalogEntry,
  type ICarrierAdapter,
} from '../../carriers';

/**
 * Pair of `(catalog, adapter)` the quoting fanout dispatches on.
 * Keeping both handles on the same object so the fanout can log
 * the human-readable display name when a carrier times out or
 * fails, without a second lookup.
 */
export interface EligibleCarrier {
  readonly catalog: CarrierCatalogEntry;
  readonly adapter: ICarrierAdapter;
}

@Injectable()
export class EligibilityService {
  private readonly logger = new Logger(EligibilityService.name);

  constructor(
    private readonly catalog: CarrierCatalogService,
    private readonly registry: CarrierRegistry,
  ) {}

  /**
   * Return every active carrier whose catalog row covers both
   * endpoints of the requested lane AND whose adapter is loaded
   * in the {@link CarrierRegistry} AND advertises the
   * {@link CarrierCapability.QUOTE} capability.
   *
   * Country codes are upper-cased so the lookup matches the
   * canonical `CHAR(2)` values stored in `carrier_catalog`.
   *
   * An empty result is legitimate ("no service for this lane") —
   * the caller is expected to translate it into the appropriate
   * user-visible message.
   */
  async findEligibleCarriers(
    fromCountry: string,
    toCountry: string,
  ): Promise<readonly EligibleCarrier[]> {
    const from = fromCountry.toUpperCase();
    const to = toCountry.toUpperCase();

    const catalogRows = await this.catalog.findEligible(from, to);
    const out: EligibleCarrier[] = [];
    for (const entry of catalogRows) {
      const adapter = this.registry.tryGetByCode(entry.carrierCode);
      if (adapter === null) {
        // Catalog row exists but the adapter is not loaded — a
        // seeded carrier whose provider hasn't been wired yet, or
        // a carrier disabled at runtime. Skip without failing so
        // the surviving carriers still produce quotes.
        this.logger.debug(
          `Eligibility skipped "${entry.carrierCode}" — no adapter loaded.`,
        );
        continue;
      }
      if (!adapter.capabilities.includes(CarrierCapability.QUOTE)) {
        this.logger.debug(
          `Eligibility skipped "${entry.carrierCode}" — adapter does not advertise QUOTE.`,
        );
        continue;
      }
      out.push({ catalog: entry, adapter });
    }
    return out;
  }
}
