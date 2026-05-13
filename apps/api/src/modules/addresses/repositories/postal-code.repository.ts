/**
 * `PostalCodeRepository` — read surface over the `postal_code`
 * cache table (task 17.2).
 *
 * Design refs:
 *   - §3.2 — the `addresses` module owns the MX postal-code
 *     expansion path.
 *   - §1.8 — repositories own queries, services own policy.
 *
 * Requirement refs:
 *   - 6.2 — a valid 5-digit Mexican postal code resolves to city +
 *     state via this cache.
 *   - 6.3 — an unknown code returns no rows; the service flags
 *     `needsManualReview`.
 *
 * The `postal_code` table is NOT tenant-scoped: its contents are
 * reference data seeded at bootstrap. Hence this repository does
 * not compose `TenantScope` — every authenticated caller sees the
 * same cache.
 */

import { Injectable } from '@nestjs/common';
import type { Prisma, PostalCode as PrismaPostalCode } from '@prisma/client';

import { PrismaService } from '../../../infra/prisma/prisma.service';

/**
 * Cached postal-code row. Mirrors the Prisma model 1:1; renamed
 * wire fields match the schema's column aliases.
 */
export interface PostalCodeRow {
  readonly code: string;
  readonly countryCode: string;
  readonly colonia: string;
  readonly municipality: string;
  readonly state: string;
}

function toRow(
  row: Pick<
    PrismaPostalCode,
    'code' | 'countryCode' | 'colonia' | 'municipality' | 'state'
  >,
): PostalCodeRow {
  return {
    code: row.code,
    countryCode: row.countryCode,
    colonia: row.colonia,
    municipality: row.municipality,
    state: row.state,
  };
}

const POSTAL_CODE_SELECT = {
  code: true,
  countryCode: true,
  colonia: true,
  municipality: true,
  state: true,
} as const satisfies Prisma.PostalCodeSelect;

@Injectable()
export class PostalCodeRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Return every cached row for the `(code, countryCode)` pair,
   * ordered by `colonia` for a stable UI picker. One code in MX
   * routinely spans several colonias — the service collapses the
   * result into a single {@link PostalCodeExpansion} payload.
   */
  async findByCode(
    code: string,
    countryCode: string,
  ): Promise<readonly PostalCodeRow[]> {
    const rows = await this.prisma.postalCode.findMany({
      where: { code, countryCode },
      select: POSTAL_CODE_SELECT,
      orderBy: { colonia: 'asc' },
    });
    return rows.map(toRow);
  }
}
