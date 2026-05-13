/**
 * `MarginPolicyRepository` — Prisma wrapper over the
 * `margin_policy` table (task 19.1).
 *
 * Design refs:
 *   - §3.3 — carrier-level margin policies are the fallback the
 *     resolver uses when no user / group / account override
 *     matches.
 *   - §1.18 — numeric columns round-trip as decimal strings so
 *     the service can wrap them into `Money` without float drift.
 *
 * Requirement refs:
 *   - 15.6 — `PERCENT` / `FLAT` / `TIERED` formula support.
 *   - 9.7 — writes trigger cache invalidation through the
 *     `RateCacheService` at the service layer (not here).
 *
 * The repository is pure data access; policy (validation, audit,
 * transactional outbox) lives in the service layer.
 */

import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type MarginPolicy as PrismaMarginPolicy,
  type MarginPolicyKind as PrismaMarginPolicyKind,
} from '@prisma/client';

import { PrismaService } from '../../../infra/prisma/prisma.service';

import type { MarginPolicyKind } from '../domain/margin-policy-types';
import type { TierRowShape } from '../domain/rate-override-types';

type TxClient = Pick<Prisma.TransactionClient, 'marginPolicy'>;

const MARGIN_POLICY_SELECT = {
  id: true,
  carrierCatalogId: true,
  kind: true,
  percent: true,
  flatAmount: true,
  flatCurrency: true,
  tiers: true,
  validFrom: true,
  validTo: true,
  active: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.MarginPolicySelect;

/**
 * Domain row returned by the repository. The `percent` and
 * `flatAmount` columns are decimal strings (`Decimal.toString()`)
 * so the service can feed them straight into the `Money`
 * constructors without reading through Prisma's `Decimal` type.
 */
export interface MarginPolicyRow {
  readonly id: string;
  readonly carrierCatalogId: string;
  readonly kind: MarginPolicyKind;
  readonly percent: string | null;
  readonly flatAmount: string | null;
  readonly flatCurrency: string | null;
  readonly tiers: readonly TierRowShape[] | null;
  readonly validFrom: Date;
  readonly validTo: Date | null;
  readonly active: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CreateMarginPolicyInput {
  readonly carrierCatalogId: string;
  readonly kind: MarginPolicyKind;
  readonly percent: string | null;
  readonly flatAmount: string | null;
  readonly flatCurrency: string | null;
  readonly tiers: readonly TierRowShape[] | null;
  readonly validFrom: Date;
  readonly validTo: Date | null;
  readonly active: boolean;
}

export interface UpdateMarginPolicyPatch {
  readonly kind?: MarginPolicyKind;
  readonly percent?: string | null;
  readonly flatAmount?: string | null;
  readonly flatCurrency?: string | null;
  readonly tiers?: readonly TierRowShape[] | null;
  readonly validFrom?: Date;
  readonly validTo?: Date | null;
  readonly active?: boolean;
}

function toRow(
  r: Pick<PrismaMarginPolicy, keyof typeof MARGIN_POLICY_SELECT>,
): MarginPolicyRow {
  return {
    id: r.id,
    carrierCatalogId: r.carrierCatalogId,
    kind: r.kind as MarginPolicyKind,
    percent: r.percent === null ? null : r.percent.toString(),
    flatAmount: r.flatAmount === null ? null : r.flatAmount.toString(),
    flatCurrency: r.flatCurrency,
    tiers: parseTiers(r.tiers),
    validFrom: r.validFrom,
    validTo: r.validTo,
    active: r.active,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

/**
 * Parse the `tiers` JSONB column into `TierRowShape[]`. The
 * service validates shape at write time, so this helper is the
 * defense-in-depth safety net that narrows `JsonValue` to the
 * expected array-of-records without throwing on a misshaped row.
 */
function parseTiers(value: Prisma.JsonValue | null): readonly TierRowShape[] | null {
  if (value === null) return null;
  if (!Array.isArray(value)) return null;
  const out: TierRowShape[] = [];
  for (const entry of value) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry))
      continue;
    const rec = entry as Record<string, unknown>;
    const weightMaxKg = rec['weightMaxKg'];
    const amount = rec['amount'];
    const currency = rec['currency'];
    if (
      typeof weightMaxKg !== 'number' ||
      typeof amount !== 'string' ||
      typeof currency !== 'string'
    ) {
      continue;
    }
    out.push({ weightMaxKg, amount, currency });
  }
  return Object.freeze(out);
}

function toPrismaKind(kind: MarginPolicyKind): PrismaMarginPolicyKind {
  return kind as PrismaMarginPolicyKind;
}

function serializeTiers(
  tiers: readonly TierRowShape[] | null,
): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  if (tiers === null) return Prisma.JsonNull;
  return tiers.map((t) => ({
    weightMaxKg: t.weightMaxKg,
    amount: t.amount,
    currency: t.currency,
  }));
}

