/**
 * Unit tests for {@link OutboxPublisher} (task 7.1).
 *
 * Covers the contract surfaced in `CONTRACT.md` and the acceptance
 * signal attached to this task:
 *
 *   - 10.2 — a successful call materializes exactly one
 *     `outbox_event` row with the fields the schema enforces, and
 *     when the caller passes a `tx` it writes through that
 *     transaction (so rollback propagates naturally and no ghost
 *     event leaks onto the ambient connection).
 *   - 24.3 — at-least-once delivery: this half of the contract is
 *     "the row lands in PG exactly when the caller's transaction
 *     commits, never otherwise". Verified by the transactional-
 *     participation test below.
 *
 * The service is pure glue over Prisma, so these tests stub
 * `prisma.outboxEvent.create` directly. The
 * "atomic with the domain change" acceptance signal for task 7.1 is
 * a property of the caller's `$transaction` boundary — we cover
 * that by verifying the publisher delegates to the caller-provided
 * `tx` client instead of the ambient Prisma client when one is
 * supplied, so any outer rollback drops the outbox write too.
 */

import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PrismaService } from '../../infra/prisma/prisma.service';
import { MAX_PAYLOAD_BYTES } from '../constants';
import {
  OutboxPublisher,
  type OutboxInsertInput,
} from '../outbox-publisher.service';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface StubClient {
  outboxEvent: { create: ReturnType<typeof vi.fn> };
}

function makeStubClient(): StubClient {
  return {
    outboxEvent: {
      // Default: return the shape `insert` requests via `select`.
      create: vi.fn().mockResolvedValue({
        id: 42n,
        topic: 'shipment.requested_label',
        createdAt: new Date('2030-01-01T00:00:00.000Z'),
      }),
    },
  };
}

function makeService(prisma: StubClient): OutboxPublisher {
  // The service only uses `prisma.outboxEvent.create`, so a
  // duck-typed stub is sufficient; the cast keeps the test decoupled
  // from the full `PrismaService` surface (which depends on
  // `ConfigService`, the Nest lifecycle, etc.).
  return new OutboxPublisher(prisma as unknown as PrismaService);
}

function baseInput(
  overrides: Partial<OutboxInsertInput> = {},
): OutboxInsertInput {
  const defaults: OutboxInsertInput = {
    topic: 'shipment.requested_label',
    payload: { shipmentId: '00000000-0000-0000-0000-0000000000bb' },
    accountId: '00000000-0000-0000-0000-000000000001',
  };
  return { ...defaults, ...overrides };
}

// ---------------------------------------------------------------------------
// Happy path — ambient Prisma client
// ---------------------------------------------------------------------------

