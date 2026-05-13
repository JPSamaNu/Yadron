/**
 * `AuditLoggerService` — single entry point for every append-only audit
 * log write on the platform (task 6.1, requirement 17.*).
 *
 * Design refs:
 *   - §2.11 `AuditLog` shape.
 *   - §3.5 — every state change that triggers a side effect writes its
 *     audit row in the *same* transaction as the domain write (passing
 *     the caller's `Prisma.TransactionClient` so rollback on any later
 *     failure leaves no ghost audit entry).
 *   - §4.2 (`src/audit`) — module boundary.
 *
 * Requirement refs:
 *   - 17.1 — every dangerous/fiscal/permission action is captured.
 *   - 17.2 — every entry carries `accountId`, `actorUserId`, `action`,
 *     `targetType`, `targetId`, `before`, `after`, `ipAddress`,
 *     `userAgent`, `traceId`, `occurredAt`.
 *   - 17.4 — a failed insert surfaces `AUDIT_WRITE_FAILED` to the
 *     caller; the entry is *never* silently dropped.
 *
 * Design notes:
 *   - The `before` / `after` JSONB snapshots are intentionally opaque at
 *     the type system level (`unknown`) — every module knows its own
 *     entity shape and is in the best position to decide what to snap.
 *     We cap each side at {@link MAX_PAYLOAD_BYTES} so a runaway
 *     caller cannot inflate the `audit_log` table; oversized snapshots
 *     are rejected at call time with `AUDIT_WRITE_FAILED` because
 *     silently truncating audit data is worse than failing loudly.
 *   - `traceId` falls back to the ambient `getTraceId()` so callers
 *     that already run inside a `runWithTraceId(...)` wrapper (every
 *     HTTP request does) don't need to re-plumb the id through service
 *     boundaries. The DB column is `NOT NULL`, so if the caller didn't
 *     pass one and no ambient id is available we default to the
 *     sentinel `"untraced"` rather than forging a UUID — this keeps
 *     log-correlation honest.
 */

import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { DomainError } from '../errors/domain-error';
import { ErrorCodes, type ErrorCode } from '../errors/error-codes';
import { getTraceId } from '../infra/http/trace-context';
import { PrismaService } from '../infra/prisma/prisma.service';

/**
 * Hard ceiling on the JSON-serialized size of each snapshot side.
 * 64 KB matches the rule-of-thumb threshold where a single JSONB column
 * starts to noticeably affect `audit_log` heap pages and index scans.
 * Callers exceeding it are expected to persist the large object in the
 * module's own storage and audit a reference to it instead.
 */
export const MAX_PAYLOAD_BYTES = 64 * 1024;

/**
 * Sentinel trace id used when the caller did not supply one and no
 * ambient `runWithTraceId(...)` context is active. Must not look like a
 * real request id so log-correlation queries filter it out trivially.
 *
 * @internal exported for tests only.
 */
export const UNTRACED_SENTINEL = 'untraced';

/**
 * Shape of every audit log write, exposed at the module boundary so
 * callers can compose it inline without pulling in Prisma types.
 *
 * The model column names are `snake_case` at the DB layer; this API is
 * `camelCase` per the platform's naming convention (design §5).
 */
export interface AuditLogInput {
  /**
   * Dotted action code. Matches the permission code when the action is
   * permission-gated (e.g. `shipment.label.purchase`, `balance.debit`),
   * otherwise a kind-specific code that follows the same dotted
   * namespace.
   */
  action: string;

  /** Domain object the action targeted (`Shipment`, `User`, `Role`, ...). */
  targetType?: string;

  /** Primary key of the target, stringified (UUID or bigint). */
  targetId?: string;

  /**
   * Structural snapshot of the target *before* the action. `undefined`
   * for inserts. Must serialize to ≤ {@link MAX_PAYLOAD_BYTES}.
   */
  before?: unknown;

  /**
   * Structural snapshot of the target *after* the action. `undefined`
   * for deletes. Must serialize to ≤ {@link MAX_PAYLOAD_BYTES}.
   */
  after?: unknown;

  /**
   * Actor that triggered the action. `undefined` for background jobs
   * (cron reconciliation, outbox drainer, carrier webhooks).
   */
  actorUserId?: string;

  /**
   * Tenant scope. Required: `TenantScopedRepository` filters rely on
   * it, and every audit read path joins on it. System actions that
   * legitimately have no tenant context must pass the platform's own
   * tenant root id.
   */
  accountId: string;

  /** Remote IP captured at the transport boundary (Fastify trustProxy). */
  ipAddress?: string;

  /** Client user-agent header, truncated upstream. */
  userAgent?: string;

  /**
   * Correlation id; when omitted we fall back to the ambient value
   * exposed by {@link getTraceId}, then to {@link UNTRACED_SENTINEL}.
   */
  traceId?: string;
}

/**
 * Minimal surface of `Prisma.TransactionClient` we rely on. Typed as
 * a structural subset so consumers can pass either the full Prisma
 * transaction client or a repository-level wrapper that exposes the
 * same `auditLog.create` signature without us leaking the broader
 * Prisma model surface.
 *
 * We keep it internal — callers pass `Prisma.TransactionClient`
 * directly from their `$transaction` callback.
 */
