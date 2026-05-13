/**
 * Unit tests for `quote-fanout` helpers (task 20.2).
 *
 * Requirement refs:
 *   - 8.2 — fanout runs in parallel.
 *   - 8.3 — a failing carrier is excluded without blocking its
 *     siblings.
 *   - 8.4 — a per-carrier hard timeout bounds the worst case.
 *   - 22.1 / 24.1 — no unbounded waits.
 *
 * Drives in-memory stub adapters so the timeout + failure paths
 * exercise without a real HTTP / DB stack.
 */

import { describe, expect, it } from 'vitest';

import type {
  CarrierQuote,
  ICarrierAdapter,
  QuoteInput,
} from '../../../carriers';
import { CarrierCapability, CarrierErrorCode, CarrierError } from '../../../carriers';

import {
  fanoutQuote,
  runOneAdapter,
  QUOTE_FANOUT_TIMEOUT_MS,
} from '../../domain/quote-fanout';

const MINIMAL_INPUT: QuoteInput = {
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
  packages: [{ weightKg: 1 }],
  // Money is not required by the fakes below; cast through any-
  // structural shape to keep this test free of the Money import.
  declaredValue: {
    amount: 100_000n,
    currency: 'MXN',
    scale: 2,
    // `Money` has additional methods, but this object never
    // touches them inside the fanout path.
  } as unknown as QuoteInput['declaredValue'],
};

function stub(
  carrierCode: string,
  behaviour: (input: QuoteInput, signal?: AbortSignal) => Promise<CarrierQuote[]>,
): ICarrierAdapter {
  return {
    carrierCode,
    capabilities: [CarrierCapability.QUOTE],
    quote: async (input: QuoteInput & { signal?: AbortSignal }) => {
      return behaviour(input, input.signal);
    },
    purchaseLabel: async () => {
      throw new Error('not used');
    },
    cancelLabel: async () => {
      // no-op
    },
    fetchTracking: async () => [],
    parseWebhook: async () => [],
  };
}

function fakeQuote(serviceCode: string): CarrierQuote {
  return {
    serviceCode,
    serviceName: serviceCode,
    cost: {} as unknown as CarrierQuote['cost'],
    estimatedTransitDays: { min: 2, max: 5 },
    meta: {},
  };
}

