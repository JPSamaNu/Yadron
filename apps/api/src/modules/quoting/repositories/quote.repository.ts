/**
 * `QuoteRepository` — Prisma wrapper over the `quote` +
 * `quote_option` tables (task 20.4).
 *
 * Design refs:
 *   - §3.3 — persistence surface for the quoting orchestrator.
 *     Services own policy (expiry stamping, audit, translation to
 *     `Money`); the repository is pure data access.
 *   - §1.8 — tenant-scoped reads go through
 *     {@link TenantScope.buildWhereFragment}. The `OWN` scope on
 *     `shipment.quote.create` narrows reads to the requesting user's
 *     own rows; `ACCOUNT` / `SUBTREE` scopes widen as configured.
 *
 * Requirement refs:
 *   - 8.1 — input snapshots are captured on the parent row so a
 *     later GET returns the exact lane the quote was asked for.
 *   - 8.5 / 8.6 — options stay queryable until expiry (purged by a
 *     future background job, out of scope for the MVP).
 *   - 5.8 / 5.9 — cross-tenant reads return `null` so existence
 *     never leaks.
 *
 * The repository never throws `NotFoundError`; that's a service-
 * layer concern. Returns are nullable + the service wraps.
 */

import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type Quote as PrismaQuote,
  type QuoteOption as PrismaQuoteOption,
  type QuoteStatus as PrismaQuoteStatus,
} from '@prisma/client';

import { Money } from '../../../core/money/money';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  TenantScope,
  type DataScopedPrincipal,
} from '../../permissions';
import type {
  NormalizedAddress,
  PackageSpec,
} from '../../carriers';
import type { EffectiveRateBasis } from '../../rates';

import type {
  Quote,
  QuoteOption,
  QuoteStatus,
} from '../domain/quote-types';

type TxClient = Pick<Prisma.TransactionClient, 'quote' | 'quoteOption'>;

const QUOTE_INCLUDE = {
  options: {
    orderBy: { createdAt: 'asc' } as const,
  },
} as const satisfies Prisma.QuoteInclude;

type QuoteWithOptions = PrismaQuote & { options: PrismaQuoteOption[] };

/**
 * Input shape for {@link QuoteRepository.create}. The service
 * layer computes `expiresAt`, resolves `status`, and maps every
 * `Money` value into its `(amount, currency)` decomposition before
 * calling.
 */
export interface CreateQuoteInput {
  readonly accountId: string;
  readonly userId: string;
  readonly from: NormalizedAddress;
  readonly to: NormalizedAddress;
  readonly packages: readonly PackageSpec[];
  readonly declaredValue: Money;
  readonly status: QuoteStatus;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly options: readonly CreateQuoteOptionInput[];
}

/** Shape accepted per carrier option. */
export interface CreateQuoteOptionInput {
  readonly carrierCode: string;
  readonly serviceCode: string;
  readonly serviceName: string;
  readonly baseRate: Money;
  readonly margin: Money;
  readonly finalPrice: Money;
  readonly effectiveRateBasis: EffectiveRateBasis;
  readonly estimatedTransitDaysMin: number;
  readonly estimatedTransitDaysMax: number;
  readonly meta: Readonly<Record<string, string>> | null;
}

@Injectable()
export class QuoteRepository {
  private readonly tenantScope = new TenantScope();

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Persist a `Quote` + every `QuoteOption` in one round-trip via
   * Prisma's nested `create`. Returns the full row with its
   * options included.
   */
  async create(
    input: CreateQuoteInput,
    tx?: Prisma.TransactionClient,
  ): Promise<Quote> {
    const client = (tx ?? this.prisma) as TxClient;
    const row = await client.quote.create({
      data: {
        accountId: input.accountId,
        userId: input.userId,
        fromAddress: toJsonValue(input.from),
        toAddress: toJsonValue(input.to),
        packages: toJsonValue(input.packages),
        declaredValueAmount: moneyToDecimalString(input.declaredValue),
        declaredValueCurrency: input.declaredValue.currency,
        status: toPrismaStatus(input.status),
        createdAt: input.createdAt,
        expiresAt: input.expiresAt,
        options: {
          create: input.options.map((o) => ({
            carrierCode: o.carrierCode,
            serviceCode: o.serviceCode,
            serviceName: o.serviceName,
            baseRateAmount: moneyToDecimalString(o.baseRate),
            baseRateCurrency: o.baseRate.currency,
            marginAmount: moneyToDecimalString(o.margin),
            finalPriceAmount: moneyToDecimalString(o.finalPrice),
            finalPriceCurrency: o.finalPrice.currency,
            effectiveRateBasis: o.effectiveRateBasis,
            estimatedTransitDaysMin: o.estimatedTransitDaysMin,
            estimatedTransitDaysMax: o.estimatedTransitDaysMax,
            meta: o.meta === null ? Prisma.JsonNull : (o.meta as Prisma.InputJsonValue),
          })),
        },
      },
      include: QUOTE_INCLUDE,
    });
    return toDomain(row);
  }

