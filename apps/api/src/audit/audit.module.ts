/**
 * Global Audit module (task 6.1).
 *
 * Exposes {@link AuditLoggerService} as a global provider so every Nest
 * feature module can `constructor(private readonly auditLogger:
 * AuditLoggerService)` without re-importing this module. Design §4.2
 * keeps the platform-core audit service out of feature modules' import
 * lists — same pattern as `PrismaModule`, `RedisModule`,
 * `StorageModule`, `MailerModule`.
 *
 * Requirement refs:
 *   - 17.1 — the audit logger is the single entry point every dangerous
 *     / fiscal / permission action writes to.
 *   - 17.2 — the service captures the mandated field set on every entry.
 *   - 17.4 — a failed insert surfaces `AUDIT_WRITE_FAILED` to the caller.
 *
 * Design refs: §3.5 (transactional consistency with the caller's write),
 * §4.2 (`src/audit`), §2.11 (audit entity shape).
 */

import { Global, Module } from '@nestjs/common';

import { AuditLoggerService } from './audit-logger.service';

@Global()
@Module({
  providers: [AuditLoggerService],
  exports: [AuditLoggerService],
})
export class AuditModule {}
