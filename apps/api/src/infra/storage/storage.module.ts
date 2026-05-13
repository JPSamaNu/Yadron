/**
 * Global Storage module (task 5.3).
 *
 * Exposes {@link StorageService} as a global provider so every Nest
 * module can `constructor(private readonly storage: StorageService)`
 * without re-importing this module. Mirrors `PrismaModule` (task 3.1)
 * and `RedisModule` (task 5.1) — design §4.2 keeps infrastructure
 * globals out of feature modules' import lists.
 *
 * Requirement refs:
 *   - 14.6 — label PDFs and CFDI XML/PDF persistence go through
 *     `StorageService`.
 *   - 23.7 — the bucket's region is config-driven via
 *     `ConfigService#s3Region`; no region constants in this module.
 */

import { Global, Module } from '@nestjs/common';

import { ConfigModule } from '../config/config.module';

import { StorageService } from './storage.service';

@Global()
@Module({
  imports: [ConfigModule],
  providers: [StorageService],
  exports: [StorageService],
})
export class StorageModule {}
