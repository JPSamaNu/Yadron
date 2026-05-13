/**
 * `QuoteOptionLookupAdapter` — the shipments module's concrete
 * implementation of {@link IQuoteOptionLookup} (task 21.3).
 *
 * Design refs:
 *   - §1.8 — the shipments module reaches the persisted
 *     `QuoteOption` row through a port, not through the quoting
 *     module's internal repository. Cross-module direct imports
 *     are lint errors.
 *   - §3.3 — the purchase flow loads a `QuoteOption`, verifies it
 *     has not expired or been materialised, and stamps the
 *     carrier + cost context onto the persisted shipment.
 *
 * Requirement refs:
 *   - 10.2 — a purchase attempt against a materialised or expired
 *     option fails deterministically; the service layer throws
 *     {@link QuoteExpiredError} on expiry and a scoped "already
 *     materialised" error when the unique `shipment.quote_option_id`
 *     index rejects a second insert.
 *   - 8.7 — the option's `quote.createdAt + 15 min` expiry boundary
 *     lives on the parent `Quote`; this adapter joins on it so the
 *     shipments module sees the canonical `expiresAt`.
 *
 * The adapter is intentionally thin: it reads one `quote_option`
 * row + the parent `quote` scope to populate `QuoteOptionSnapshot`.
 * Materialisation tracking is delegated to the DB — the unique
 * constraint on `shipment.quote_option_id` guarantees Property 13
 * without a separate `materializedShipmentId` column.
 */

import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { Money } from '../../../core/money/money';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import type {
  NormalizedAddress,
  PackageSpec,
} from '../../carriers';

import type {
  IQuoteOptionLookup,
  QuoteOptionSnapshot,
} from '../domain/quote-lookup.port';

@Injectable()
export class QuoteOptionLookupAdapter implements IQuoteOptionLookup {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<QuoteOptionSnapshot | null> {
    const row = await this.prisma.quoteOption.findUnique({
      where: { id },
      include: {
        quote: {
          select: {
            id: true,
            accountId: true,
            userId: true,
            fromAddress: true,
            toAddress: true,
            packages: true,
            declaredValueAmount: true,
            declaredValueCurrency: true,
            expiresAt: true,
          },
        },
      },
    });
    if (row === null) return null;

    // Look up any existing shipment keyed on this option id —
    // `shipment.quote_option_id` is `@unique` so at most one row
    // can match. The DB backs Property 13, but we still surface
    // the result so the service can distinguish "already
    // materialised" from "still open".
    const materialised = await this.prisma.shipment.findUnique({
      where: { quoteOptionId: id },
      select: { id: true },
    });

    const declaredValue = Money.of(
      decimalToMinor(row.quote.declaredValueAmount.toString(), 2),
      row.quote.declaredValueCurrency,
      2,
    );
    const cost = Money.of(
      decimalToMinor(row.finalPriceAmount.toString(), 2),
      row.finalPriceCurrency,
      2,
    );

    return {
      id: row.id,
      accountId: row.quote.accountId,
      userId: row.quote.userId,
      carrierCode: row.carrierCode,
      // The QuoteOption row does not persist the catalog id (it
      // persists the `carrierCode`); callers that need the
      // catalog row resolve it from `CarrierCatalogService` at
      // purchase time. The port shape keeps a single required
      // field here so we expose the code twice until task 21.3's
      // service flow binds both.
      carrierCatalogId: '',
      serviceCode: row.serviceCode,
      cost,
      declaredValue,
      from: row.quote.fromAddress as unknown as NormalizedAddress,
      to: row.quote.toAddress as unknown as NormalizedAddress,
      packages: row.quote.packages as unknown as readonly PackageSpec[],
      expiresAt: row.quote.expiresAt,
      materializedShipmentId: materialised?.id ?? null,
    };
  }

  /**
   * No-op under the current schema: materialisation is tracked by
   * the unique `shipment.quote_option_id` index. The method stays
   * on the port contract so Phase-3 schema changes (e.g. a
   * `quote_option.materialized_shipment_id` column) can move the
   * tracking without rippling through call sites.
   */
  async markMaterialized(
    _quoteOptionId: string,
    _shipmentId: string,
    _tx: Prisma.TransactionClient,
  ): Promise<void> {
    // no-op — DB unique index backs Property 13.
  }
}

/**
 * Translate a Prisma `Decimal#toString()` output into a `bigint` of
 * minor units. Kept local so this adapter has no dependency on the
 * shipment repository's internal helper.
 */
function decimalToMinor(value: string, scale: number): bigint {
  const trimmed = value.trim();
  const negative = trimmed.startsWith('-');
  const body = negative ? trimmed.slice(1) : trimmed;
  const [whole = '0', fraction = ''] = body.split('.');
  const truncated = fraction.slice(0, scale).padEnd(scale, '0');
  const digits = `${whole}${truncated}`.replace(/^0+(?=\d)/, '');
  const magnitude = BigInt(digits === '' ? '0' : digits);
  return negative ? -magnitude : magnitude;
}
