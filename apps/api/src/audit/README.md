# `src/audit`

Append-only audit trail for the Yadron API. Task 6.1 wires the
`AuditLoggerService` called by every permission-gated, fiscally
relevant, or authentication-adjacent action (design §4.2, requirement
17.1).

## What lives here

| File | Role |
| --- | --- |
| `audit-logger.service.ts` | `AuditLoggerService` — the single write path. Also exports `AuditWriteFailedError` and the `AuditLogInput` shape. |
| `audit.module.ts` | `@Global()` Nest module that registers the service so feature modules don't re-import it. |
| `index.ts` | Public barrel. Everything outside this folder imports through it. |
| `CONTRACT.md` | Public contract — the surface the feature modules depend on. |

The persistence model lives in `prisma/schema.prisma::AuditLog` and its
migration `prisma/migrations/20260510223637_audit_log/migration.sql`.
The migration REVOKEs `UPDATE` / `DELETE` on `audit_log` so the insert
only invariant is DB-enforced (requirement 17.3) — this service is the
only component expected to INSERT.

## Usage

```ts
import { AuditLoggerService } from '../audit';

@Injectable()
export class LabelPurchaseService {
  constructor(
    private readonly auditLogger: AuditLoggerService,
    private readonly prisma: PrismaService,
  ) {}

  async purchase(input: PurchaseInput): Promise<Shipment> {
    return this.prisma.$transaction(async (tx) => {
      const shipment = await tx.shipment.create({ data: /* ... */ });

      // Audit the action inside the same transaction: if anything
      // below throws, the audit row rolls back with the domain write
      // and we never leave a "ghost" entry pointing at a shipment
      // that doesn't exist.
      await this.auditLogger.log(
        {
          action: 'shipment.label.purchase',
          targetType: 'Shipment',
          targetId: shipment.id,
          after: shipment,
          actorUserId: input.actorUserId,
          accountId: input.accountId,
          ipAddress: input.ipAddress,
          userAgent: input.userAgent,
          // traceId omitted — picked up from the ambient
          // `runWithTraceId` context set by the HTTP middleware.
        },
        tx,
      );

      return shipment;
    });
  }
}
```

Outside a transaction the second argument is simply omitted and the
service writes through the ambient `PrismaService`. This is the right
call for actions whose failure must be recorded even if the domain
write succeeded (failed login attempts, permission checks that end
in `DENY` for dangerous actions — Phase 1 tasks).

## Trace correlation

Every HTTP request runs inside a `runWithTraceId(...)` block so
`getTraceId()` is available deep in the call stack (see
`src/infra/http/trace-context.ts`). When a caller omits `traceId` the
service falls back to the ambient id first, then to the sentinel
`"untraced"` so the `audit_log.trace_id NOT NULL` constraint never
blocks a legitimate write. Cron jobs and the outbox drainer should
wrap their unit of work in `runWithTraceId(randomUUID(), ...)` so
their rows still correlate with the JSON log lines they emit.

## Mexican-Spanish domain vocabulary

Audit rows for fiscal events use the canonical Spanish terms in the
`action` column (e.g. `cfdi.timbrado.requested`, `guia.purchase`,
`tarifa.override.apply`) so the backoffice filter doesn't need an
English↔Spanish translation layer. Technical columns stay in English.

## Non-goals

* Reading audit entries — that belongs to `src/modules/reports` in
  Phase 1 (task 63.x), gated by `audit.log.read`.
* Stream / WebSocket fan-out — outbox events on `audit.*` topics are
  the supported consumer channel for real-time observers.
* Retention / archival — Phase 4 scope; audit rows stay hot today.
