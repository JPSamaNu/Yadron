/**
 * Unit tests for the BullMQ `QueueModule` (task 5.2).
 *
 * Validates:
 *   - `QueueNames` matches the six queues enumerated in design §1.14.
 *   - `QUEUE_NAME_LIST` covers every `QueueNames` value exactly once.
 *   - `buildBullRootOptions` produces the right connection options for
 *     both branches of the lazy-boot contract (REDIS_URL present vs
 *     absent) — requirement 27.2 keeps `/healthz` reachable when Redis
 *     is unconfigured.
 *   - `BullModule.registerQueue` is invoked with all six canonical
 *     queue names during module construction.
 *
 * We mock `@nestjs/bullmq` so the suite never opens a Redis socket —
 * consistent with the `RedisService` unit tests — and so the static
 * side-effects of importing the real `BullModule` (which eagerly
 * reaches for ioredis) don't pollute the test process.
 */

import { describe, expect, it, vi, beforeEach, type Mock } from 'vitest';

import { ConfigService } from '../../config/config.service';
import { loadEnv } from '../../config/env';
import { QueueNames, QUEUE_NAME_LIST, type QueueName } from '../queue-names';

// ---------------------------------------------------------------------------
// Mock `@nestjs/bullmq`. We capture the args of `registerQueue` and
// `forRootAsync` so the test can assert the wiring; the returned value is
// whatever `DynamicModule` shape Nest needs — any plain object works since
// we never actually boot the module.
// ---------------------------------------------------------------------------

const registerQueueMock = vi.fn((...options: unknown[]) => ({
  module: class BullModuleStub {},
  providers: [],
  exports: [],
  __registeredOptions: options,
}));

const forRootAsyncMock = vi.fn((options: unknown) => ({
  module: class BullRootStub {},
  providers: [],
  exports: [],
  __rootOptions: options,
}));

vi.mock('@nestjs/bullmq', () => ({
  BullModule: {
    registerQueue: registerQueueMock,
    forRootAsync: forRootAsyncMock,
  },
}));

beforeEach(() => {
  registerQueueMock.mockClear();
  forRootAsyncMock.mockClear();
  // Reset the module registry so each test triggers a fresh evaluation
  // of `queue.module.ts`, which re-runs the `@Module` decorator and
  // therefore re-invokes our mocked `BullModule.registerQueue` /
  // `forRootAsync`. Without this the mocks only record one cumulative
  // call across the whole suite (first import wins, everything else is
  // cached by Vitest's ESM loader).
  vi.resetModules();
});

function makeConfig(env: NodeJS.ProcessEnv = {}): ConfigService {
  return new ConfigService(loadEnv(env));
}

// ---------------------------------------------------------------------------
// Queue name catalog
// ---------------------------------------------------------------------------

