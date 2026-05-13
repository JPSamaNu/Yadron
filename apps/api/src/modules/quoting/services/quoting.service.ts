/**
 * `QuotingService` — the multi-carrier fanout orchestrator
 * (tasks 20.1 – 20.4).
 *
 * Design refs:
 *   - §3.3 — "fans out to every eligible `ICarrierAdapter.quote`
 *     in parallel using `Promise.allSettled`, enforces a 5-second
 *     hard timeout per carrier via `AbortController`, applies
 *     `RateResolverService.resolveEffectiveRate` to every returned
 *     option, and persists the result as a parent `Quote` + one
 *     `QuoteOption` row per option."
 *   - §3.5 — the persistence + audit write live in the same
 *     `$transaction`; a rollback takes the audit with it.
 *   - §1.18 — arithmetic stays in `Money`.
 *
 * Requirement refs:
 *   - 8.1 — input snapshot captured on the parent row.
 *   - 8.2 / 8.3 / 8.4 — fanout in parallel, per-carrier timeout,
 *     failed carriers excluded without failing the overall
 *     request.
 *   - 8.5 — `finalPrice = baseRate + margin` in a single currency
 *     (enforced by `applyMargin` inside the resolver).
 *   - 8.6 / 8.7 — `expiresAt = createdAt + QUOTE_EXPIRY_MINUTES`;
 *     rows stay queryable until the expiry helper flips status.
 *   - 9.1 — effective-rate resolution per option.
 *   - 22.1 / 24.1 — no unbounded waits.
 */

import { Injectable, Logger } from '@nestjs/common';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { Money } from '../../../core/money/money';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  totalWeightKg,
  type ICarrierAdapter,
  type QuoteInput,
} from '../../carriers';
import type { DataScopedPrincipal } from '../../permissions';
import { RateResolverService } from '../../rates';

import { toQuoteOptionInput } from '../domain/quote-aggregator';
import {
  fanoutQuote,
  QUOTE_FANOUT_TIMEOUT_MS,
  type AdapterFanoutResult,
} from '../domain/quote-fanout';
import {
  QuoteNoCarriersAvailableError,
  QuoteNotFoundError,
} from '../domain/errors';
import { QUOTE_EXPIRY_MINUTES } from '../domain/quote-types';
import type { Quote } from '../domain/quote-types';
import {
  QuoteRepository,
  type CreateQuoteOptionInput,
} from '../repositories/quote.repository';
import { EligibilityService, type EligibleCarrier } from './eligibility.service';

/**
 * Inputs the service needs beyond the carriers-module `QuoteInput`
 * — caller identity (for persistence, audit, rate resolution) and
 * an optional injection point for the per-carrier timeout (tests
 * pass 50ms so the suite stays fast).
 */
export interface QuoteRequest {
  readonly input: QuoteInput;
  readonly userId: string;
  readonly accountId: string;
  readonly tenantRootId: string;
  /** Override the default 5-second budget (tests). */
  readonly timeoutMs?: number;
}

/**
 * Shape returned by {@link QuotingService.quote}. The controller
 * layer maps `options` into wire JSON with `Money.toJSON()`.
 */
export interface QuoteResult {
  readonly quoteId: string;
  readonly quote: Quote;
}

@Injectable()
export class QuotingService {
  private readonly logger = new Logger(QuotingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibility: EligibilityService,
    private readonly rates: RateResolverService,
    private readonly repo: QuoteRepository,
    private readonly audit: AuditLoggerService,
  ) {}

