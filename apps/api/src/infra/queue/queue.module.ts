/**
 * Global BullMQ `QueueModule` (task 5.2).
 *
 * Registers every queue named in {@link QUEUE_NAME_LIST} so that any
 * feature module can `constructor(@InjectQueue(QueueNames.X) private q: Queue)`
 * without re-importing BullMQ plumbing.
 *
 * Design refs:
 *   - §1.14 — BullMQ on Redis is the canonical async workstream bus.
 *     The six queues are: `outbox`, `carrier`, `cfdi`, `notifications`,
 *     `tracking`, `shopify`.
 *   - §4.2 — `infra/queue` owns BullMQ wiring; feature modules never
 *     construct `Queue` / `Worker` instances directly.
 *
 * Requirement refs:
 *   - 10.4 — paquetería operations run on a dedicated worker.
 *   - 11.3 — CFDI timbrado retries + idempotency on a background worker.
 *   - 14.2 — tracking event polling / normalization on a dedicated
 *     queue.
 *   - 24.3 — jobs must be idempotent and retried with exponential
 *     backoff (the policy itself is per-job; this module just wires up
 *     the queues).
 *
 * Connection strategy:
 *   - The task spec calls out that BullMQ workers need
 *     `maxRetriesPerRequest: null` / `enableReadyCheck: false`, but
 *     producers (what this module registers) do not. Even so we set
 *     `maxRetriesPerRequest: null` on the shared connection because the
 *     same connection options will be reused by workers in later tasks
 *     (CFDI timbrado in Phase 4, carrier polling in Phase 5), and
 *     tightening it now keeps a future misconfiguration from showing
 *     up as silent command retries.
 *   - We build a **dedicated** ioredis connection — NOT reused from
 *     `RedisService` — so BullMQ's connection-level tuning is isolated
 *     from the app's general-purpose Redis client (requirement: task
 *     description §Connection).
 *
 * Lazy-boot contract (matches `RedisModule`):
 *   - When `REDIS_URL` is unset the factory returns a placeholder
 *     connection with `lazyConnect: true` so `Queue` constructors don't
 *     open sockets and `/healthz` stays reachable in dev environments
 *     without Redis. Any actual producer call (`queue.add(...)`) will
 *     fail with a clear ioredis error the first time it's invoked —
 *     we deliberately prefer a deferred failure over a boot crash.
 */

import { BullModule } from '@nestjs/bullmq';
import { Global, Logger, Module } from '@nestjs/common';
import type { QueueOptions } from 'bullmq';

import { ConfigModule } from '../config/config.module';
import { ConfigService } from '../config/config.service';

import { QUEUE_NAME_LIST } from './queue-names';

/**
 * Build the shared BullMQ connection options from the validated env.
 *
 * Exported so unit tests can exercise both branches (REDIS_URL present
 * vs absent) without going through the full Nest bootstrap.
 *
 * @internal
 */
export function buildBullRootOptions(
  configService: ConfigService,
): QueueOptions {
  const redisUrl = configService.redisUrl;
  const prefix = configService.queuePrefix;

  if (redisUrl === undefined) {
    // Lazy no-op: the Queue constructor builds an ioredis client but
    // never opens a socket. Producer calls will reject fast once
    // someone tries to enqueue, but the process boots cleanly so
    // `/healthz`, OpenAPI, and unit tests remain reachable even when
    // Redis is unconfigured (same contract as `RedisService`).
    // `skipVersionCheck: true` prevents BullMQ from firing an `INFO`
    // probe during `waitUntilReady`, which would surface retry spam
    // before the caller ever reaches for a real op.
    return {
      connection: {
        host: '127.0.0.1',
        port: 6379,
        lazyConnect: true,
        enableOfflineQueue: false,
        enableReadyCheck: false,
        maxRetriesPerRequest: null,
      },
      prefix,
      skipVersionCheck: true,
    };
  }

  return {
    connection: {
      url: redisUrl,
      // Required for worker safety (blocking BRPOPLPUSH must not be
      // retried by ioredis) and harmless for producers. Setting it now
      // means the same connection config is reusable when workers land
      // in later phases.
      maxRetriesPerRequest: null,
    },
    prefix,
  };
}

/**
 * Static array of queue registration entries — one per canonical queue
 * name — consumed by `BullModule.registerQueue(...)`. Extracted to a
 * constant so we only iterate the name list once and the resulting
 * `DynamicModule` can be referenced from both `imports` and `exports`.
 */
const QUEUE_REGISTRATIONS = QUEUE_NAME_LIST.map((name) => ({ name }));

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService): QueueOptions => {
        const options = buildBullRootOptions(configService);
        if (configService.redisUrl === undefined) {
          // Use a local Logger instance so the warning is tagged with
          // the module name in the emitted pino line, matching the
          // convention from `RedisService`.
          new Logger(QueueModule.name).warn(
            'REDIS_URL is not configured — BullMQ queues are registered ' +
              'with a lazy-connect placeholder. Enqueue ops will fail ' +
              'until REDIS_URL is set and the API is restarted.',
          );
        }
        return options;
      },
    }),
    BullModule.registerQueue(...QUEUE_REGISTRATIONS),
  ],
  // Re-export `BullModule` so any feature module importing
  // `QueueModule` (implicitly, since it's `@Global()`) gets the queue
  // provider tokens wired up and can resolve `@InjectQueue(...)`
  // without adding BullMQ to its own `imports` list.
  exports: [BullModule],
})
export class QueueModule {}
