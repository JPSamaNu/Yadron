/**
 * `PostalCodeController` — HTTP surface for the MX postal-code
 * expansion lookup (task 17.2).
 *
 * Design refs:
 *   - §1.9 — every handler carries `@RequirePermission`; this
 *     endpoint is read-only but still gated behind `address.read`
 *     because it exposes reference data the address UI uses while
 *     composing a new entry.
 *   - §3.2 — the `addresses` module owns the MX postal-code
 *     expansion path.
 *
 * Requirement refs:
 *   - 6.2 — a valid 5-digit Mexican postal code resolves to city +
 *     state via the cache; the endpoint returns every colonia the
 *     code spans so the UI can offer a picker.
 *   - 6.3 — an unknown code returns `needsManualReview: true`
 *     with empty colonias so the caller keeps the user-supplied
 *     city/state values as-is.
 */

import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';

import { RequirePermission } from '../../permissions';

import type { PostalCodeExpansion } from '../domain/address-types';
import { PostalCodeService } from '../services/postal-code.service';

@ApiTags('addresses')
@Controller('postal-codes')
export class PostalCodeController {
  constructor(private readonly service: PostalCodeService) {}

  /**
   * `GET /postal-codes/:code?country=MX` — expand a postal code.
   *
   * Path segment carries the code itself (e.g. `11550`); the
   * optional `country` query param defaults to `MX` — Phase 1 only
   * seeds Mexican rows but the signature is ready for multi-country
   * in Phase 8 as a data-only change.
   */
  @Get(':code')
  @RequirePermission('address.read')
  @ApiParam({
    name: 'code',
    description: 'Postal code (5 digits for MX).',
    example: '11550',
  })
  @ApiQuery({
    name: 'country',
    required: false,
    description: 'ISO-3166 alpha-2 country code (defaults to `MX`).',
    example: 'MX',
  })
  @ApiOperation({
    summary: 'Expand a postal code',
    description:
      'Returns every colonia the code spans plus the shared municipality + state. Unknown codes surface `needsManualReview: true` with empty colonias.',
  })
  async lookup(
    @Param('code') code: string,
    @Query('country') country?: string,
  ): Promise<{ data: PostalCodeExpansion }> {
    const countryCode =
      country !== undefined && country.trim().length > 0
        ? country.trim().toUpperCase()
        : 'MX';
    const data = await this.service.lookup(code, countryCode);
    return { data };
  }
}
