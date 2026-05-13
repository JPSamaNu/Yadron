/**
 * `UserLifecycleService` — disable / re-enable sub-users (task 16.2).
 *
 * Design refs: §3.2 (Users module owns user lifecycle), §3.4
 * (`permVersion` bump invalidates outstanding access JWTs).
 *
 * Requirement refs:
 *   - 4.3 — disabling a user sets `disabledAt`; subsequent permission
 *     resolutions return `DENY / USER_DISABLED`.
 *   - 4.4 — re-enabling clears `disabledAt` and bumps `permVersion`
 *     so any cached principal or in-flight access token is refreshed
 *     on the next request.
 *   - 5.6 — every permission-affecting change increments `permVersion`;
 *     the permission guard's freshness check rejects stale JWTs until
 *     the client exchanges them at `/auth/refresh`.
 *   - 5.3.1 — `USER_DISABLED` is a first-class resolver branch, so
 *     disabling a user immediately blocks every resource access
 *     without touching the role graph.
 *
 * On disable:
 *   1. Flip `disabledAt = now` + increment `permVersion` (single
 *      atomic UPDATE, the repository keeps them in one statement so a
 *      partial write can't leave a ghost disabled user without the
 *      matching version bump).
 *   2. Revoke every active refresh token for the user — any device
 *      holding a refresh cookie is forced back to the login screen on
 *      its next attempt. Done via `RefreshTokenService.revokeAllForUser`
 *      inside the same Prisma transaction.
 *   3. Write the audit row on the same transaction so a rollback leaves
 *      no ghost audit entry.
 *
 * On re-enable:
 *   1. Clear `disabledAt` + bump `permVersion` atomically (matches the
 *      disable semantics — the version bump guarantees that any access
 *      JWT minted while the user was disabled, or any cached "disabled"
 *      principal, becomes immediately stale).
 *   2. Revoke every active refresh token. The task brief explicitly
 *      calls out that re-enabled users must have their old refresh
 *      tokens invalidated: a refresh token issued before disable should
 *      never silently revive a session after the operator re-enables
 *      the user.
 *   3. Write the audit row on the same transaction.
 */

import { Inject, Injectable } from '@nestjs/common';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { Clock, CLOCK } from '../../../core/clock/clock';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { RefreshTokenService } from '../../auth/services/refresh-token.service';

import {
  UserAlreadyDisabledError,
  UserAlreadyEnabledError,
  UserNotFoundError,
} from '../domain/errors';
import { UsersModuleUserRepository } from '../repositories/user.repository';

/**
 * Shape returned by `disable` / `enable`. Carries the fresh
 * `permVersion` so the controller can surface it in the response body
 * — admin UIs can use it to confirm the invalidation took effect.
 */
export interface UserLifecycleResult {
  readonly userId: string;
  readonly disabledAt: Date | null;
  readonly permVersion: number;
  readonly revokedRefreshTokenCount: number;
}

/**
 * Caller context passed to every lifecycle method. Distilled so the
 * controller only forwards what the service needs for the audit row.
 */
export interface UserLifecycleActor {
  readonly userId: string;
  readonly accountId: string;
  readonly tenantRootId: string;
}

@Injectable()
export class UserLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersModuleUserRepository,
    private readonly refreshTokens: RefreshTokenService,
    private readonly audit: AuditLoggerService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * Disable a user. Idempotent-adjacent: a repeat call on an
   * already-disabled user surfaces `UserAlreadyDisabledError` so the
   * audit log doesn't record a redundant disable event. Operators
   * that want silent idempotency can catch the error.
   */
  async disable(input: {
    userId: string;
    actor: UserLifecycleActor;
    reason?: string;
  }): Promise<UserLifecycleResult> {
    const now = this.clock.now();

    return this.prisma.$transaction(async (tx) => {
      const user = await this.users.findLifecycleById(input.userId, tx);
      if (user === null) {
        throw new UserNotFoundError(
          `User ${input.userId} not found.`,
          { userId: input.userId },
        );
      }
      if (user.disabledAt !== null) {
        throw new UserAlreadyDisabledError(
          `User ${input.userId} is already disabled.`,
          { userId: input.userId, disabledAt: user.disabledAt.toISOString() },
        );
      }

      const updated = await this.users.disable(user.id, now, tx);

      // Revoke every active refresh token in the same tx so a rollback
      // (e.g. audit insert failure below) leaves the token table in
      // its pre-disable state. Safe to call when the user has zero
      // refresh tokens — returns 0.
      const revokedRefreshTokenCount =
        await this.refreshTokens.revokeAllForUser(user.id, tx);

      await this.audit.log(
        {
          action: 'user.disabled',
          targetType: 'User',
          targetId: user.id,
          accountId: user.accountId,
          actorUserId: input.actor.userId,
          before: {
            disabledAt: null,
            permVersion: user.permVersion,
          },
          after: {
            disabledAt: now.toISOString(),
            permVersion: updated.permVersion,
            revokedRefreshTokenCount,
            reason: input.reason ?? null,
          },
        },
        tx,
      );

      return {
        userId: user.id,
        disabledAt: now,
        permVersion: updated.permVersion,
        revokedRefreshTokenCount,
      };
    });
  }

  /**
   * Re-enable a previously disabled user. Clears `disabledAt`, bumps
   * `permVersion`, revokes any refresh tokens that may still exist
   * from before the disable (defense in depth — disable already
   * revoked them, but a later retroactive import / migration might
   * have created new rows).
   */
  async enable(input: {
    userId: string;
    actor: UserLifecycleActor;
    reason?: string;
  }): Promise<UserLifecycleResult> {
    return this.prisma.$transaction(async (tx) => {
      const user = await this.users.findLifecycleById(input.userId, tx);
      if (user === null) {
        throw new UserNotFoundError(
          `User ${input.userId} not found.`,
          { userId: input.userId },
        );
      }
      if (user.disabledAt === null) {
        throw new UserAlreadyEnabledError(
          `User ${input.userId} is already enabled.`,
          { userId: input.userId },
        );
      }

      const updated = await this.users.enable(user.id, tx);

      // Revoke any remaining active refresh token families so a
      // stale cookie from before the disable cannot silently resume
      // a session post-enable.
      const revokedRefreshTokenCount =
        await this.refreshTokens.revokeAllForUser(user.id, tx);

      await this.audit.log(
        {
          action: 'user.enabled',
          targetType: 'User',
          targetId: user.id,
          accountId: user.accountId,
          actorUserId: input.actor.userId,
          before: {
            disabledAt: user.disabledAt.toISOString(),
            permVersion: user.permVersion,
          },
          after: {
            disabledAt: null,
            permVersion: updated.permVersion,
            revokedRefreshTokenCount,
            reason: input.reason ?? null,
          },
        },
        tx,
      );

      return {
        userId: user.id,
        disabledAt: null,
        permVersion: updated.permVersion,
        revokedRefreshTokenCount,
      };
    });
  }
}
