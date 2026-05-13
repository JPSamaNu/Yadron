# `src/outbox` — public contract

This is the surface the rest of the API depends on. Anything *not*
listed here is internal and can change without notice.

## Exports (via `./index.ts`)

```ts
export { OutboxPublisher, MAX_PAYLOAD_BYTES } from './outbox-publisher.service';
export { OutboxModule } from './outbox.module';
export type { OutboxInsertInput, OutboxEventRow } from './outbox-publisher.service';
```

## `OutboxInsertInput`

```ts
interface OutboxInsertInput {
  topic: string;             // dotted topic, non-empty (e.g. 'shipment.requested_label')
  payload: unknown;          // JSONB — must JSON-serialize to ≤ 64 KB
  accountId: string | null;  // tenant scope; null only for platform-scoped events
}
```

`id` and `createdAt` are populated by the DB (`BIGSERIAL` +
`default now()`) — callers never pass them. `attempts`,
`publishedAt`, and `lastError` are drainer-owned columns and cannot
be set through the publisher.

## `OutboxEventRow`

```ts
interface OutboxEventRow {
  id: bigint;
  topic: string;
  createdAt: Date;
}
```

Narrow by design — the drainer owns the mutable columns. Callers
that need more should query the row themselves.

## `OutboxPublisher#insert`

```ts
insert(input: OutboxInsertInput, tx?: Prisma.TransactionClient): Promise<OutboxEventRow>
```

* **Transactional participation (design §3.5).** When `tx` is
  supplied the row is written on the caller's transaction. If the
  caller's outer transaction rolls back, the outbox row rolls back
  with it — no ghost events pointing at state that doesn't exist.
  This is the supported path for every domain write that triggers
  a side effect (label purchase, CFDI stamping, balance credit
  after payment, Shopify fulfillment push).
* **Standalone mode.** When `tx` is omitted the service writes
  through the ambient `PrismaService`. Intended for platform-level
  observability events emitted outside a larger transaction.
* **Payload size cap.** Payloads are capped at 64 KB of
  JSON-serialized bytes (`MAX_PAYLOAD_BYTES`). Oversized or
  non-serializable payloads reject at call time with `TypeError` /
  `RangeError` — we never silently truncate. Large blobs should be
  persisted out-of-band (S3, module-local table) and the outbox
  event should ship a reference.
* **Topic validation.** Topics must be non-empty strings; no
  further validation. The drainer maps topics to BullMQ queues at
  dispatch time, so an unknown topic surfaces there as a routing
  error rather than here as a publication error — topics are a
  per-module concern (design §4.2 note on `src/outbox`).
* **Error propagation.** Underlying Prisma errors are *not*
  wrapped in a `DomainError`: outbox writes always happen inside
  the caller's `$transaction`, and the driver needs the raw error
  to trigger rollback. Programmer-error rejections (bad topic,
  non-serializable payload, oversize payload) throw `TypeError` /
  `RangeError` to surface in tests and fail fast in CI.

## Invariants

| Layer | Enforcement |
| --- | --- |
| Schema | `outbox_event.topic` and `outbox_event.payload` are `NOT NULL`. `id` is `BIGSERIAL`; `created_at` defaults to `now()`. |
| Transactional outbox (design §3.5) | Domain write + `OutboxPublisher.insert` run inside the same `prisma.$transaction(...)` callback. Drainer polls unpublished rows and sets `published_at` on dispatch. |
| Application | Only `OutboxPublisher` calls `prisma.outboxEvent.create`. Reads / updates land in the drainer (task 7.2). |

## Related requirements

* **10.2** — the label-purchase transaction inserts an
  `OutboxEvent` with topic `shipment.requested_label` atomically
  with the domain change.
* **24.3** — at-least-once delivery with idempotent consumers.
  Atomic insertion is the publisher's half of the contract; the
  drainer + per-topic worker idempotency complete the guarantee.

## Stability

Additive changes to `OutboxInsertInput` (new optional fields) are
backward compatible. Changes to the error kinds, field names, or
transactional semantics require a coordinated rollout across every
caller.
