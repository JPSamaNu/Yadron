/**
 * Unit tests for {@link OutboxDrainer} (task 7.2).
 *
 * We drive the drainer's `drainBatch()` method directly with mocked
 * Prisma + BullMQ queue dependencies. That keeps the suite off of
 * `setInterval` timers and lets us assert the routing / claim /
 * dispatch / retry semantics deterministically.
 *
 * Key invariants covered:
 *   - Empty batch path returns zeroes without touching the queues.
 *   - Topic prefix routing dispatches to the canonical queue.
 *   - `queue.add` rejected with "duplicate job id" is treated as
 *     dispatched (crash-recovery path — at-least-once).
 *   - `queue.add` rejected with any other error bumps `attempts`
 *     without marking published, so the row retries next cycle.
 *   - `markPublished` clears `last_error` so a recovered row does
 *     not carry stale failure text.
 */

import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import { ConfigService } from '../../infra/config/config.service';
import { loadEnv } from '../../infra/config/env';
import { QueueNames, type QueueName } from '../../infra/queue/queue-names';
import type { PrismaService } from '../../infra/prisma/prisma.service';
import { OutboxDrainer } from '../outbox-drainer.processor';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface StubQueue {
  add: Mock;
}

type StubPrisma = {
  $transaction: Mock;
  outboxEvent: {
    update: Mock;
  };
};

function makeStubQueue(): StubQueue {
  return { add: vi.fn().mockResolvedValue({ id: 'job-1' }) };
}

function makeQueueMap(): Record<QueueName, StubQueue> {
  return {
    [QueueNames.OUTBOX]: makeStubQueue(),
    [QueueNames.CARRIER]: makeStubQueue(),
    [QueueNames.CFDI]: makeStubQueue(),
    [QueueNames.NOTIFICATIONS]: makeStubQueue(),
    [QueueNames.TRACKING]: makeStubQueue(),
    [QueueNames.SHOPIFY]: makeStubQueue(),
  };
}

/**
 * Stub PrismaService that captures the rows returned by the claim
 * `SELECT ... FOR UPDATE SKIP LOCKED` query and records every
 * `outboxEvent.update` call so tests can assert the publish / failure
 * accounting.
 */
function makeStubPrisma(claimedRows: ReadonlyArray<Record<string, unknown>>): StubPrisma {
  const update = vi.fn().mockResolvedValue({});
  const $transaction = vi.fn(async (callback: (tx: unknown) => unknown) => {
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue(claimedRows),
    };
    return callback(tx);
  });
  return {
    $transaction,
    outboxEvent: { update },
  } satisfies StubPrisma;
}

function makeConfig(overrides: Record<string, string> = {}): ConfigService {
  return new ConfigService(
    loadEnv({
      NODE_ENV: 'test',
      OUTBOX_DRAINER_INTERVAL_MS: '1000',
      OUTBOX_DRAINER_BATCH_SIZE: '50',
      OUTBOX_DRAINER_MAX_ATTEMPTS: '3',
      ...overrides,
    }),
  );
}

function makeDrainer(
  prisma: StubPrisma,
  queues: Record<QueueName, StubQueue>,
  config: ConfigService = makeConfig(),
): OutboxDrainer {
  return new OutboxDrainer(
    prisma as unknown as PrismaService,
    config,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    queues as unknown as Record<QueueName, import('bullmq').Queue>,
  );
}

// ---------------------------------------------------------------------------
// Empty-batch path
// ---------------------------------------------------------------------------

