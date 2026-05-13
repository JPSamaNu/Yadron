/**
 * `OutboxPublisher` — single entry point for every transactional
 * outbox write on the platform (task 7.1, requirements 10.2 + 24.3).
 *
 * Design refs:
 *   - §3.5 — every state change that causes a side effect outside the
 *     DB writes both the domain row and an `outbox_event` row in the
 *     *same* transaction. Rollback of the caller's `$transaction`
 *     takes the event with it, so a failed domain write can never
 *     leave a ghost event pointing at state that doesn't exist.
 *   - §4.2 (`src/outbox`) — module boundary.
 *   - §2.12 — the `OutboxEvent` shape backed by this service.
 *
 * Requirement refs:
 *   - 10.2 — the label-purchase transaction (and every other cross-
 *     system write) must insert its outbox row atomically with the
 *     domain change. This service is the single way that happens.
 *   - 24.3 — at-least-once delivery plus idempotent consumers. The
 *     "at least once" half starts here: once the row is committed,
 *     the drainer (task 7.2) guarantees it ships.
 *
 * Design notes:
 *   - Topics are free-form strings. We validate only that they are
 *     non-empty — the drainer routes each topic to a BullMQ queue
 *     (`QueueNames` in `infra/queue/queue-names.ts`) and per-module
 *     topic catalogs will land as those modules do. Over-restricting
 *     here would force every new module to edit a shared union.
 *   - `accountId` is typed as `string | null` at the wire level
 *     because the `outbox_event.account_id` column is nullable for
 *     platform-scoped events (cron reconciliation, health beacons).
 *     Feature modules should pass a real tenant id — the drainer
 *     keys its metrics on it — but we don't enforce that here.
 *   - Payload size is capped at the same 64 KB as audit snapshots.
 *     Oversize or non-serializable payloads reject at call time so
 *     the caller's transaction never touches the DB with invalid
 *     data. Callers that need to ship a larger blob should persist
 *     it out-of-band and publish a reference.
 */

import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../infra/prisma/prisma.service';

import { MAX_PAYLOAD_BYTES } from './constants';

export { MAX_PAYLOAD_BYTES } from './constants';

/**
 * Shape of a single outbox write. `accountId` is required on the
 * wire (callers are expected to know the tenant scope); pass `null`
 * explicitly for platform-scoped events.
 *
 * The column names on `outbox_event` are `snake_case`; this API is
 * `camelCase` per the platform's naming convention (design §5).
 */
export interface OutboxInsertInput {
  /**
   * Dotted topic name. Matches the BullMQ routing key the drainer
   * uses — e.g. `shipment.requested_label`, `payment.succeeded`,
   * `cfdi.timbrado.requested`, `tracking.updated`. Validated only
   * as "non-empty"; the drainer maps topics to queues at dispatch
   * time, so an unknown topic surfaces there as a routing error.
   */
  topic: string;

  /**
   * Opaque payload for the consumer. Must be JSON-serializable and
   * ≤ {@link MAX_PAYLOAD_BYTES}. Workers decode the shape they
   * expect; this service does not introspect it.
   */
  payload: unknown;

  /**
   * Tenant scope. Nullable at the DB level for system events that
   * legitimately have no tenant context (cron reconciliation). In
   * practice feature modules always pass the tenant root id.
   */
  accountId: string | null;
}

/**
 * Minimal surface of `Prisma.TransactionClient` we rely on. Typed
 * structurally so consumers can pass either the full transaction
 * client or an equivalent test double without us leaking the
 * broader Prisma model surface onto the publisher's signature.
 */
type OutboxCapableClient = Pick<Prisma.TransactionClient, 'outboxEvent'>;

/**
 * Row shape returned on a successful insert. Intentionally narrow —
 * the drainer owns the full mutable column set (`attempts`,
 * `publishedAt`, `lastError`). Callers that need more should query
 * the row themselves.
 */
export interface OutboxEventRow {
  /**
   * `BigInt` autoincrement primary key. Exposed as its native JS
   * type so consumers can pass it back into Prisma queries without
   * string coercion; JSON serialization at the HTTP boundary is a
   * non-concern for outbox rows (they're never surfaced to users).
   */
  id: bigint;
  topic: string;
  createdAt: Date;
}