type AuditCapableClient = Pick<Prisma.TransactionClient, 'auditLog'>;

@Injectable()
export class AuditLoggerService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Append a single audit entry. When `tx` is supplied the row is
   * written on the caller's transaction — this is the supported way
   * to satisfy §3.5's "audit row lives in the same tx as the domain
   * write" invariant: rollback of the caller's transaction
   * automatically rolls back the audit write, so a failed operation
   * never leaves a ghost audit row behind.
   *
   * Any insert failure (constraint violation, connection drop, size
   * overflow validated ahead of the write) is wrapped in a
   * `DomainError('AUDIT_WRITE_FAILED')` with the original error kept
   * as `cause` so the HTTP filter can chain the stack trace
   * (requirement 17.4 — the entry is *never* silently dropped).
   */
  async log(
    input: AuditLogInput,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    // Size-check both payload sides up front. Doing this before the
    // DB call keeps the failure mode deterministic (no partial work
    // in the caller's transaction) and avoids turning oversized
    // snapshots into opaque PG `invalid byte sequence` errors.
    const beforeJson = this.serializeSnapshot('before', input.before);
    const afterJson = this.serializeSnapshot('after', input.after);

    const traceId =
      (typeof input.traceId === 'string' && input.traceId.length > 0
        ? input.traceId
        : undefined) ??
      getTraceId() ??
      UNTRACED_SENTINEL;

    const client: AuditCapableClient = tx ?? this.prisma;

    // Build `data` piecewise so we emit Prisma's undefined-friendly
    // "field not provided" shape rather than an explicit `undefined`
    // (the generated client's input types reject `undefined` under
    // `exactOptionalPropertyTypes: true`).
    const data: Prisma.AuditLogCreateInput = {
      accountId: input.accountId,
      action: input.action,
      // `target_type` is NOT NULL at the DB layer, so coalesce to
      // an explicit sentinel when the caller has nothing useful.
      // Matches the convention the Phase-1 audit viewer (task 63.x)
      // will surface in its UI filter.
      targetType: input.targetType ?? 'Unknown',
      before: beforeJson,
      after: afterJson,
      traceId,
    };
    if (input.actorUserId !== undefined) data.actorUserId = input.actorUserId;
    if (input.targetId !== undefined) data.targetId = input.targetId;
    if (input.ipAddress !== undefined) data.ipAddress = input.ipAddress;
    if (input.userAgent !== undefined) data.userAgent = input.userAgent;

    try {
      await client.auditLog.create({ data });
    } catch (cause) {
      throw new AuditWriteFailedError(
        'Failed to persist audit log entry.',
        { action: input.action, accountId: input.accountId },
        cause,
      );
    }
  }

  /**
   * JSON-serialize a snapshot side with a hard byte cap. Returns
   * `Prisma.JsonNull` for `undefined` so the DB column round-trips
   * as NULL, matching the §2.11 contract ("`before` is NULL for
   * inserts; `after` is NULL for deletes").
   *
   * Throws `AUDIT_WRITE_FAILED` when the payload is not
   * JSON-serializable or exceeds {@link MAX_PAYLOAD_BYTES} — the two
   * cases a silent truncation would hide.
   */
  private serializeSnapshot(
    side: 'before' | 'after',
    value: unknown,
  ): Prisma.InputJsonValue | typeof Prisma.JsonNull {
    if (value === undefined || value === null) {
      return Prisma.JsonNull;
    }

    let serialized: string;
    try {
      serialized = JSON.stringify(value);
    } catch (cause) {
      throw new AuditWriteFailedError(
        `Audit log ${side} payload is not JSON-serializable.`,
        { side },
        cause,
      );
    }

    // `JSON.stringify` returns `undefined` for values it cannot
    // encode (e.g. a bare function reference). Treat that as
    // oversize-adjacent — we refuse to store a NULL in place of a
    // non-nullable snapshot the caller intended to attach.
    if (serialized === undefined) {
      throw new AuditWriteFailedError(
        `Audit log ${side} payload is not JSON-serializable.`,
        { side },
      );
    }

    const byteLength = Buffer.byteLength(serialized, 'utf8');
    if (byteLength > MAX_PAYLOAD_BYTES) {
      throw new AuditWriteFailedError(
        `Audit log ${side} payload exceeds ${MAX_PAYLOAD_BYTES} bytes ` +
          `(was ${byteLength}).`,
        { side, byteLength, limit: MAX_PAYLOAD_BYTES },
      );
    }

    // Round-trip through `JSON.parse` so Prisma sees a plain
    // `InputJsonValue` rather than a string. Parsing is safe
    // because we just produced the string ourselves.
    return JSON.parse(serialized) as Prisma.InputJsonValue;
  }
}

/**
 * Concrete `DomainError` subclass surfaced when the audit write fails.
 * Status 500 matches requirement 17.4 — the request cannot succeed if
 * its audit trail cannot be persisted.
 *
 * Exported so callers can `instanceof`-match and so tests can assert
 * the exact class, but the canonical way to detect this failure is
 * the `code` field (`AUDIT_WRITE_FAILED`) on the rethrown error.
 */
export class AuditWriteFailedError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.AUDIT_WRITE_FAILED;
  readonly httpStatus = 500;
}
