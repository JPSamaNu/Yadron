/**
 * Global Outbox module (task 7.1).
 *
 * Exposes {@link OutboxPublisher} as a global provider so every Nest
 * feature module can `constructor(private readonly outbox:
 * OutboxPublisher)` without re-importing this module. Design §4.2
 * keeps the platform-core outbox service out of feature modules'
 * import lists — same pattern as `PrismaModule`, `RedisModule`,
 * `StorageModule`, `MailerModule`, `AuditModule`.
 *
 * Requirement refs:
 *   - 10.2 — the label-purchase transaction (and every other cross-
 *     system write) must insert its outbox row atomically with the
 *     domain change. The publisher registered here is the single way.
 *   - 24.3 — at-least-once delivery with idempotent consumers. The
 *     "at least once" half starts at the publisher; the drainer
 *     (task 7.2) owns the dispatch half.
 *
 * Design refs: §3.5 (transactional consistency with the caller's
 * domain write), §4.2 (`src/outbox`), §2.12 (outbox entity shape).
 */

import { Global, Module } from '@nestjs/common';

import { OutboxDrainer } from './outbox-drainer.processor';
import { OutboxPublisher } from './outbox-publisher.service';

@Global()
@Module({
  providers: [OutboxPublisher, OutboxDrainer],
  exports: [OutboxPublisher, OutboxDrainer],
})
export class OutboxModule {}
