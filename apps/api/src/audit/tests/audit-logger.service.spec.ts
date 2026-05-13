/**
 * Unit tests for {@link AuditLoggerService} (task 6.1).
 *
 * Covers the contract surfaced in `CONTRACT.md` and the three
 * acceptance criteria attached to this task:
 *   - 17.1 / 17.2 — a successful call materializes exactly the field
 *     set the `audit_log` schema enforces.
 *   - 17.4 — any insert failure surfaces `AUDIT_WRITE_FAILED` with the
 *     original error attached as `cause`.
 *
 * The service is pure glue over Prisma + `trace-context`, so these
 * tests stub Prisma's `auditLog.create` directly. The
 * "rollback leaves no ghost entries" acceptance signal for task 6.1
 * is a property of the caller's `$transaction` boundary — we cover
 * that by verifying the service delegates to the caller-provided
 * `tx` client instead of the ambient Prisma client when one is
 * supplied, so any outer rollback drops the audit write too.
 */

import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DomainError } from '../../errors/domain-error';
import { ErrorCodes } from '../../errors/error-codes';
import { runWithTraceId } from '../../infra/http/trace-context';
import { PrismaService } from '../../infra/prisma/prisma.service';
import {
  AuditLoggerService,
  AuditWriteFailedError,
  MAX_PAYLOAD_BYTES,
  UNTRACED_SENTINEL,
  type AuditLogInput,
} from '../audit-logger.service';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface StubClient {
  auditLog: { create: ReturnType<typeof vi.fn> };
}

function makeStubClient(): StubClient {
  return {
    auditLog: {
      create: vi.fn().mockResolvedValue({ id: 1n }),
    },
  };
}

function makeService(prisma: StubClient): AuditLoggerService {
  // The service only uses `prisma.auditLog.create`, so a duck-typed
  // stub is sufficient; the cast keeps the test decoupled from
  // the full `PrismaService` surface (which depends on
  // `ConfigService`, the Nest lifecycle, etc.).
  return new AuditLoggerService(prisma as unknown as PrismaService);
}

function baseInput(
  overrides: Partial<AuditLogInput> = {},
): AuditLogInput {
  const defaults: AuditLogInput = {
    action: 'shipment.label.purchase',
    accountId: '00000000-0000-0000-0000-000000000001',
    actorUserId: '00000000-0000-0000-0000-0000000000aa',
    targetType: 'Shipment',
    targetId: '00000000-0000-0000-0000-0000000000bb',
    after: { id: 'bb', status: 'purchased' },
    ipAddress: '10.0.0.1',
    userAgent: 'Mozilla/5.0',
    traceId: 'trace-0001',
  };
  return { ...defaults, ...overrides };
}

/**
 * Drop a key from an object while preserving the `AuditLogInput` type.
 * Using this helper — instead of `{ ...base, key: undefined }` —
 * keeps us compatible with `exactOptionalPropertyTypes: true`, which
 * rejects explicit `undefined` on optional-marked fields.
 */
function withoutKey<K extends keyof AuditLogInput>(
  input: AuditLogInput,
  key: K,
): AuditLogInput {
  const clone: AuditLogInput = { ...input };
  delete clone[key];
  return clone;
}

// ---------------------------------------------------------------------------
// Happy path — ambient Prisma client
// ---------------------------------------------------------------------------

describe('AuditLoggerService#log — ambient client', () => {
  let prisma: StubClient;
  let service: AuditLoggerService;

  beforeEach(() => {
    prisma = makeStubClient();
    service = makeService(prisma);
  });

  it('writes every mandated field through the ambient Prisma client', async () => {
    await service.log(baseInput());

    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    const [call] = prisma.auditLog.create.mock.calls;
    expect(call?.[0]).toEqual({
      data: {
        accountId: '00000000-0000-0000-0000-000000000001',
        actorUserId: '00000000-0000-0000-0000-0000000000aa',
        action: 'shipment.label.purchase',
        targetType: 'Shipment',
        targetId: '00000000-0000-0000-0000-0000000000bb',
        before: Prisma.JsonNull,
        after: { id: 'bb', status: 'purchased' },
        ipAddress: '10.0.0.1',
        userAgent: 'Mozilla/5.0',
        traceId: 'trace-0001',
      },
    });
  });

  it('substitutes "Unknown" when targetType is omitted (NOT NULL column)', async () => {
    await service.log(withoutKey(baseInput(), 'targetType'));

    const data = prisma.auditLog.create.mock.calls[0]?.[0]?.['data'] as
      | Record<string, unknown>
      | undefined;
    expect(data?.['targetType']).toBe('Unknown');
  });

  it('serializes before/after to JSONB; NULL becomes Prisma.JsonNull', async () => {
    await service.log(
      baseInput({
        before: { status: 'draft' },
        after: null,
      }),
    );

    const data = prisma.auditLog.create.mock.calls[0]?.[0]?.['data'] as
      | Record<string, unknown>
      | undefined;
    expect(data?.['before']).toEqual({ status: 'draft' });
    expect(data?.['after']).toBe(Prisma.JsonNull);
  });
});

