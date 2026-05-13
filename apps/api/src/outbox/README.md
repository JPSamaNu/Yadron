# `src/outbox`

Transactional outbox for the Yadron API. Task 7.1 wires the
`OutboxPublisher` called by every cross-system write (label purchase,
CFDI timbrado, balance credit after payment, Shopify fulfillment
push, tracking event fan-out). Task 7.2 lands the BullMQ drainer
that polls unpublished rows and dispatches them to per-topic queues.

## What lives here

| File | Role |
| --- | --- |
| `outbox-publisher.service.ts` | `OutboxPublisher` — the single write path. Also re-exports `MAX_PAYLOAD_BYTES` and the `OutboxInsertInput` / `OutboxEventRow` shapes. |
| `outbox.module.ts` | `@Global()` Nest module that registers the service so feature modules don't re-import it. |
| `constants.ts` | Shared constants (the 64 KB payload ceiling). |
| `index.ts` | Public barrel. Everything outside this folder imports through it. |
| `CONTRACT.md` | Public contract — the surface the feature modules depend on. |

The persistence model lives in `prisma/schema.prisma::OutboxEvent`
and its migration
`prisma/migrations/20260510223806_outbox_event/migration.sql`.
The drainer (task 7.2) owns the mutable columns (`attempts`,
`published_at`, `last_error`) — this service only ever inserts.

## Usage

```ts
import { OutboxPublisher } from '../outbox';

@Injectable()
export class LabelPurchaseService {
  constructor(
    private readonly outbox: OutboxPublisher,
    private readonly prisma: PrismaService,
  ) {}

  async purchase(input: PurchaseInput): Promise<Shipment> {
    return this.prisma.$transaction(async (tx) => {
      // ... debit balance, insert shipment, mark the quote option
      // as materialized, write the audit row — all inside `tx` ...
      const shipment = await tx.shipment.create({ data: /* ... */ });

      // Emit the cross-system event inside the same transaction:
      // if anything below throws, the outbox row rolls back with
      // the domain write and we never leave a "ghost" event
      // pointing at a shipment that doesn't exist.
      await this.outbox.insert(
        {
          topic: 'shipment.requested_label',
          payload: { shipmentId: shipment.id },
          accountId: input.accountId,
        },
        tx,
      );

      return shipment;
    });
  }
}
```

Outside a transaction the second argument is simply omitted. That
path exists for background jobs that publish observability events
without a surrounding domain write — feature modules always pass `tx`.

## Topic naming

Topics are free-form dotted strings. The conventional shape is
`<subsystem>.<event>` and mirrors the BullMQ queue names in
`src/infra/queue/queue-names.ts`:

| Topic | Drained to | Requirement |
| --- | --- | --- |
| `shipment.requested_label` | `carrier` queue | 10.2 |
| `payment.succeeded` | `balance` path | 13.4 |
| `cfdi.timbrado.requested` | `cfdi` queue | 11.3 |
| `tracking.updated` | `tracking` queue + WS gateway | 14.2 |

Per-topic catalogs live in the module that owns the event — the
publisher intentionally does not enforce a closed enum so new
modules don't need to touch `src/outbox`. The drainer resolves the
topic-to-queue mapping at dispatch time.

## Mexican-Spanish domain vocabulary

Topics for fiscal events use the canonical Spanish terms
(`cfdi.timbrado.requested`, `guia.purchase`, `tarifa.override.apply`)
so the drainer's metrics align with the rest of the platform's
vocabulary. Technical column names stay in English.

## Non-goals

* **Dispatching events** — that's the drainer (task 7.2) plus
  per-topic workers living in feature modules.
* **Consumer idempotency** — workers deduplicate on the event's
  business key (the `idempotencyKey` field inside the payload for
  balance operations, the `shipmentId` for carrier calls, etc.).
  The publisher provides at-least-once delivery; idempotency is
  the consumer's contract (property 11 / requirement 24.3).
* **Read access to the outbox table** — out of scope. Operators
  who need to introspect events use `prisma studio` or the
  ops-level dashboard shipped in a later phase.

## Interactions with audit

`OutboxPublisher` and `AuditLoggerService` are two independent
append-only channels. Most domain writes hit both inside the same
transaction:

```ts
await this.prisma.$transaction(async (tx) => {
  const row = await tx.shipment.create({ data: /* ... */ });

  await this.outbox.insert(
    { topic: 'shipment.requested_label', payload: { shipmentId: row.id }, accountId: input.accountId },
    tx,
  );

  await this.auditLogger.log(
    {
      action: 'shipment.label.purchase',
      targetType: 'Shipment',
      targetId: row.id,
      after: row,
      accountId: input.accountId,
      actorUserId: input.actorUserId,
    },
    tx,
  );
});
```

If any of the three fails the driver rolls back all three — no
ghost outbox event, no ghost audit entry.
