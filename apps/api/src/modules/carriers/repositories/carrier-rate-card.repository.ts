/**
 * `CarrierRateCardRepository` — Prisma wrapper over the
 * `carrier_rate_card` table (task 18.7).
 *
 * Design refs:
 *   - §2.1 — rate cards have a validity window (`validFrom` /
 *     `validTo`); the repository supports overlap detection so the
 *     service can refuse conflicting uploads.
 *   - §3.3 — the rate card is the unit the manual adapter reads;
 *     multi-card tenants pick the card active at quote time.
 *
 * Requirement refs:
 *   - 15.1 — rate cards are CRUDable by the backoffice.
 *   - 15.2 / 15.3 — validity-range overlap detection; point-in-time
 *     lookup (`findActiveAt`).
 */

import { Injectable } from '@nestjs/common';
import { Prisma, type CarrierRateCard as PrismaCarrierRateCard } from '@prisma/client';

import { PrismaService } from '../../../infra/prisma/prisma.service';

import type {
  CarrierRateCardRow,
  CarrierRateCardUpsertInput,
} from '../domain/carrier-catalog-types';

type TxClient = Pick<Prisma.TransactionClient, 'carrierRateCard'>;

const RATE_CARD_SELECT = {
  id: true,
  carrierCatalogId: true,
  name: true,
  currency: true,
  validFrom: true,
  validTo: true,
  active: true,
  createdAt: true,
} as const satisfies Prisma.CarrierRateCardSelect;

function toRow(
  r: Pick<PrismaCarrierRateCard, keyof typeof RATE_CARD_SELECT>,
): CarrierRateCardRow {
  return {
    id: r.id,
    carrierCatalogId: r.carrierCatalogId,
    name: r.name,
    currency: r.currency,
    validFrom: r.validFrom,
    validTo: r.validTo,
    active: r.active,
    createdAt: r.createdAt,
  };
}

@Injectable()
export class CarrierRateCardRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierRateCardRow | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.carrierRateCard.findUnique({
      where: { id },
      select: RATE_CARD_SELECT,
    });
    return row === null ? null : toRow(row);
  }

  async listByCarrier(
    carrierCatalogId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<readonly CarrierRateCardRow[]> {
    const client = (tx ?? this.prisma) as TxClient;
    const rows = await client.carrierRateCard.findMany({
      where: { carrierCatalogId },
      orderBy: [{ active: 'desc' }, { validFrom: 'desc' }],
      select: RATE_CARD_SELECT,
    });
    return rows.map(toRow);
  }

  /**
   * Return the rate card that is active and whose validity window
   * contains `at`. Active = `active: true` AND
   * `validFrom <= at AND (validTo IS NULL OR at < validTo)`.
   */
  async findActiveAt(
    carrierCatalogId: string,
    at: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierRateCardRow | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.carrierRateCard.findFirst({
      where: {
        carrierCatalogId,
        active: true,
        validFrom: { lte: at },
        OR: [{ validTo: null }, { validTo: { gt: at } }],
      },
      orderBy: [{ validFrom: 'desc' }],
      select: RATE_CARD_SELECT,
    });
    return row === null ? null : toRow(row);
  }

  /**
   * Detect overlap with the proposed window.
   *
   * Two windows `[a, b)` and `[c, d)` overlap iff `a < d` and `c < b`.
   * With nullable upper bounds we treat `null` as `+∞`. Returns every
   * active card whose window overlaps the proposed one — the caller
   * decides whether to reject the upsert or flip the existing card's
   * `validTo`.
   */
  async findOverlapping(
    carrierCatalogId: string,
    validFrom: Date,
    validTo: Date | null,
    excludeId: string | null,
    tx?: Prisma.TransactionClient,
  ): Promise<readonly CarrierRateCardRow[]> {
    const client = (tx ?? this.prisma) as TxClient;
    const where: Prisma.CarrierRateCardWhereInput = {
      carrierCatalogId,
      active: true,
      // existing.validFrom < proposed.validTo   (when both are finite)
      ...(validTo !== null
        ? { validFrom: { lt: validTo } }
        : {}),
      // proposed.validFrom < existing.validTo   (nullable)
      OR: [{ validTo: null }, { validTo: { gt: validFrom } }],
    };
    if (excludeId !== null) where.NOT = { id: excludeId };
    const rows = await client.carrierRateCard.findMany({
      where,
      orderBy: [{ validFrom: 'asc' }],
      select: RATE_CARD_SELECT,
    });
    return rows.map(toRow);
  }

  async create(
    input: CarrierRateCardUpsertInput,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierRateCardRow> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.carrierRateCard.create({
      data: {
        carrierCatalogId: input.carrierCatalogId,
        name: input.name,
        currency: input.currency,
        validFrom: input.validFrom,
        validTo: input.validTo ?? null,
        active: input.active ?? true,
      },
      select: RATE_CARD_SELECT,
    });
    return toRow(row);
  }

  async setActive(
    id: string,
    active: boolean,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierRateCardRow> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.carrierRateCard.update({
      where: { id },
      data: { active },
      select: RATE_CARD_SELECT,
    });
    return toRow(row);
  }

  async delete(id: string, tx?: Prisma.TransactionClient): Promise<void> {
    const client = (tx ?? this.prisma) as TxClient;
    await client.carrierRateCard.delete({ where: { id } });
  }
}