describe('OutboxDrainer.drainBatch — empty batch', () => {
  it('returns zero counts and does not touch any queue', async () => {
    const prisma = makeStubPrisma([]);
    const queues = makeQueueMap();
    const drainer = makeDrainer(prisma, queues);

    const result = await drainer.drainBatch();

    expect(result).toEqual({ claimed: 0, dispatched: 0, failed: 0 });
    for (const q of Object.values(queues)) {
      expect(q.add).not.toHaveBeenCalled();
    }
    expect(prisma.outboxEvent.update).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Topic routing
// ---------------------------------------------------------------------------

describe('OutboxDrainer.drainBatch — topic prefix routing', () => {
  const cases: Array<{ topic: string; queue: QueueName }> = [
    { topic: 'shipment.requested_label', queue: QueueNames.CARRIER },
    { topic: 'carrier.rate.refresh', queue: QueueNames.CARRIER },
    { topic: 'cfdi.timbrado.requested', queue: QueueNames.CFDI },
    { topic: 'notification.email.send', queue: QueueNames.NOTIFICATIONS },
    { topic: 'tracking.updated', queue: QueueNames.TRACKING },
    { topic: 'shopify.order.created', queue: QueueNames.SHOPIFY },
    { topic: 'payment.succeeded', queue: QueueNames.CARRIER },
    { topic: 'balance.credit.requested', queue: QueueNames.CARRIER },
    { topic: 'unknown.prefix', queue: QueueNames.OUTBOX },
  ];

  it.each(cases)('routes `%s` → %s', async ({ topic, queue }) => {
    const prisma = makeStubPrisma([
      { id: 1n, topic, payload: { hello: 'world' }, attempts: 0 },
    ]);
    const queues = makeQueueMap();
    const drainer = makeDrainer(prisma, queues);

    const result = await drainer.drainBatch();

    expect(result).toEqual({ claimed: 1, dispatched: 1, failed: 0 });
    expect(queues[queue].add).toHaveBeenCalledTimes(1);
    expect(queues[queue].add).toHaveBeenCalledWith(
      topic,
      { hello: 'world' },
      expect.objectContaining({ jobId: '1' }),
    );
  });
});

// ---------------------------------------------------------------------------
// Failure + retry semantics
// ---------------------------------------------------------------------------

describe('OutboxDrainer.drainBatch — failures bump attempts without publishing', () => {
  it('queue.add failure increments attempts, records last_error, leaves publishedAt null', async () => {
    const prisma = makeStubPrisma([
      {
        id: 42n,
        topic: 'carrier.rate.refresh',
        payload: { carrier: 'FEDEX' },
        attempts: 2,
      },
    ]);
    const queues = makeQueueMap();
    queues[QueueNames.CARRIER].add.mockRejectedValueOnce(
      new Error('redis disconnected'),
    );
    const drainer = makeDrainer(prisma, queues);

    const result = await drainer.drainBatch();

    expect(result).toEqual({ claimed: 1, dispatched: 0, failed: 1 });
    expect(prisma.outboxEvent.update).toHaveBeenCalledTimes(1);
    const call = prisma.outboxEvent.update.mock.calls[0]?.[0] as {
      where: { id: bigint };
      data: Record<string, unknown>;
    };
    expect(call.where.id).toBe(42n);
    expect(call.data['attempts']).toEqual({ increment: 1 });
    expect(call.data['lastError']).toBe('redis disconnected');
    // Crucially: no publishedAt update — row retries next cycle.
    expect(call.data['publishedAt']).toBeUndefined();
  });
});

describe('OutboxDrainer.drainBatch — duplicate-job crash recovery', () => {
  it('treats a "Duplicated job id" BullMQ error as a successful dispatch', async () => {
    const prisma = makeStubPrisma([
      { id: 7n, topic: 'tracking.updated', payload: { trackingId: 'abc' }, attempts: 5 },
    ]);
    const queues = makeQueueMap();
    queues[QueueNames.TRACKING].add.mockRejectedValueOnce(
      new Error('Duplicated job id: 7'),
    );
    const drainer = makeDrainer(prisma, queues);

    const result = await drainer.drainBatch();

    expect(result).toEqual({ claimed: 1, dispatched: 1, failed: 0 });
    const call = prisma.outboxEvent.update.mock.calls[0]?.[0] as {
      where: { id: bigint };
      data: Record<string, unknown>;
    };
    expect(call.where.id).toBe(7n);
    // Crash-recovery path marks publishedAt AND clears last_error.
    expect(call.data['publishedAt']).toBeInstanceOf(Date);
    expect(call.data['lastError']).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Unavailable queue (REDIS_URL unset)
// ---------------------------------------------------------------------------

describe('OutboxDrainer.drainBatch — queue provider unavailable', () => {
  it('increments attempts with a helpful last_error when the resolved queue is undefined', async () => {
    const prisma = makeStubPrisma([
      { id: 99n, topic: 'shopify.order.created', payload: {}, attempts: 0 },
    ]);
    const queues = makeQueueMap();
    // Simulate the lazy-boot path: shopify queue provider never
    // resolved (no REDIS_URL).
    (queues as Record<QueueName, StubQueue | undefined>)[QueueNames.SHOPIFY] =
      undefined;
    const drainer = makeDrainer(
      prisma,
      queues as unknown as Record<QueueName, StubQueue>,
    );

    const result = await drainer.drainBatch();

    expect(result).toEqual({ claimed: 1, dispatched: 0, failed: 1 });
    const call = prisma.outboxEvent.update.mock.calls[0]?.[0] as {
      where: { id: bigint };
      data: Record<string, unknown>;
    };
    expect(String(call.data['lastError'])).toContain('is not available');
  });
});

// ---------------------------------------------------------------------------
// Accounting for mixed batches
// ---------------------------------------------------------------------------

describe('OutboxDrainer.drainBatch — mixed batch accounting', () => {
  it('sums dispatched + failed correctly across a heterogeneous batch', async () => {
    const prisma = makeStubPrisma([
      { id: 1n, topic: 'shipment.requested_label', payload: {}, attempts: 0 },
      { id: 2n, topic: 'cfdi.timbrado.requested', payload: {}, attempts: 0 },
      { id: 3n, topic: 'notification.email.send', payload: {}, attempts: 0 },
    ]);
    const queues = makeQueueMap();
    // Second queue (cfdi) fails — everything else succeeds.
    queues[QueueNames.CFDI].add.mockRejectedValueOnce(new Error('pac offline'));
    const drainer = makeDrainer(prisma, queues);

    const result = await drainer.drainBatch();

    expect(result).toEqual({ claimed: 3, dispatched: 2, failed: 1 });
    expect(prisma.outboxEvent.update).toHaveBeenCalledTimes(3);
  });
});
