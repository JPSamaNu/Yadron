/**
 * `CarrierCatalogService` — orchestration surface for the
 * `carrier_catalog` table (task 18.6).
 *
 * Design refs:
 *   - §3.2 / §3.3 — the catalog is the persistent record of every
 *     paquetería the platform integrates with.
 *
 * Requirement refs:
 *   - 7.1 — uniform catalog surface for both API and manual
 *     carriers.
 *   - 8.1 / 15.1 — `findEligible(fromCountry, toCountry)` is what
 *     the quoting orchestrator fans out on.
 *
 * Policy lives here; the repository is pure data access.
 */

import { Injectable } from '@nestjs/common';

import type { Prisma } from '@prisma/client';

import type {
  CarrierCatalogEntry,
  CarrierCatalogUpsertInput,
} from '../domain/carrier-catalog-types';
import { CarrierCatalogRepository } from '../repositories/carrier-catalog.repository';

@Injectable()
export class CarrierCatalogService {
  constructor(private readonly repo: CarrierCatalogRepository) {}

  list(
    tx?: Prisma.TransactionClient,
  ): Promise<readonly CarrierCatalogEntry[]> {
    return this.repo.list(tx);
  }

  findById(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierCatalogEntry | null> {
    return this.repo.findById(id, tx);
  }

  findByCode(
    carrierCode: string,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierCatalogEntry | null> {
    return this.repo.findByCode(carrierCode, tx);
  }

  /**
   * Active carriers whose `countryCodes` cover both endpoints. The
   * quoting orchestrator calls this at the top of every fan-out.
   */
  findEligible(
    fromCountry: string,
    toCountry: string,
    tx?: Prisma.TransactionClient,
  ): Promise<readonly CarrierCatalogEntry[]> {
    const from = fromCountry.toUpperCase();
    const to = toCountry.toUpperCase();
    return this.repo.findEligible(from, to, tx);
  }

  /**
   * Upsert the catalog row for a `carrierCode`. Used by the seed
   * script + the backoffice CRUD endpoints; idempotent.
   */
  upsert(
    input: CarrierCatalogUpsertInput,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierCatalogEntry> {
    return this.repo.upsertByCode(input, tx);
  }

  setActive(
    id: string,
    active: boolean,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierCatalogEntry> {
    return this.repo.setActive(id, active, tx);
  }

  delete(id: string, tx?: Prisma.TransactionClient): Promise<void> {
    return this.repo.delete(id, tx);
  }
}
