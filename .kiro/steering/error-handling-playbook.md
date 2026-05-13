# Error Handling Playbook

How errors flow through the Yadron platform — from domain logic to the user's screen.

## Error Taxonomy

```
DomainError (base — apps/api/src/errors/domain-error.ts)
├── AuthError          (AUTH_*)
├── HierarchyError     (HIERARCHY_*)
├── BalanceError       (BALANCE_*)
├── CarrierError       (CARRIER_*)
├── PaymentError       (PAYMENT_*)
├── RateError          (RATE_*)
├── QuotingError       (QUOTING_*)
├── ShipmentError      (SHIPMENT_*)
├── PermissionError    (ROLE_*, PERMISSION_*, USER_PERMISSION_*)
└── InvoicingError     (CFDI_*)
```

## DomainError Shape

```typescript
abstract class DomainError extends Error {
  abstract readonly code: ErrorCode;   // stable machine identifier
  abstract readonly httpStatus: number; // maps to HTTP response status
  readonly details?: Record<string, unknown>; // structured context
}
```

## Error Code Registry

All codes live in `apps/api/src/errors/error-codes.ts`. Adding a new code without updating the enum is a TypeScript compile error.

## HTTP Exception Filter

The global `HttpExceptionFilter` catches every thrown error and maps it:

| Error type | HTTP status | Envelope |
|-----------|-------------|----------|
| `DomainError` subclass | `error.httpStatus` | `{ ok: false, error: { code, message, details, traceId } }` |
| NestJS `HttpException` | exception status | Same envelope, code = `HTTP_<STATUS>` |
| Unknown `Error` | 500 | `{ ok: false, error: { code: 'INTERNAL_ERROR', message: 'Internal server error', traceId } }` |

### Rules

- Never expose stack traces to the client (5xx logs full stack server-side)
- Always include `traceId` so operators can correlate with Grafana/Sentry
- 4xx errors log at `debug` level; 5xx at `error` level
- Controllers never set status codes manually — the filter owns the mapping

## Carrier Errors

Carrier adapter failures are wrapped into `CarrierError` subclasses:

| Subclass | Meaning | Retryable? |
|----------|---------|-----------|
| `CarrierTimeoutError` | Adapter exceeded 5s deadline | Yes (up to 2 retries) |
| `CarrierRateLimitError` | Carrier API returned 429 | Yes (exponential backoff) |
| `CarrierValidationError` | Bad input rejected by carrier | No |
| `CarrierAuthError` | OAuth token expired/invalid | Yes (refresh + retry once) |
| `CarrierPermanentError` | Carrier rejected definitively | No — triggers compensation |

## Compensation Pattern (Outbox Side-Effects)

When an outbox-driven operation fails permanently:

1. The outbox handler catches the permanent error
2. Runs the compensating transaction:
   - Credit back the debited balance (idempotency key: `<original-key>:compensate`)
   - Transition the entity to `EXCEPTION` state
   - Emit a compensation event (e.g., `shipment.exception`)
3. Logs at `error` level with full context
4. The compensation event triggers user notification (email/push)

### Idempotency Keys for Compensation

```
Original debit:  label-<quoteOptionId>
Compensation:    label-<quoteOptionId>:compensate
```

This ensures the compensation credit is applied exactly once even if the handler retries.

## Frontend Error Handling

1. `ApiError` class in `apps/web/src/api/client.ts` carries `status`, `code`, `message`, `details`
2. `error-handler.ts` maps `code` → i18n key → localized toast message
3. Special codes trigger specific flows:
   - `AUTH_PERM_VERSION_STALE` → refresh token → reload permissions
   - `AUTH_TOKEN_EXPIRED` → refresh token → retry request
   - `PERMISSION_DENIED` → redirect to /403
   - `RATE_LIMIT_EXCEEDED` → show "wait and retry" toast

## Rules Summary

1. **Services throw `DomainError` subclasses** for expected failures
2. **Never catch and swallow** — if truly ignoring: `logger.debug({ e }, 'ignored because …')`
3. **Never throw strings** — always typed error classes
4. **Controllers never handle errors** — the global filter does
5. **Carrier errors are always wrapped** — raw SDK errors never escape the adapter
6. **Compensation is transactional** — same-tx credit + state transition + audit
7. **Frontend localizes** — backend sends codes, frontend maps to user language
