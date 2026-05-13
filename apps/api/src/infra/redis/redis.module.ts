/**
 * Global Redis module (task 5.1).
 *
 * Exposes {@link RedisService} as a global provider so every Nest module
 * can `constructor(private readonly redis: RedisService)` without
 * re-importing this module. Mirrors the `PrismaModule` pattern (task
 * 3.1) — design §4.2 keeps infrastructure globals out of feature
 * modules' import lists.
 *
 * Also registers the {@link RedisHealthController} at `/healthz/redis`.
 * Requirement 25.3 requires the readiness surface to exercise Redis;
 * wiring the controller here (rather than on the root `AppController`)
 * keeps all Redis-related code colocated under `infra/redis/` and lets
 * the sub-probe be deleted atomically with the service if Redis is ever
 * swapped out.
 *
 * The `REDIS_CLIENT` injection token defined in {@link ./redis.constants}
 * is reserved for future infrastructure (BullMQ queue registration in
 * task 5.2, the permission cache in Phase 2) that needs the raw
 * `ioredis` client — those consumers will add the matching provider
 * factory in their own module wiring.
 */

import { Global, Module } from '@nestjs/common';

import { ConfigModule } from '../config/config.module';

import { RedisHealthController } from './redis.health.controller';
import { RedisService } from './redis.service';

@Global()
@Module({
  imports: [ConfigModule],
  controllers: [RedisHealthController],
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}
