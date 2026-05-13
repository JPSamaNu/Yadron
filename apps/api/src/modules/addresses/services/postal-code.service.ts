/**
 * `PostalCodeService` — orchestrates postal-code → city/state
 * expansion (task 17.2).
 *
 * Design refs:
 *   - §3.2 — the `addresses` module owns the MX postal-code
 *     expansion path.
 *
 * Requirement refs:
 *   - 6.2 — WHEN a Mexican address is entered with a valid 5-digit
 *     postal code, the address service SHALL auto-populate city and
 *     state fields from the postal-code dataset.
 *   - 6.3 — IF a postal code is not found in the dataset, THEN the
 *     address service SHALL accept the address without
 *     auto-population and flag it `needsManualReview`.
 *
 * The service is stateless — it just collapses the multi-row
 * repository result into the single {@link PostalCodeExpansion}
 * payload callers consume.
 */

import { Injectable } from '@nestjs/common';

import type { PostalCodeExpansion } from '../domain/address-types';
import { PostalCodeRepository } from '../repositories/postal-code.repository';

@Injectable()
export class PostalCodeService {
  constructor(private readonly repo: PostalCodeRepository) {}

  /**
   * Look up `(code, countryCode)` in the cache. When the code
   * resolves, returns every matching colonia plus the shared
   * municipality + state. When it does not, returns
   * `needsManualReview: true` with empty colonias and null
   * city/state so the caller keeps the user-supplied values.
   *
   * Requirement 6.2 / 6.3 — single entry point for both branches.
   *
   * Note: one code in MX routinely covers several colonias inside
   * a single municipality, but the `municipality` and `state`
   * values are always consistent per `(code, countryCode)`. If the
   * cache ever hands back divergent municipalities the service
   * falls back to `needsManualReview: true` rather than picking
   * one arbitrarily — the row set is suspect.
   */
  async lookup(
    code: string,
    countryCode: string,
  ): Promise<PostalCodeExpansion> {
    const trimmedCode = code.trim();
    const upperCountry = countryCode.trim().toUpperCase();
    const rows = await this.repo.findByCode(trimmedCode, upperCountry);

    if (rows.length === 0) {
      return {
        colonias: [],
        municipality: null,
        state: null,
        needsManualReview: true,
      };
    }

    // Sanity-check: all rows share a consistent municipality + state.
    const municipalities = new Set(rows.map((r) => r.municipality));
    const states = new Set(rows.map((r) => r.state));
    if (municipalities.size !== 1 || states.size !== 1) {
      return {
        colonias: [],
        municipality: null,
        state: null,
        needsManualReview: true,
      };
    }

    const first = rows[0];
    if (first === undefined) {
      // Unreachable (length check above) but keeps the strict
      // `noUncheckedIndexedAccess` flag happy.
      return {
        colonias: [],
        municipality: null,
        state: null,
        needsManualReview: true,
      };
    }

    return {
      colonias: rows.map((r) => r.colonia),
      municipality: first.municipality,
      state: first.state,
      needsManualReview: false,
    };
  }
}