  /**
   * Execute the multi-carrier fanout, resolve effective rates for
   * every successful option, and persist the result.
   *
   * Flow:
   *   1. Resolve eligible carriers for the `(fromCountry, toCountry)`
   *      lane. Empty → `QUOTE_NO_CARRIERS_AVAILABLE` (422).
   *   2. Fan out in parallel with a per-carrier timeout. Failed /
   *      timed-out carriers are logged and skipped.
   *   3. For every successful `CarrierQuote`, call
   *      `RateResolverService.resolveEffectiveRate` to produce the
   *      `EffectiveRate` that lands on the `QuoteOption`.
   *   4. Persist the parent `Quote` + every `QuoteOption` in one
   *      transaction + write a `quote.created` audit entry.
   *   5. Return `{ quoteId, quote }` — the controller renders the
   *      wire shape via `Money.toJSON()`.
   */
  async quote(request: QuoteRequest): Promise<QuoteResult> {
    const fromCountry = request.input.from.countryCode;
    const toCountry = request.input.to.countryCode;

    const eligible = await this.eligibility.findEligibleCarriers(
      fromCountry,
      toCountry,
    );
    if (eligible.length === 0) {
      throw new QuoteNoCarriersAvailableError(
        `No carriers cover the ${fromCountry} → ${toCountry} lane.`,
        { fromCountry, toCountry },
      );
    }

    const weightKg = totalWeightKg(request.input.packages);
    const timeoutMs = request.timeoutMs ?? QUOTE_FANOUT_TIMEOUT_MS;
    const adapters: readonly ICarrierAdapter[] = eligible.map(
      (e) => e.adapter,
    );

    const fanoutResults = await fanoutQuote({
      adapters,
      input: request.input,
      timeoutMs,
      logger: this.logger,
    });

    const options: CreateQuoteOptionInput[] = [];
    for (const result of fanoutResults) {
      if (result.kind !== 'fulfilled') {
        this.logAdapterFailure(result);
        continue;
      }
      for (const carrierQuote of result.quotes) {
        // Resolve per-option — different services on the same
        // carrier can hit different overrides (service_code-
        // targeted rows), so the resolver runs per carrier
        // quote, not once per carrier.
        const rate = await this.rates.resolveEffectiveRate({
          userId: request.userId,
          accountId: request.accountId,
          tenantRootId: request.tenantRootId,
          carrierCode: result.carrierCode,
          serviceCode: carrierQuote.serviceCode,
          baseRate: carrierQuote.cost,
          weightKg,
        });
        // Cross-carrier dedup: the `(quoteId, carrierCode,
        // serviceCode)` unique index backs the persistence-layer
        // collision. An adapter that accidentally returns two
        // options with the same service code would trip the
        // constraint at commit time; we dedup in memory so the
        // transaction succeeds with the last-writer-wins option.
        const existingIdx = options.findIndex(
          (o) =>
            o.carrierCode === result.carrierCode &&
            o.serviceCode === carrierQuote.serviceCode,
        );
        const row = toQuoteOptionInput(result.carrierCode, carrierQuote, rate);
        if (existingIdx >= 0) {
          options.splice(existingIdx, 1, row);
        } else {
          options.push(row);
        }
      }
    }

    const createdAt = new Date();
    const expiresAt = new Date(
      createdAt.getTime() + QUOTE_EXPIRY_MINUTES * 60 * 1_000,
    );

    const quote = await this.prisma.$transaction(async (tx) => {
      const persisted = await this.repo.create(
        {
          accountId: request.accountId,
          userId: request.userId,
          from: request.input.from,
          to: request.input.to,
          packages: request.input.packages,
          declaredValue: request.input.declaredValue,
          // `READY` even when `options.length === 0` — the lane was
          // eligible but no carrier returned a row (e.g. every
          // carrier had no rate for the weight bracket). The UI
          // surfaces an empty option list rather than forcing the
          // caller to re-quote; if every adapter produced no rows
          // the caller can explicitly re-quote knowing the lane
          // has eligibility but no priced options.
          status: 'READY',
          createdAt,
          expiresAt,
          options,
        },
        tx,
      );
      await this.audit.log(
        {
          action: 'quote.created',
          targetType: 'Quote',
          targetId: persisted.id,
          accountId: persisted.accountId,
          actorUserId: persisted.userId,
          after: this.snapshot(persisted, eligible),
        },
        tx,
      );
      return persisted;
    });

    return { quoteId: quote.id, quote };
  }

  /**
   * Fetch a persisted quote by id for the HTTP `GET /quotes/:id`
   * route. Tenant scope is enforced at the repository layer; a
   * miss surfaces as {@link QuoteNotFoundError} so the controller
   * layer stays declarative.
   */
  async findByIdOrThrow(
    id: string,
    principal: DataScopedPrincipal,
  ): Promise<Quote> {
    const row = await this.repo.findById(id, principal);
    if (row === null) {
      throw new QuoteNotFoundError(`Quote ${id} not found.`, {
        quoteId: id,
      });
    }
    return row;
  }

  // ---- Internal helpers -------------------------------------------------

  private logAdapterFailure(
    result: Extract<AdapterFanoutResult, { kind: 'rejected' }>,
  ): void {
    if (result.reason === 'timeout') {
      this.logger.warn(
        `Fanout: carrier "${result.carrierCode}" timed out; excluded from quote.`,
      );
      return;
    }
    this.logger.warn(
      `Fanout: carrier "${result.carrierCode}" threw; excluded from quote. ${
        result.error instanceof Error
          ? result.error.message
          : String(result.error)
      }`,
    );
  }

  /**
   * Build the audit snapshot for `quote.created`. Intentionally
   * compact — the full fanout transcript is verbose and would
   * bloat `audit_log` without adding accountability beyond the
   * structured option list the caller can reconstruct from the
   * persisted row.
   */
  private snapshot(
    quote: Quote,
    eligible: readonly EligibleCarrier[],
  ): Record<string, unknown> {
    return {
      id: quote.id,
      accountId: quote.accountId,
      userId: quote.userId,
      fromCountry: quote.from.countryCode,
      toCountry: quote.to.countryCode,
      packageCount: quote.packages.length,
      declaredValue: serializeMoney(quote.declaredValue),
      eligibleCarriers: eligible.map((e) => e.catalog.carrierCode),
      optionCount: quote.options.length,
      optionCarriers: quote.options.map((o) => ({
        carrierCode: o.carrierCode,
        serviceCode: o.serviceCode,
        finalPrice: serializeMoney(o.finalPrice),
        effectiveRateBasis: o.effectiveRateBasis,
      })),
      status: quote.status,
      createdAt: quote.createdAt.toISOString(),
      expiresAt: quote.expiresAt.toISOString(),
    };
  }
}

function serializeMoney(money: Money): {
  amount: string;
  currency: string;
  scale: number;
} {
  const json = money.toJSON();
  return { amount: json.amount, currency: json.currency, scale: json.scale };
}