  /**
   * Fetch a single quote by id, tenant-scoped to the caller's
   * resolved {@link DataScope}. Returns `null` when the id does
   * not exist or lives outside the caller's scope.
   *
   * Uses `findFirst` with an account / user filter instead of
   * `findUnique` so the scope predicate is applied at the
   * database layer — a `findUnique` followed by an in-memory
   * scope check would leak existence on the timing side channel.
   */
  async findById(
    id: string,
    principal: DataScopedPrincipal,
    tx?: Prisma.TransactionClient,
  ): Promise<Quote | null> {
    const client = (tx ?? this.prisma) as TxClient;
    const frag = this.tenantScope.buildWhereFragment(principal);

    const where: Prisma.QuoteWhereInput = { id };
    if (principal.dataScope === 'OWN') {
      // OWN narrows to the requesting user's own quotes — two
      // users in the same account cannot see each other's quote
      // history under OWN scope.
      where.userId = principal.userId;
      where.accountId = principal.accountId;
    } else if (frag.accountId !== undefined) {
      where.accountId = frag.accountId;
    } else if (frag.requiresSubtreeClause) {
      // SUBTREE scope: resolve the tenant subtree via raw SQL
      // since `account.path` is `Unsupported("ltree")`. Keep the
      // shape simple: first find the subtree account ids, then
      // filter the quote by accountId.
      const anchorLabel = principal.tenantRootId.replace(/-/g, '_');
      const rows = await this.prisma.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "account"
        WHERE "path" <@ text2ltree(${anchorLabel})
      `;
      const accountIds = rows.map((r) => r.id);
      if (accountIds.length === 0) return null;
      where.accountId = { in: accountIds };
    }
    // GLOBAL scope: no additional filter beyond the id.

    const row = await client.quote.findFirst({
      where,
      include: QUOTE_INCLUDE,
    });
    return row === null ? null : toDomain(row);
  }

  /**
   * Update a quote's lifecycle status. Used by the expiry helper
   * to flip `READY` rows to `EXPIRED` lazily on the next read
   * that crosses the boundary (requirement 8.7).
   */
  async updateStatus(
    id: string,
    status: QuoteStatus,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = (tx ?? this.prisma) as TxClient;
    await client.quote.update({
      where: { id },
      data: { status: toPrismaStatus(status) },
      select: { id: true },
    });
  }
}

// ---- Internal helpers ---------------------------------------------------

function toDomain(row: QuoteWithOptions): Quote {
  const declared = Money.of(
    parseDecimalToMinor(row.declaredValueAmount.toString(), 2),
    row.declaredValueCurrency,
    2,
  );
  return {
    id: row.id,
    accountId: row.accountId,
    userId: row.userId,
    from: row.fromAddress as unknown as NormalizedAddress,
    to: row.toAddress as unknown as NormalizedAddress,
    packages: row.packages as unknown as readonly PackageSpec[],
    declaredValue: declared,
    status: row.status as QuoteStatus,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    options: row.options.map(toDomainOption),
  };
}

function toDomainOption(row: PrismaQuoteOption): QuoteOption {
  const baseRate = Money.of(
    parseDecimalToMinor(row.baseRateAmount.toString(), 2),
    row.baseRateCurrency,
    2,
  );
  const margin = Money.of(
    parseDecimalToMinor(row.marginAmount.toString(), 2),
    row.baseRateCurrency,
    2,
  );
  const finalPrice = Money.of(
    parseDecimalToMinor(row.finalPriceAmount.toString(), 2),
    row.finalPriceCurrency,
    2,
  );
  const rawMeta = row.meta as unknown;
  const meta =
    rawMeta !== null && typeof rawMeta === 'object'
      ? (rawMeta as Readonly<Record<string, string>>)
      : null;
  return {
    id: row.id,
    quoteId: row.quoteId,
    carrierCode: row.carrierCode,
    serviceCode: row.serviceCode,
    serviceName: row.serviceName,
    baseRate,
    margin,
    finalPrice,
    effectiveRateBasis: row.effectiveRateBasis as EffectiveRateBasis,
    estimatedTransitDaysMin: row.estimatedTransitDaysMin,
    estimatedTransitDaysMax: row.estimatedTransitDaysMax,
    meta,
    createdAt: row.createdAt,
  };
}

/** `Money` → `Decimal(14, 4)` string. Scale 2 throughout the MVP. */
function moneyToDecimalString(money: Money): string {
  return money.toJSON().amount;
}

function toPrismaStatus(status: QuoteStatus): PrismaQuoteStatus {
  return status as PrismaQuoteStatus;
}

function toJsonValue<T>(value: T): Prisma.InputJsonValue {
  // Prisma's `InputJsonValue` rejects `undefined` fields under
  // `exactOptionalPropertyTypes`. Round-tripping through
  // JSON.parse/stringify drops every `undefined` so the payload
  // lands in PG exactly once.
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

/**
 * Parse a decimal string (`"100.00"`, `"-12.3"`) into a `bigint`
 * of minor units at the given `scale`. Scale 2 matches MXN/USD;
 * the callers pin it today.
 */
function parseDecimalToMinor(raw: string, scale: number): bigint {
  const trimmed = raw.trim();
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!match) {
    throw new TypeError(`Cannot parse decimal "${raw}" to minor units.`);
  }
  const sign = match[1] === '-' ? -1n : 1n;
  const whole = match[2] ?? '0';
  const fraction = (match[3] ?? '').slice(0, scale).padEnd(scale, '0');
  const joined = `${whole}${fraction}`.replace(/^0+(?=\d)/, '');
  const magnitude = BigInt(joined === '' ? '0' : joined);
  return sign * magnitude;
}
