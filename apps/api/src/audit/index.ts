/**
 * Public barrel for the `src/audit` module (task 6.1).
 *
 * Feature modules should import `AuditLoggerService` from
 * `@/audit` (or `../../audit`) — never from
 * `../../audit/audit-logger.service` — so the `boundaries/no-private`
 * ESLint rule keeps the module surface small.
 */

export { AuditLoggerService, AuditWriteFailedError } from './audit-logger.service';
export { AuditModule } from './audit.module';
export type { AuditLogInput } from './audit-logger.service';
