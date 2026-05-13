/**
 * `UsersModule` — wires the Users module providers and controllers
 * into the Nest DI graph (tasks 16.1 – 16.4).
 *
 * Design refs:
 *   - §3.2 — Users module public API: invite / accept / resend /
 *     revoke invitations, disable / enable users, group CRUD.
 *   - §4.2 — module layout (`src/modules/users/`).
 *
 * Dependencies:
 *   - `PrismaModule` (global) — the `$transaction` runner.
 *   - `AuditModule` (global) — audit writes for every mutation.
 *   - `MailerModule` (global) — invitation emails.
 *   - `ClockModule` — test-friendly time source used by the
 *     invitation + lifecycle + group services.
 *   - `AuthModule` — needed for `PasswordHasherService` (invite
 *     accept hashes the new password) and
 *     `RefreshTokenService` (disable + re-enable revoke family).
 *
 * `ConfigModule` is global and therefore not re-imported.
 */

import { Module } from '@nestjs/common';

import { ClockModule } from '../../core/clock/clock.module';
import { AuthModule } from '../auth/auth.module';

import { InvitationsController } from './controllers/invitations.controller';
import { UserGroupsController } from './controllers/user-groups.controller';
import { UsersController } from './controllers/users.controller';
import { InvitationRepository } from './repositories/invitation.repository';
import { UserGroupRepository } from './repositories/user-group.repository';
import { UsersModuleUserRepository } from './repositories/user.repository';
import { InvitationService } from './services/invitation.service';
import { UserGroupService } from './services/user-group.service';
import { UserLifecycleService } from './services/user-lifecycle.service';

@Module({
  imports: [ClockModule, AuthModule],
  controllers: [
    InvitationsController,
    UserGroupsController,
    UsersController,
  ],
  providers: [
    InvitationRepository,
    UserGroupRepository,
    UsersModuleUserRepository,
    InvitationService,
    UserGroupService,
    UserLifecycleService,
  ],
  exports: [
    InvitationService,
    UserGroupService,
    UserLifecycleService,
    UsersModuleUserRepository,
    UserGroupRepository,
    InvitationRepository,
  ],
})
export class UsersModule {}
