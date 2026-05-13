/**
 * `CarrierRateRowRepository` — Prisma wrapper over the
 * `carrier_rate_row` table (task 18.7).
 *
 * Design refs:
 *   - §3.3 — the manual-rate adapter reads rows through this
 *     repository; the API-carrier quoting fan-out does not touch it.
 *   - §2.1 — rows are keyed on `(rateCardId, from, to, weight)` with
 *     a compound index so the lookup stays a single index seek.
 *
 * Requirement refs:
 *   - 15.1 / 15.2 / 15.3 — rate rows are CRUDable and support
 *     point-in-time lookup at quote time.
 */

import { Injectable } from '@nestjs/common';
import { Prisma, type CarrierRateRow as PrismaCarrierRateRow } from '@prisma/client';

import { PrismaService } from '../../../infra/prisma/prisma.service';

import type {
  CarrierRateRowEntry,
  CarrierRateRowInsertInput,
  RateRowLookupFilter,
} from '../domain/carrier-catalog-types';

type TxClient = Pick<Prisma.TransactionClient, 'carrierRateRow'>;

const RATE_ROW_SELECT = {
  id: true,
  rateCardId: true,
  fromCountry: true,
  fromZone: true,
  toCountry: true,
  toZone: true,
  weightMin: true,
  weightMax: true,
  price: true,
  minCharge: true,
  createdAt: true,
} as const satisfies Prisma.CarrierRateRowSelect;

function toEntry(
  r: Pick<PrismaCarrierRateRow, keyof typeof RATE_ROW_SELECT>,
): CarrierRateRowEntry {
  return {
    id: r.id,
    rateCardId: r.rateCardId,
    fromCountry: r.fromCountry,
    fromZone: r.fromZone,
    toCountry: r.toCountry,
    toZone: r.toZone,
    weightMin: r.weightMin.toString(),
    weightMax: r.weightMax.toString(),
    price: r.price.toString(),
    minCharge: r.minCharge === null ? null : r.minCharge.toString(),
    createdAt: r.createdAt,
  };
}

@Injectable()
export class CarrierRateRowRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listByRateCard(
    rateCardId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<readonly CarrierRateRowEntry[]> {
    const client = (tx ?? this.prisma) as TxClient;
    const rows = await client.carrierRateRow.findMany({
      where: { rateCardId },
      orderBy: [
        { fromCountry: 'asc' },
        { fromZone: 'asc' },
        { toCountry: 'asc' },
        { toZone: 'asc' },
        { weightMin: 'asc' },
      ],
      select: RATE_ROW_SELECT,
    });
    return rows.map(toEntry);
  }

  /**
   * Locate the single rate row that matches the requested lane +
   * weight. Returns `null` when no row covers the weight bracket —
   * the caller translates that to "no quote available for this
   * lane".
   */
  async findMatching(
    filter: RateRowLookupFilter,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierRateRowEntry | null> {
    const client = (tx ?? this.prisma) as TxClient;
    // Prisma stores `Decimal` as arbitrary precision; `number` is the
    // safest wire type for the lookup (our weight brackets stay well
    // inside the IEEE-754 safe range for kilograms).
    const row = await client.carrierRateRow.findFirst({
      where: {
        rateCardId: filter.rateCardId,
        fromCountry: filter.fromCountry,
        fromZone: filter.fromZone,
        toCountry: filter.toCountry,
        toZone: filter.toZone,
        weightMin: { lte: filter.weightKg },
        weightMax: { gte: filter.weightKg },
      },
      orderBy: [{ weightMin: 'asc' }],
      select: RATE_ROW_SELECT,
    });
    return row === null ? null : toEntry(row);
  }

  async create(
    input: CarrierRateRowInsertInput,
    tx?: Prisma.TransactionClient,
  ): Promise<CarrierRateRowEntry> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.carrierRateRow.create({
      data: {
        rateCardId: input.rateCardId,
        fromCountry: input.fromCountry,
        fromZone: input.fromZone,
        toCountry: input.toCountry,
        toZone: input.toZone,
        weightMin: input.weightMin,
        weightMax: input.weightMax,
        price: input.price,
        minCharge: input.minCharge ?? null,
      },
      select: RATE_ROW_SELECT,
    });
    return toEntry(row);
  }

  async createMany(
    inputs: readonly CarrierRateRowInsertInput[],
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    if (inputs.length === 0) return 0;
    const client = (tx ?? this.prisma) as TxClient;
    const result = await client.carrierRateRow.createMany({
      data: inputs.map((i) => ({
        rateCardId: i.rateCardId,
        fromCountry: i.fromCountry,
        fromZone: i.fromZone,
        toCountry: i.toCountry,
        toZone: i.toZone,
        weightMin: i.weightMin,
        weightMax: i.weightMax,
        price: i.price,
        minCharge: i.minCharge ?? null,
      })),
      skipDuplicates: false,
    });
    return result.count;
  }

  async deleteByRateCard(
    rateCardId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    const client = (tx ?? this.prisma) as TxClient;
    const result = await client.carrierRateRow.deleteMany({
      where: { rateCardId },
    });
    return result.count;
  }
}
