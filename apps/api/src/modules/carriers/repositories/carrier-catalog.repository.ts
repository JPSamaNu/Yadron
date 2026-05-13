/**
 * `CarrierCatalogRepository` — Prisma wrapper over the
 * `carrier_catalog` table (task 18.6).
 *
 * Design refs:
 *   - §3.3 — the catalog is the persistent record of every
 *     paquetería the platform knows about; the in-memory
 *     {@link CarrierRegistry} is the runtime dispatch table that
 *     reads from here.
 *
 * Requirement refs:
 *   - 7.1 / 7.4 — MVP ships the `yadron-internal` seed; the
 *     service and repository support CRUD so the backoffice can
 *     add more rows without a migration.
 *   - 8.1 / 15.1 — `findEligible(fromCountry, toCountry)` powers
 *     the quoting fan-out decision.
 *
 * The repository is pure data access; policy (adapter binding,
 * validation, audit) lives in {@link CarrierCatalogService}.
 */

import { Injectable } from '@nestjs/common';
import { Prisma, type CarrierCatalog as PrismaCarrierCatalog } from '@prisma/client';

import { PrismaService } from '../../../infra/prisma/prisma.service';

import type {
  CarrierCatalogEntry,
  CarrierCatalogUpsertInput,
} from '../domain/carrier-catalog-types';

type TxClient = Pick<Prisma.TransactionClient, 'carrierCatalog'>;

const CARRIER_CATALOG_SELECT = {
  id: true,
  carrierCode: true,
  displayName: true,
  countryCodes: true,
  capabilities: true,
  active: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.CarrierCatalogSelect;

function toEntry(
  row: Pick<PrismaCarrierCatalog, keyof typeof CARRIER_CATALOG_SELECT>,
): CarrierCatalogEntry {
  return {
    id: row.id,
    carrierCode: row.carrierCode,
    displayName: row.displayName,
    countryCodes: Object.freeze([...row.countryCodes]),
    capabilities: Object.freeze([...row.capabilities]),
    active: row.active,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class CarrierCatalogRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    tx?: Prisma.TransactionClient,
  ): Promise<readonly CarrierCatalogEntry[]> {
    const client = (tx ?? this.prisma) as TxClient;
    const rows = await client.carrierCatalog.findMany({
      select: CARRIER_CATALOG_SELECT,
      orderBy: [{ active: 'desc' }, { carrierCode: 'asc' }],
    });
    return rows.map(toEntry);
  }

  async findById(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierCatalogEntry | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.carrierCatalog.findUnique({
      where: { id },
      select: CARRIER_CATALOG_SELECT,
    });
    return row === null ? null : toEntry(row);
  }

  async findByCode(
    carrierCode: string,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierCatalogEntry | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.carrierCatalog.findUnique({
      where: { carrierCode },
      select: CARRIER_CATALOG_SELECT,
    });
    return row === null ? null : toEntry(row);
  }

  /**
   * Every active catalog row that advertises both `fromCountry` and
   * `toCountry` in its `countryCodes` list. Used by the quoting
   * orchestrator to decide which adapters to fan out to.
   */
  async findEligible(
    fromCountry: string,
    toCountry: string,
    tx?: Prisma.TransactionClient,
  ): Promise<readonly CarrierCatalogEntry[]> {
    const client = (tx ?? this.prisma) as TxClient;
    const rows = await client.carrierCatalog.findMany({
      where: {
        active: true,
        countryCodes: { hasEvery: [fromCountry, toCountry] },
      },
      select: CARRIER_CATALOG_SELECT,
      orderBy: { carrierCode: 'asc' },
    });
    return rows.map(toEntry);
  }

  async upsertByCode(
    input: CarrierCatalogUpsertInput,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierCatalogEntry> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.carrierCatalog.upsert({
      where: { carrierCode: input.carrierCode },
      create: {
        carrierCode: input.carrierCode,
        displayName: input.displayName,
        countryCodes: [...input.countryCodes],
        capabilities: [...input.capabilities],
        active: input.active ?? true,
      },
      update: {
        displayName: input.displayName,
        countryCodes: { set: [...input.countryCodes] },
        capabilities: { set: [...input.capabilities] },
        ...(input.active !== undefined ? { active: input.active } : {}),
      },
      select: CARRIER_CATALOG_SELECT,
    });
    return toEntry(row);
  }

  async setActive(
    id: string,
    active: boolean,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierCatalogEntry> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.carrierCatalog.update({
      where: { id },
      data: { active },
      select: CARRIER_CATALOG_SELECT,
    });
    return toEntry(row);
  }

  async delete(id: string, tx?: Prisma.TransactionClient): Promise<void> {
    const client = (tx ?? this.prisma) as TxClient;
    await client.carrierCatalog.delete({ where: { id } });
  }
}