describe('fanoutQuote', () => {
  it('returns fulfilled results for every successful adapter', async () => {
    const a = stub('a', async () => [fakeQuote('std-a')]);
    const b = stub('b', async () => [fakeQuote('std-b-1'), fakeQuote('std-b-2')]);

    const results = await fanoutQuote({
      adapters: [a, b],
      input: MINIMAL_INPUT,
      timeoutMs: 200,
    });

    expect(results).toHaveLength(2);
    const byCode = Object.fromEntries(results.map((r) => [r.carrierCode, r]));
    expect(byCode['a']).toMatchObject({ kind: 'fulfilled' });
    expect(byCode['b']).toMatchObject({ kind: 'fulfilled' });
    if (byCode['a']?.kind === 'fulfilled') {
      expect(byCode['a'].quotes).toHaveLength(1);
    }
    if (byCode['b']?.kind === 'fulfilled') {
      expect(byCode['b'].quotes).toHaveLength(2);
    }
  });

  it('isolates a failing adapter without affecting its siblings', async () => {
    const good = stub('good', async () => [fakeQuote('ok')]);
    const bad = stub('bad', async () => {
      throw new CarrierError(
        CarrierErrorCode.CARRIER_UNREACHABLE,
        'network down',
      );
    });

    const results = await fanoutQuote({
      adapters: [good, bad],
      input: MINIMAL_INPUT,
      timeoutMs: 200,
    });

    const goodResult = results.find((r) => r.carrierCode === 'good');
    const badResult = results.find((r) => r.carrierCode === 'bad');

    expect(goodResult?.kind).toBe('fulfilled');
    expect(badResult?.kind).toBe('rejected');
    if (badResult?.kind === 'rejected') {
      expect(badResult.reason).toBe('error');
    }
  });

  it('excludes a carrier that exceeds the per-adapter timeout budget', async () => {
    const slow = stub(
      'slow',
      (_input, signal) =>
        new Promise<CarrierQuote[]>((resolve) => {
          const timer = setTimeout(() => resolve([fakeQuote('too-late')]), 200);
          signal?.addEventListener('abort', () => clearTimeout(timer));
        }),
    );
    const fast = stub('fast', async () => [fakeQuote('quick')]);

    const start = Date.now();
    const results = await fanoutQuote({
      adapters: [slow, fast],
      input: MINIMAL_INPUT,
      timeoutMs: 25,
    });
    const elapsed = Date.now() - start;

    const slowResult = results.find((r) => r.carrierCode === 'slow');
    const fastResult = results.find((r) => r.carrierCode === 'fast');

    expect(slowResult?.kind).toBe('rejected');
    if (slowResult?.kind === 'rejected') {
      expect(slowResult.reason).toBe('timeout');
    }
    expect(fastResult?.kind).toBe('fulfilled');
    // Worst case stays within `timeoutMs + ε` — slow adapter must
    // not hold the fanout past its budget.
    expect(elapsed).toBeLessThan(150);
  });

  it('runs adapters in parallel, not serially', async () => {
    const durations: number[] = [];
    const makeDelayed = (code: string, ms: number): ICarrierAdapter =>
      stub(code, async () => {
        const start = Date.now();
        await new Promise((r) => setTimeout(r, ms));
        durations.push(Date.now() - start);
        return [fakeQuote(code)];
      });

    const start = Date.now();
    await fanoutQuote({
      adapters: [makeDelayed('x', 30), makeDelayed('y', 30), makeDelayed('z', 30)],
      input: MINIMAL_INPUT,
      timeoutMs: 200,
    });
    const elapsed = Date.now() - start;

    // All three adapters ran concurrently — wall-clock should
    // reflect the slowest, not the sum. Generous upper bound to
    // survive CI jitter but tight enough to fail if serial.
    expect(elapsed).toBeLessThan(80);
    expect(durations).toHaveLength(3);
  });

  it('encodes an empty adapter list as an empty result list', async () => {
    const results = await fanoutQuote({
      adapters: [],
      input: MINIMAL_INPUT,
      timeoutMs: 200,
    });
    expect(results).toEqual([]);
  });

  it('default timeout constant is 5 seconds (task 20.2 contract)', () => {
    expect(QUOTE_FANOUT_TIMEOUT_MS).toBe(5_000);
  });
});

describe('runOneAdapter', () => {
  it('returns a fulfilled result on success', async () => {
    const adapter = stub('ok', async () => [fakeQuote('a'), fakeQuote('b')]);
    const result = await runOneAdapter(adapter, MINIMAL_INPUT, 200);
    expect(result.kind).toBe('fulfilled');
    expect(result.carrierCode).toBe('ok');
    if (result.kind === 'fulfilled') {
      expect(result.quotes).toHaveLength(2);
    }
  });

  it('wraps an adapter throw into a rejected "error" result', async () => {
    const adapter = stub('boom', async () => {
      throw new Error('synthetic failure');
    });
    const result = await runOneAdapter(adapter, MINIMAL_INPUT, 200);
    expect(result.kind).toBe('rejected');
    if (result.kind === 'rejected') {
      expect(result.reason).toBe('error');
    }
  });

  it('returns a "timeout" result when the adapter exceeds the budget', async () => {
    const adapter = stub(
      'slow',
      (_input, signal) =>
        new Promise<CarrierQuote[]>((resolve) => {
          const timer = setTimeout(() => resolve([]), 100);
          signal?.addEventListener('abort', () => clearTimeout(timer));
        }),
    );
    const result = await runOneAdapter(adapter, MINIMAL_INPUT, 10);
    expect(result.kind).toBe('rejected');
    if (result.kind === 'rejected') {
      expect(result.reason).toBe('timeout');
    }
  });
});
