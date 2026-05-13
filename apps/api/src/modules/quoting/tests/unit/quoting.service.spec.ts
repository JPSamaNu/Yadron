/**
 * Unit tests for {@link QuotingService} (tasks 20.1 – 20.4).
 *
 * Drives in-memory fakes for every dependency — eligibility,
 * resolver, repository, audit, Prisma `$transaction` — so the
 * fanout → resolve → persist → audit pipeline exercises without
 * booting a DB.
 *
 * Requirement refs:
 *   - 8.1 — eligibility-empty surfaces `QuoteNoCarriersAvailableError`.
 *   - 8.2 / 8.3 — multiple eligible carriers resolve in parallel;
 *     a failing carrier is excluded without failing the request.
 *   - 8.4 — a slow carrier is excluded via per-adapter timeout.
 *   - 8.5 — every persisted option carries
 *     `finalPrice = baseRate + margin` from the resolver.
 *   - 8.7 — `expiresAt = createdAt + 15 min` (server-side).
 *   - 9.1 — the persisted `effectiveRateBasis` matches the
 *     resolver's output.
 */

import { describe, expect, it, vi } from 'vitest';

import { Money } from '../../../../core/money/money';
import {
  type CarrierCatalogEntry,
  CarrierCapability,
  CarrierError,
  CarrierErrorCode,
  type CarrierQuote,
  type ICarrierAdapter,
  type QuoteInput,
} from '../../../carriers';
import type {
  EffectiveRate,
  EffectiveRateBasis,
} from '../../../rates';

import { QUOTE_EXPIRY_MINUTES } from '../../domain/quote-types';
import { QuoteNoCarriersAvailableError } from '../../domain/errors';
import { QuotingService } from '../../services/quoting.service';
import type { EligibilityService } from '../../services/eligibility.service';
import type {
  CreateQuoteInput,
  QuoteRepository,
} from '../../repositories/quote.repository';
import type { Quote } from '../../domain/quote-types';

// --- fixtures --------------------------------------------------------------

const BASE_INPUT: QuoteInput = {
  from: {
    countryCode: 'MX',
    postalCode: '11550',
    state: 'CDMX',
    municipality: 'Miguel Hidalgo',
  },
  to: {
    countryCode: 'MX',
    postalCode: '44100',
    state: 'JAL',
    municipality: 'Guadalajara',
  },
  packages: [{ weightKg: 2.5 }],
  declaredValue: Money.of(150_000n, 'MXN', 2), // 1_500.00
};