describe('OutboxPublisher#insert — ambient client', () => {
  let prisma: StubClient;
  let service: OutboxPublisher;

  beforeEach(() => {
    prisma = makeStubClient();
    service = makeService(prisma);
  });

  it('writes the mandated field set through the ambient Prisma client', async () => {
    await service.insert(baseInput());

    expect(prisma.outboxEvent.create).toHaveBeenCalledTimes(1);
    const [call] = prisma.outboxEvent.create.mock.calls;
    expect(call?.[0]).toEqual({
      data: {
        topic: 'shipment.requested_label',
        payload: { shipmentId: '00000000-0000-0000-0000-0000000000bb' },
        accountId: '00000000-0000-0000-0000-000000000001',
      },
      select: { id: true, topic: true, createdAt: true },
    });
  });

  it('returns the narrow row shape (id, topic, createdAt)', async () => {
    const row = await service.insert(baseInput());

    expect(row).toEqual({
      id: 42n,
      topic: 'shipment.requested_label',
      createdAt: new Date('2030-01-01T00:00:00.000Z'),
    });
  });

  it('accepts a null accountId for platform-scoped events', async () => {
    await service.insert(baseInput({ accountId: null }));

    const data = prisma.outboxEvent.create.mock.calls[0]?.[0]?.['data'] as
      | Record<string, unknown>
      | undefined;
    expect(data?.['accountId']).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Transactional participation (§3.5) — the atomicity invariant
// ---------------------------------------------------------------------------

describe('OutboxPublisher#insert — transactional participation', () => {
  it('writes through the caller-provided `tx` client, not the ambient Prisma', async () => {
    const ambient = makeStubClient();
    const tx = makeStubClient();
    const service = makeService(ambient);

    await service.insert(
      baseInput(),
      tx as unknown as Prisma.TransactionClient,
    );

    expect(tx.outboxEvent.create).toHaveBeenCalledTimes(1);
    expect(ambient.outboxEvent.create).not.toHaveBeenCalled();
  });

  it('rollback leaves no ghost events (simulated by caller-owned tx)', async () => {
    // Simulate the real `prisma.$transaction(async (tx) => ...)`
    // flow: the outbox call happens inside the callback; when the
    // callback throws, the caller's transaction rolls back and the
    // underlying Prisma driver never commits any of the `tx.*.create`
    // calls. We approximate this by verifying the outbox write is
    // observable on `tx`, not on the ambient client — so a rollback
    // on `tx` naturally takes the outbox row with it.
    const ambient = makeStubClient();
    const tx = makeStubClient();
    const service = makeService(ambient);

    const runTxSimulatingRollback = async (): Promise<void> => {
      await service.insert(
        baseInput(),
        tx as unknown as Prisma.TransactionClient,
      );
      throw new Error('downstream failure — driver would roll back `tx` now');
    };

    await expect(runTxSimulatingRollback()).rejects.toThrow(
      'downstream failure',
    );

    // All outbox work happened on the transaction client; nothing
    // leaked to the ambient Prisma connection. Given the real driver
    // semantics (tx.commit is never called on a thrown callback),
    // no ghost outbox row is written to Postgres.
    expect(tx.outboxEvent.create).toHaveBeenCalledTimes(1);
    expect(ambient.outboxEvent.create).not.toHaveBeenCalled();
  });

  it('propagates raw Prisma errors so the caller transaction can roll back', async () => {
    const prisma = makeStubClient();
    const service = makeService(prisma);
    const boom = new Error('23505 duplicate key');
    prisma.outboxEvent.create.mockRejectedValueOnce(boom);

    // Unwrapped — the outer $transaction needs the raw error to
    // trigger the DB-level rollback. Wrapping it in a `DomainError`
    // here would force the caller to `.cause`-unwrap it.
    await expect(service.insert(baseInput())).rejects.toBe(boom);
  });
});

// ---------------------------------------------------------------------------
// Payload validation
// ---------------------------------------------------------------------------

describe('OutboxPublisher#insert — payload validation', () => {
  it('rejects empty topics at call time without touching the DB', async () => {
    const prisma = makeStubClient();
    const service = makeService(prisma);

    await expect(
      service.insert(baseInput({ topic: '' })),
    ).rejects.toBeInstanceOf(TypeError);
    expect(prisma.outboxEvent.create).not.toHaveBeenCalled();
  });

  it('rejects payloads that exceed the 64 KB size cap without touching the DB', async () => {
    const prisma = makeStubClient();
    const service = makeService(prisma);

    // ~80 KB of repeating ASCII — deterministic and well above the cap.
    const huge = { blob: 'x'.repeat(MAX_PAYLOAD_BYTES + 16 * 1024) };
    await expect(
      service.insert(baseInput({ payload: huge })),
    ).rejects.toBeInstanceOf(RangeError);
    expect(prisma.outboxEvent.create).not.toHaveBeenCalled();
  });

  it('rejects payloads that are not JSON-serializable (e.g. BigInt)', async () => {
    const prisma = makeStubClient();
    const service = makeService(prisma);

    await expect(
      service.insert(baseInput({ payload: { big: 1n } })),
    ).rejects.toBeInstanceOf(TypeError);
    expect(prisma.outboxEvent.create).not.toHaveBeenCalled();
  });

  it('rejects payloads that stringify to undefined (bare function/symbol)', async () => {
    const prisma = makeStubClient();
    const service = makeService(prisma);

    // `JSON.stringify(() => {})` returns `undefined`; we refuse to
    // store a NULL under the NOT NULL `payload` column.
    await expect(
      service.insert(baseInput({ payload: () => undefined })),
    ).rejects.toBeInstanceOf(TypeError);
    expect(prisma.outboxEvent.create).not.toHaveBeenCalled();
  });
});