@Injectable()
export class MarginPolicyRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(
    id: string,
    tx?: Prisma.TransactionClient,
  ): Promise<MarginPolicyRow | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.marginPolicy.findUnique({
      where: { id },
      select: MARGIN_POLICY_SELECT,
    });
    return row === null ? null : toRow(row);
  }

  async listByCarrier(
    carrierCatalogId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<readonly MarginPolicyRow[]> {
    const client = (tx ?? this.prisma) as TxClient;
    const rows = await client.marginPolicy.findMany({
      where: { carrierCatalogId },
      orderBy: [{ active: 'desc' }, { validFrom: 'desc' }],
      select: MARGIN_POLICY_SELECT,
    });
    return rows.map(toRow);
  }

  /**
   * Return the currently-active policy for the carrier — the one
   * whose validity window contains `at` and whose `active` flag is
   * set. Used by the resolver when walking overrides has produced
   * no match.
   */
  async findActiveAt(
    carrierCatalogId: string,
    at: Date,
    tx?: Prisma.TransactionClient,
  ): Promise<MarginPolicyRow | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.marginPolicy.findFirst({
      where: {
        carrierCatalogId,
        active: true,
        validFrom: { lte: at },
        OR: [{ validTo: null }, { validTo: { gt: at } }],
      },
      orderBy: [{ validFrom: 'desc' }],
      select: MARGIN_POLICY_SELECT,
    });
    return row === null ? null : toRow(row);
  }

  async create(
    input: CreateMarginPolicyInput,
    tx?: Prisma.TransactionClient,
  ): Promise<MarginPolicyRow> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.marginPolicy.create({
      data: {
        carrierCatalogId: input.carrierCatalogId,
        kind: toPrismaKind(input.kind),
        percent: input.percent,
        flatAmount: input.flatAmount,
        flatCurrency: input.flatCurrency,
        tiers: serializeTiers(input.tiers),
        validFrom: input.validFrom,
        validTo: input.validTo,
        active: input.active,
      },
      select: MARGIN_POLICY_SELECT,
    });
    return toRow(row);
  }

  async update(
    id: string,
    patch: UpdateMarginPolicyPatch,
    tx?: Prisma.TransactionClient,
  ): Promise<MarginPolicyRow> {
    const client = (tx ?? this.prisma) as TxClient;
    const data: Prisma.MarginPolicyUpdateInput = {};
    if (patch.kind !== undefined) data.kind = toPrismaKind(patch.kind);
    if (patch.percent !== undefined) data.percent = patch.percent;
    if (patch.flatAmount !== undefined) data.flatAmount = patch.flatAmount;
    if (patch.flatCurrency !== undefined)
      data.flatCurrency = patch.flatCurrency;
    if (patch.tiers !== undefined) data.tiers = serializeTiers(patch.tiers);
    if (patch.validFrom !== undefined) data.validFrom = patch.validFrom;
    if (patch.validTo !== undefined) data.validTo = patch.validTo;
    if (patch.active !== undefined) data.active = patch.active;

    const row = await client.marginPolicy.update({
      where: { id },
      data,
      select: MARGIN_POLICY_SELECT,
    });
    return toRow(row);
  }

  async delete(id: string, tx?: Prisma.TransactionClient): Promise<void> {
    const client = (tx ?? this.prisma) as TxClient;
    await client.marginPolicy.delete({ where: { id } });
  }
}
