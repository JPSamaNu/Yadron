# `src/audit` — public contract

This is the surface the rest of the API depends on. Anything *not*
listed here is internal and can change without notice.

## Exports (via `./index.ts`)

```ts
export { AuditLoggerService, AuditWriteFailedError } from './audit-logger.service';
export { AuditModule } from './audit.module';
export type { AuditLogInput } from './audit-logger.service';
```

## `AuditLogInput`

```ts
interface AuditLogInput {
  action: string;           // dotted action code, matches permission codes where applicable
  targetType?: string;      // 'Shipment' | 'User' | 'Role' | 'CarrierRateCard' | ...
  targetId?: string;        // UUID / bigint stringified
  before?: unknown;         // NULL for inserts — JSONB, ≤ 64 KB serialized
  after?: unknown;          // NULL for deletes — JSONB, ≤ 64 KB serialized
  actorUserId?: string;     // UUID; omitted for background jobs
  accountId: string;        // tenant scope, required
  ipAddress?: string;
  userAgent?: string;
  traceId?: string;         // falls back to ambient `getTraceId()` then to `'untraced'`
}
```

Requirement 17.2 lists the fields every entry must carry. `occurredAt`
is populated by the DB `default now()` — callers do not pass it.

## `AuditLoggerService#log`

```ts
log(input: AuditLogInput, tx?: Prisma.TransactionClient): Promise<void>
```

* **Transactional participation (design §3.5).** When `tx` is provided
  the row is written on the caller's transaction. If the caller's
  outer transaction rolls back, the audit row rolls back with it — no
  ghost entries.
* **Standalone mode.** When `tx` is omitted the service writes through
  the ambient `PrismaService`. This is the right call for actions
  whose audit trail must persist even if the caller's own write
  path errored out (failed logins, permission denials on dangerous
  actions).
* **Trace id resolution order:** `input.traceId` → ambient
  `getTraceId()` → sentinel `'untraced'`. The DB column is `NOT NULL`.
* **Payload size cap:** `before` and `after` are each capped at 64 KB
  of JSON-serialized bytes (`MAX_PAYLOAD_BYTES`). Oversized or
  non-serializable payloads reject at call time with
  `AUDIT_WRITE_FAILED` — we never silently truncate.
* **Error contract (requirement 17.4):** any failure — DB insert
  error, serialization error, size overflow — rethrows
  `DomainError` with `code = 'AUDIT_WRITE_FAILED'`, `httpStatus = 500`,
  and the original error attached as `cause`. The global
  `HttpExceptionFilter` surfaces this to the client as the standard
  `ApiError` envelope.

## Immutability invariants

| Layer | Enforcement |
| --- | --- |
| Schema | `audit_log` table has no `UPDATE` triggers or mutable columns. |
| DB role | `REVOKE UPDATE, DELETE ON TABLE "audit_log" FROM PUBLIC;` in `20260510223637_audit_log/migration.sql`. Operators re-apply `REVOKE ... FROM <app_role>` where the app role differs from the migrator. |
| Application | Only `AuditLoggerService` calls `prisma.auditLog.create`. Reads land in a future viewer service (Phase 1 task 63.x). |

## Related requirements

* **17.1** — the logger records every dangerous / balance / CFDI /
  permission-change / successful-auth action.
* **17.2** — the input shape above matches the column set.
* **17.3** — append-only enforcement lives at the DB role; this
  service respects it by never issuing UPDATE or DELETE.
* **17.4** — inserts that fail surface `AUDIT_WRITE_FAILED`.

## Stability

Additive changes to `AuditLogInput` (new optional fields) are backward
compatible. Changes to the error code, the field names, or the
transactional semantics require a coordinated rollout across every
caller.