@Injectable()
export class OutboxPublisher {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Insert a single outbox event. When `tx` is supplied the row is
   * written on the caller's transaction — this is the supported
   * way to satisfy §3.5's "outbox row lives in the same tx as the
   * domain write" invariant: rollback of the caller's outer
   * `$transaction` automatically rolls back the outbox insert, so a
   * failed operation never leaves a ghost event behind.
   *
   * When `tx` is omitted the insert runs on the ambient
   * `PrismaService`. That path exists for background workers that
   * publish observability events outside a larger transaction; the
   * normal domain-write callers always pass `tx`.
   *
   * This method intentionally does not catch the underlying Prisma
   * error. Outbox writes always happen inside the caller's
   * `$transaction`; the driver needs the raw error to propagate so
   * it can trigger rollback. If we wrapped it in a `DomainError`
   * here the caller would have to `.cause`-unwrap it just to let
   * Prisma unwind the transaction — an extra layer for no benefit.
   */
  async insert(
    input: OutboxInsertInput,
    tx?: Prisma.TransactionClient,
  ): Promise<OutboxEventRow> {
    this.assertTopic(input.topic);
    const payload = this.serializePayload(input.payload);

    const client: OutboxCapableClient = tx ?? this.prisma;

    const row = await client.outboxEvent.create({
      data: {
        topic: input.topic,
        payload,
        accountId: input.accountId,
      },
      // Return only the narrow public row shape. `attempts`,
      // `publishedAt`, `lastError` are drainer-owned.
      select: { id: true, topic: true, createdAt: true },
    });

    return row;
  }

  /**
   * Reject empty topics at call time. The column is `NOT NULL` but
   * not `CHECK (length > 0)` — and a silent empty string would make
   * the drainer's BullMQ routing fail in a far less helpful place.
   */
  private assertTopic(topic: string): void {
    if (typeof topic !== 'string' || topic.length === 0) {
      throw new TypeError('OutboxPublisher.insert: topic must be a non-empty string.');
    }
  }

  /**
   * JSON-encode the payload with a hard byte cap. Returns a value
   * Prisma can store into a `jsonb` column; rejects at call time on
   * the two failure modes silent truncation would hide —
   * non-serializable input and oversize payloads.
   *
   * We use `TypeError` / `RangeError` rather than a `DomainError`
   * because these are programmer errors (the caller handed us a
   * payload we cannot ship), not runtime domain conditions. They
   * shouldn't surface as 4xx/5xx envelopes — they should show up in
   * tests and crash early in CI.
   */
  private serializePayload(value: unknown): Prisma.InputJsonValue {
    if (value === undefined) {
      throw new TypeError(
        'OutboxPublisher.insert: payload must not be undefined.',
      );
    }

    let serialized: string;
    try {
      serialized = JSON.stringify(value);
    } catch (cause) {
      // `JSON.stringify` throws on circular references and on
      // values that implement a `toJSON` that itself throws
      // (BigInt doesn't — it triggers a TypeError synchronously,
      // see below). Wrap the cause for debuggability.
      throw new TypeError(
        `OutboxPublisher.insert: payload is not JSON-serializable (${(cause as Error).message}).`,
      );
    }

    // `JSON.stringify` returns `undefined` for inputs it cannot
    // encode (a bare function reference, `Symbol`, etc.). We refuse
    // to store a NULL under a non-nullable `jsonb` column.
    if (serialized === undefined) {
      throw new TypeError(
        'OutboxPublisher.insert: payload is not JSON-serializable.',
      );
    }

    const byteLength = Buffer.byteLength(serialized, 'utf8');
    if (byteLength > MAX_PAYLOAD_BYTES) {
      throw new RangeError(
        `OutboxPublisher.insert: payload exceeds ${MAX_PAYLOAD_BYTES} bytes (was ${byteLength}). ` +
          'Persist large payloads out-of-band and publish a reference instead.',
      );
    }

    // Round-trip through `JSON.parse` so Prisma sees a plain
    // `InputJsonValue` rather than a string. Parsing is safe
    // because we just produced the string ourselves.
    return JSON.parse(serialized) as Prisma.InputJsonValue;
  }
}