describe('QueueNames catalog (design §1.14)', () => {
  it('exposes exactly the six queue names from design §1.14', () => {
    // Sorted comparison so the test doesn't depend on key order.
    const values = Object.values(QueueNames).sort();
    expect(values).toEqual([
      'carrier',
      'cfdi',
      'notifications',
      'outbox',
      'shopify',
      'tracking',
    ]);
  });

  it('QUEUE_NAME_LIST contains every QueueNames value exactly once', () => {
    const fromList = [...QUEUE_NAME_LIST].sort();
    const fromMap = Object.values(QueueNames).sort();
    expect(fromList).toEqual(fromMap);
    // Defensive: no accidental duplicates.
    expect(new Set(fromList).size).toBe(fromList.length);
  });

  it('QueueName union type narrows to the six canonical strings', () => {
    // Compile-time exhaustiveness check: each branch must be reachable.
    const exhaustive = (name: QueueName): string => {
      switch (name) {
        case 'outbox':
        case 'carrier':
        case 'cfdi':
        case 'notifications':
        case 'tracking':
        case 'shopify':
          return name;
      }
    };
    // Just runtime-exercise every branch so coverage reports it.
    for (const name of QUEUE_NAME_LIST) {
      expect(exhaustive(name)).toBe(name);
    }
  });

  it('QueueNames is frozen so callers cannot mutate the catalog', () => {
    expect(Object.isFrozen(QueueNames)).toBe(true);
    expect(Object.isFrozen(QUEUE_NAME_LIST)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// buildBullRootOptions — connection branches
// ---------------------------------------------------------------------------

describe('buildBullRootOptions', () => {
  it('forwards REDIS_URL to the BullMQ connection when configured', async () => {
    const { buildBullRootOptions } = await import('../queue.module');

    const options = buildBullRootOptions(
      makeConfig({ REDIS_URL: 'redis://127.0.0.1:6379' }),
    );

    expect(options.prefix).toBe('bull');
    // Discriminated union: in the URL branch we expect a RedisOptions shape.
    expect(options.connection).toMatchObject({
      url: 'redis://127.0.0.1:6379',
      maxRetriesPerRequest: null,
    });
  });

  it('honours a custom QUEUE_PREFIX override', async () => {
    const { buildBullRootOptions } = await import('../queue.module');

    const options = buildBullRootOptions(
      makeConfig({
        REDIS_URL: 'redis://127.0.0.1:6379',
        QUEUE_PREFIX: 'yadron-preview',
      }),
    );

    expect(options.prefix).toBe('yadron-preview');
  });

  it('returns a lazy-connect placeholder when REDIS_URL is unset', async () => {
    const { buildBullRootOptions } = await import('../queue.module');

    const options = buildBullRootOptions(makeConfig({}));

    // Requirement 27.2 — the API must still boot without Redis. The
    // placeholder connection defers failure to the first enqueue op
    // rather than crashing module initialization.
    expect(options.connection).toMatchObject({
      host: '127.0.0.1',
      port: 6379,
      lazyConnect: true,
      enableOfflineQueue: false,
      enableReadyCheck: false,
      maxRetriesPerRequest: null,
    });
    expect(options.skipVersionCheck).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Module wiring
// ---------------------------------------------------------------------------

describe('QueueModule wiring', () => {
  it('registers all six queues with BullModule.registerQueue at import time', async () => {
    // The `QueueModule` class decorator runs `BullModule.registerQueue(...)`
    // at import time, so simply importing the module exercises the wiring.
    await import('../queue.module');

    expect(registerQueueMock).toHaveBeenCalledTimes(1);
    const callArgs = registerQueueMock.mock.calls[0] as Array<{ name: string }>;
    const registeredNames = callArgs.map((entry) => entry.name).sort();

    expect(registeredNames).toEqual([
      'carrier',
      'cfdi',
      'notifications',
      'outbox',
      'shopify',
      'tracking',
    ]);
  });

  it('wires BullModule.forRootAsync with ConfigService injection', async () => {
    await import('../queue.module');
    // Re-resolve ConfigService from the (freshly reset) module cache so
    // the class identity matches whatever the QueueModule factory
    // captured in its `inject` array. Importing at the top of the file
    // would resolve a different instance after `vi.resetModules()`.
    const { ConfigService: FreshConfigService } = await import(
      '../../config/config.service'
    );

    expect(forRootAsyncMock).toHaveBeenCalledTimes(1);
    const [rootConfig] = forRootAsyncMock.mock.calls[0] as [
      {
        inject: unknown[];
        useFactory: (config: ConfigService) => unknown;
      },
    ];

    // Injects ConfigService and produces a valid QueueOptions shape.
    expect(rootConfig.inject).toContain(FreshConfigService);
    const produced = rootConfig.useFactory(
      new FreshConfigService(loadEnv({ REDIS_URL: 'redis://127.0.0.1:6379' })),
    ) as { prefix: string };
    expect(produced.prefix).toBe('bull');
  });
});

// Satisfy TS7006 on the imported mock (unused vars in some tsconfigs).
export { registerQueueMock as __registerQueueMock };