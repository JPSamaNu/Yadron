/**
 * `AccountsModule` — wires the accounts orchestrator, repository,
 * and depth-warning policy into the Nest DI graph (task 15.1+).
 *
 * Design refs:
 *   - §3.2 — public API: `AccountService.create`, `ancestorsOf`,
 *     `subtreeOf`, `moveSubtree`, `getSettings`, `updateSettings`;
 *     emits `account.created`, `account.moved`,
 *     `account.settings_updated` onto the transactional outbox.
 *   - §4.2 — module layout (`src/modules/accounts`).
 *
 * Dependencies:
 *   - `PrismaModule` (global) — the `$transaction` runner.
 *   - `AuditModule` (global) — audit writes for every mutation.
 *   - `OutboxModule` (global) — transactional event publication.
 *
 * The depth warning is wrapped in a factory so a future task can
 * swap the default literal for a tenant-scoped value read from a
 * settings table without touching any call site.
 */

import { Module } from '@nestjs/common';

import { AccountsController } from './controllers/accounts.controller';
import { AccountRepository } from './repositories/account.repository';
import {
  DEFAULT_SOFT_DEPTH_LIMIT,
  DepthWarningService,
} from './services/depth-warning.service';
import { AccountService } from './services/account.service';

@Module({
  controllers: [AccountsController],
  providers: [
    AccountRepository,
    AccountService,
    {
      provide: DepthWarningService,
      useFactory: (): DepthWarningService =>
        new DepthWarningService(DEFAULT_SOFT_DEPTH_LIMIT),
    },
  ],
  exports: [AccountService, AccountRepository, DepthWarningService],
})
export class AccountsModule {}