function catalogRow(code: string): CarrierCatalogEntry {
  return {
    id: `cat-${code}`,
    carrierCode: code,
    displayName: code,
    countryCodes: ['MX'],
    capabilities: ['QUOTE', 'PURCHASE_LABEL'],
    active: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function stubAdapter(
  carrierCode: string,
  behaviour: (input: QuoteInput, signal?: AbortSignal) => Promise<CarrierQuote[]>,
): ICarrierAdapter {
  return {
    carrierCode,
    capabilities: [CarrierCapability.QUOTE],
    quote: async (input: QuoteInput & { signal?: AbortSignal }) =>
      behaviour(input, input.signal),
    purchaseLabel: async () => {
      throw new Error('unused');
    },
    cancelLabel: async () => {
      // no-op
    },
    fetchTracking: async () => [],
    parseWebhook: async () => [],
  };
}

function carrierQuote(args: {
  serviceCode: string;
  amount: bigint;
  min?: number;
  max?: number;
  meta?: Record<string, string>;
}): CarrierQuote {
  return {
    serviceCode: args.serviceCode,
    serviceName: args.serviceCode,
    cost: Money.of(args.amount, 'MXN', 2),
    estimatedTransitDays: { min: args.min ?? 2, max: args.max ?? 5 },
    meta: args.meta ?? {},
  };
}

// --- fakes -----------------------------------------------------------------

class FakeEligibility {
  entries: Array<{ catalog: CarrierCatalogEntry; adapter: ICarrierAdapter }> = [];

  async findEligibleCarriers() {
    return this.entries;
  }
}

class FakeResolver {
  /** Maps `${carrier}|${service}` → margin factor in minor units. */
  marginByService = new Map<string, bigint>();
  basis: EffectiveRateBasis = 'POLICY_DEFAULT';

  async resolveEffectiveRate(input: {
    carrierCode: string;
    serviceCode: string | null;
    baseRate: Money;
    weightKg: number;
  }): Promise<EffectiveRate> {
    const key = `${input.carrierCode}|${input.serviceCode ?? ''}`;
    const marginAmount = this.marginByService.get(key) ?? 0n;
    const margin = Money.of(marginAmount, input.baseRate.currency, 2);
    return {
      basis: marginAmount === 0n ? 'ROLE' : this.basis,
      baseRate: input.baseRate,
      margin,
      finalPrice: input.baseRate.add(margin),
    };
  }
}

class FakeRepository {
  lastInput: CreateQuoteInput | null = null;
  nextId = 0;

  async create(input: CreateQuoteInput): Promise<Quote> {
    this.lastInput = input;
    const id = `quote-${++this.nextId}`;
    return {
      id,
      accountId: input.accountId,
      userId: input.userId,
      from: input.from,
      to: input.to,
      packages: input.packages,
      declaredValue: input.declaredValue,
      status: input.status,
      expiresAt: input.expiresAt,
      createdAt: input.createdAt,
      updatedAt: input.createdAt,
      options: input.options.map((o, i) => ({
        id: `opt-${id}-${i}`,
        quoteId: id,
        carrierCode: o.carrierCode,
        serviceCode: o.serviceCode,
        serviceName: o.serviceName,
        baseRate: o.baseRate,
        margin: o.margin,
        finalPrice: o.finalPrice,
        effectiveRateBasis: o.effectiveRateBasis,
        estimatedTransitDaysMin: o.estimatedTransitDaysMin,
        estimatedTransitDaysMax: o.estimatedTransitDaysMax,
        meta: o.meta,
        createdAt: input.createdAt,
      })),
    };
  }
}

class FakeAudit {
  entries: Array<{ action: string; targetType?: string; targetId?: string }> = [];
  log = vi.fn(async (input: { action: string; targetType?: string; targetId?: string }) => {
    const entry: { action: string; targetType?: string; targetId?: string } = {
      action: input.action,
    };
    if (input.targetType !== undefined) entry.targetType = input.targetType;
    if (input.targetId !== undefined) entry.targetId = input.targetId;
    this.entries.push(entry);
  });
}

/**
 * `PrismaService` substitute — only `$transaction` is called. The
 * fake executes the callback immediately with `null` as the tx
 * client (the repository fake ignores it).
 */
const fakePrisma = {
  async $transaction<T>(fn: (tx: null) => Promise<T>): Promise<T> {
    return fn(null);
  },
} as unknown as ConstructorParameters<typeof QuotingService>[0];

// --- helpers ---------------------------------------------------------------

function makeService(options?: {
  eligibility?: FakeEligibility;
  resolver?: FakeResolver;
  repo?: FakeRepository;
  audit?: FakeAudit;
}) {
  const eligibility = options?.eligibility ?? new FakeEligibility();
  const resolver = options?.resolver ?? new FakeResolver();
  const repo = options?.repo ?? new FakeRepository();
  const audit = options?.audit ?? new FakeAudit();
  const service = new QuotingService(
    fakePrisma,
    eligibility as unknown as EligibilityService,
    resolver as unknown as ConstructorParameters<typeof QuotingService>[2],
    repo as unknown as QuoteRepository,
    audit as unknown as ConstructorParameters<typeof QuotingService>[4],
  );
  return { service, eligibility, resolver, repo, audit };
}

const CALLER = {
  userId: 'user-1',
  accountId: 'acct-1',
  tenantRootId: 'acct-root-1',
};

// --- tests -----------------------------------------------------------------

describe('QuotingService.quote', () => {
  it('throws QUOTE_NO_CARRIERS_AVAILABLE when the lane is not covered', async () => {
    const { service } = makeService();
    await expect(
      service.quote({ input: BASE_INPUT, ...CALLER }),
    ).rejects.toBeInstanceOf(QuoteNoCarriersAvailableError);
  });

  it('aggregates every successful carrier into one QuoteOption per service', async () => {
    const a = stubAdapter('a', async () => [
      carrierQuote({ serviceCode: 'std', amount: 10_000n }),
    ]);
    const b = stubAdapter('b', async () => [
      carrierQuote({ serviceCode: 'std', amount: 12_000n }),
      carrierQuote({ serviceCode: 'express', amount: 22_000n, min: 1, max: 2 }),
    ]);
    const eligibility = new FakeEligibility();
    eligibility.entries = [
      { catalog: catalogRow('a'), adapter: a },
      { catalog: catalogRow('b'), adapter: b },
    ];
    const resolver = new FakeResolver();
    resolver.marginByService.set('a|std', 1_500n); // +15.00
    resolver.marginByService.set('b|std', 0n);
    resolver.marginByService.set('b|express', 2_200n); // +22.00

    const { service, repo, audit } = makeService({ eligibility, resolver });

    const result = await service.quote({ input: BASE_INPUT, ...CALLER });

    expect(result.quote.options).toHaveLength(3);

    const aStd = result.quote.options.find(
      (o) => o.carrierCode === 'a' && o.serviceCode === 'std',
    );
    expect(aStd?.baseRate.amount).toBe(10_000n);
    expect(aStd?.margin.amount).toBe(1_500n);
    expect(aStd?.finalPrice.amount).toBe(11_500n);
    expect(aStd?.effectiveRateBasis).toBe('POLICY_DEFAULT');

    const bStd = result.quote.options.find(
      (o) => o.carrierCode === 'b' && o.serviceCode === 'std',
    );
    expect(bStd?.margin.amount).toBe(0n);
    expect(bStd?.effectiveRateBasis).toBe('ROLE');

    const bExpress = result.quote.options.find(
      (o) => o.carrierCode === 'b' && o.serviceCode === 'express',
    );
    expect(bExpress?.finalPrice.amount).toBe(24_200n);
    expect(bExpress?.estimatedTransitDaysMin).toBe(1);
    expect(bExpress?.estimatedTransitDaysMax).toBe(2);

    // Expiry is exactly 15 min after createdAt.
    expect(repo.lastInput).not.toBeNull();
    const { createdAt, expiresAt } = repo.lastInput as CreateQuoteInput;
    const delta = expiresAt.getTime() - createdAt.getTime();
    expect(delta).toBe(QUOTE_EXPIRY_MINUTES * 60 * 1_000);

    // Audit entry was written with the quote id.
    expect(audit.log).toHaveBeenCalledTimes(1);
    expect(audit.entries[0]).toMatchObject({
      action: 'quote.created',
      targetType: 'Quote',
      targetId: result.quoteId,
    });
  });

  it('excludes a failing carrier from the option list (requirement 8.3)', async () => {
    const good = stubAdapter('good', async () => [
      carrierQuote({ serviceCode: 'std', amount: 10_000n }),
    ]);
    const bad = stubAdapter('bad', async () => {
      throw new CarrierError(
        CarrierErrorCode.CARRIER_UNREACHABLE,
        'network',
      );
    });
    const eligibility = new FakeEligibility();
    eligibility.entries = [
      { catalog: catalogRow('good'), adapter: good },
      { catalog: catalogRow('bad'), adapter: bad },
    ];
    const { service } = makeService({ eligibility });

    const result = await service.quote({ input: BASE_INPUT, ...CALLER });

    const codes = result.quote.options.map((o) => o.carrierCode);
    expect(codes).toEqual(['good']);
  });

  it('excludes a slow carrier via the per-adapter timeout (requirement 8.4)', async () => {
    const slow = stubAdapter(
      'slow',
      (_input, signal) =>
        new Promise<CarrierQuote[]>((resolve) => {
          const timer = setTimeout(
            () => resolve([carrierQuote({ serviceCode: 'std', amount: 100n })]),
            200,
          );
          signal?.addEventListener('abort', () => clearTimeout(timer));
        }),
    );
    const fast = stubAdapter('fast', async () => [
      carrierQuote({ serviceCode: 'std', amount: 9_000n }),
    ]);
    const eligibility = new FakeEligibility();
    eligibility.entries = [
      { catalog: catalogRow('slow'), adapter: slow },
      { catalog: catalogRow('fast'), adapter: fast },
    ];
    const { service } = makeService({ eligibility });

    const start = Date.now();
    const result = await service.quote({
      input: BASE_INPUT,
      ...CALLER,
      timeoutMs: 25,
    });
    const elapsed = Date.now() - start;

    expect(result.quote.options.map((o) => o.carrierCode)).toEqual(['fast']);
    expect(elapsed).toBeLessThan(150);
  });

  it('persists with status READY even when every carrier returned zero options', async () => {
    const empty = stubAdapter('empty', async () => []);
    const eligibility = new FakeEligibility();
    eligibility.entries = [{ catalog: catalogRow('empty'), adapter: empty }];
    const { service } = makeService({ eligibility });

    const result = await service.quote({ input: BASE_INPUT, ...CALLER });
    expect(result.quote.options).toEqual([]);
    expect(result.quote.status).toBe('READY');
  });

  it('applies the resolved basis from the resolver on every option (requirement 9.1)', async () => {
    const a = stubAdapter('a', async () => [
      carrierQuote({ serviceCode: 'std', amount: 10_000n }),
    ]);
    const eligibility = new FakeEligibility();
    eligibility.entries = [{ catalog: catalogRow('a'), adapter: a }];
    const resolver = new FakeResolver();
    resolver.basis = 'USER_OVERRIDE';
    resolver.marginByService.set('a|std', 500n);

    const { service } = makeService({ eligibility, resolver });
    const result = await service.quote({ input: BASE_INPUT, ...CALLER });

    expect(result.quote.options[0]?.effectiveRateBasis).toBe('USER_OVERRIDE');
  });
});