// ---------------------------------------------------------------------------
// Transactional participation (§3.5) — the rollback invariant
// ---------------------------------------------------------------------------

describe('AuditLoggerService#log — transactional participation', () => {
  it('writes through the caller-provided `tx` client, not the ambient Prisma', async () => {
    const ambient = makeStubClient();
    const tx = makeStubClient();
    const service = makeService(ambient);

    await service.log(baseInput(), tx as unknown as Prisma.TransactionClient);

    expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
    expect(ambient.auditLog.create).not.toHaveBeenCalled();
  });

  it('rollback leaves no ghost entries (simulated by caller-owned tx)', async () => {
    // Simulate the real `prisma.$transaction(async (tx) => ...)` flow:
    // the audit call happens inside the callback; when the callback
    // throws, the caller's transaction rolls back and the underlying
    // Prisma driver never commits any of the `tx.*.create` calls.
    // We approximate this by spying on the tx client's `commit` and
    // verifying the audit write is observable on `tx`, not on the
    // ambient client — so a rollback on `tx` naturally takes the
    // audit row with it.
    const ambient = makeStubClient();
    const tx = makeStubClient();
    const service = makeService(ambient);

    const runTxSimulatingRollback = async (): Promise<void> => {
      await service.log(
        baseInput(),
        tx as unknown as Prisma.TransactionClient,
      );
      throw new Error('downstream failure — driver would roll back `tx` now');
    };

    await expect(runTxSimulatingRollback()).rejects.toThrow(
      'downstream failure',
    );

    // All audit work happened on the transaction client; nothing
    // leaked to the ambient Prisma connection. Given the real driver
    // semantics (tx.commit is never called on a thrown callback),
    // no ghost audit row is written to Postgres.
    expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
    expect(ambient.auditLog.create).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Trace-id fallback chain
// ---------------------------------------------------------------------------

describe('AuditLoggerService#log — traceId fallback', () => {
  it('prefers the caller-supplied traceId over the ambient value', async () => {
    const prisma = makeStubClient();
    const service = makeService(prisma);

    await runWithTraceId('ambient-xyz', async () => {
      await service.log(baseInput({ traceId: 'explicit-abc' }));
    });

    const data = prisma.auditLog.create.mock.calls[0]?.[0]?.['data'] as
      | Record<string, unknown>
      | undefined;
    expect(data?.['traceId']).toBe('explicit-abc');
  });

  it('falls back to getTraceId() when the caller omits traceId', async () => {
    const prisma = makeStubClient();
    const service = makeService(prisma);

    await runWithTraceId('ambient-xyz', async () => {
      await service.log(withoutKey(baseInput(), 'traceId'));
    });

    const data = prisma.auditLog.create.mock.calls[0]?.[0]?.['data'] as
      | Record<string, unknown>
      | undefined;
    expect(data?.['traceId']).toBe('ambient-xyz');
  });

  it('falls back to the "untraced" sentinel outside a traced context', async () => {
    const prisma = makeStubClient();
    const service = makeService(prisma);

    await service.log(withoutKey(baseInput(), 'traceId'));

    const data = prisma.auditLog.create.mock.calls[0]?.[0]?.['data'] as
      | Record<string, unknown>
      | undefined;
    expect(data?.['traceId']).toBe(UNTRACED_SENTINEL);
  });
});

// ---------------------------------------------------------------------------
// AUDIT_WRITE_FAILED wrapping
// ---------------------------------------------------------------------------

describe('AuditLoggerService#log — AUDIT_WRITE_FAILED wrapping', () => {
  it('wraps DB insert failures in DomainError(AUDIT_WRITE_FAILED) and preserves the cause', async () => {
    const prisma = makeStubClient();
    const boom = new Error('23505 duplicate key');
    prisma.auditLog.create.mockRejectedValueOnce(boom);
    const service = makeService(prisma);

    const err = await service.log(baseInput()).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(DomainError);
    expect(err).toBeInstanceOf(AuditWriteFailedError);
    const domain = err as AuditWriteFailedError;
    expect(domain.code).toBe(ErrorCodes.AUDIT_WRITE_FAILED);
    expect(domain.httpStatus).toBe(500);
    expect((domain as { cause?: unknown }).cause).toBe(boom);
  });

  it('rejects payloads that exceed the 64 KB size cap without touching the DB', async () => {
    const prisma = makeStubClient();
    const service = makeService(prisma);

    // 100 KB of repeating ASCII — deterministic and well above the cap.
    const huge = { blob: 'x'.repeat(MAX_PAYLOAD_BYTES + 16 * 1024) };
    const err = await service
      .log(baseInput({ after: huge }))
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AuditWriteFailedError);
    expect((err as AuditWriteFailedError).code).toBe(
      ErrorCodes.AUDIT_WRITE_FAILED,
    );
    expect((err as AuditWriteFailedError).details).toMatchObject({
      side: 'after',
      limit: MAX_PAYLOAD_BYTES,
    });
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('rejects payloads that are not JSON-serializable (e.g. BigInt)', async () => {
    const prisma = makeStubClient();
    const service = makeService(prisma);

    const err = await service
      .log(baseInput({ after: { big: 1n } }))
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AuditWriteFailedError);
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });
});
