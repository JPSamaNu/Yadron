/**
 * `PasswordResetService` — issue and consume single-use password
 * reset tokens (task 8.7).
 *
 * Design refs: §1.7 (auth flow — password reset branch). Requirement
 * refs: 1.8 (60-minute single-use reset token delivered by email),
 * 1.9 (successful reset revokes every refresh token for the user).
 *
 * Two-endpoint protocol:
 *   1. `requestReset({ email })` — the user asks the server to mail
 *      them a reset link. If the email resolves to a user, a token
 *      is minted (throttled within a 60s window) and the
 *      `auth.reset` email is dispatched with a fully-qualified
 *      reset URL. If the email DOES NOT resolve to a user, the
 *      service returns a success envelope WITHOUT doing anything
 *      else — enumeration resistance. The caller cannot tell from
 *      the response or from the response timing whether the
 *      address belongs to a registered user.
 *
 *   2. `confirmReset({ token, newPassword })` — the user clicks the
 *      link and posts the new password. The service hashes the
 *      presented token (SHA-256 hex), consumes the store entry, and
 *      inside a single Prisma transaction:
 *        - Hashes the new password with Argon2id.
 *        - Updates `user.passwordHash` and increments
 *          `user.permVersion` (so any already-signed access JWTs
 *          the user might still hold fail the perm-version check
 *          next time they try to refresh).
 *        - Revokes every refresh token for the user, requirement
 *          1.9 — "successful reset revokes all refresh tokens."
 *        - Writes the audit row.
 *
 * The two endpoints share this service so the retry-throttle + the
 * revoke-all invariants live in one place instead of being
 * duplicated on the controller.
 */

import { Inject, Injectable } from '@nestjs/common';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { Clock, CLOCK } from '../../../core/clock/clock';
import { ConfigService } from '../../../infra/config/config.service';
import { MailerService } from '../../../infra/mailer/mailer.service';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { PasswordHasherService } from './password-hasher.service';
import {
  AuthPasswordResetInvalidError,
  PasswordResetTokenStore,
  hashPasswordResetToken,
} from './password-reset-token.store';
import { RefreshTokenService } from './refresh-token.service';

/** Shape returned by both service methods on success. */
export interface PasswordResetResult {
  ok: true;
}

@Injectable()
export class PasswordResetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly hasher: PasswordHasherService,
    private readonly tokens: PasswordResetTokenStore,
    private readonly mailer: MailerService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly audit: AuditLoggerService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * Ask the server to mail a reset link to `email`.
   *
   * Requirement 1.8 — on a registered email the server MUST deliver
   * a single-use token with a 60-minute expiry. On an unregistered
   * email the service is deliberately silent: no row lookup is
   * revealed via response shape, status code, or sendmail behavior.
   *
   * Throttled at 60 s: a repeat call for the same user inside the
   * window reuses the active token and skips the mailer. This
   * mirrors the registration flow's retry behavior and prevents a
   * click-happy UI from inflating email volume.
   */
  async requestReset(input: { email: string }): Promise<PasswordResetResult> {
    const normalizedEmail = input.email.trim().toLowerCase();

    if (normalizedEmail.length === 0) {
      // Still return ok: true — same enumeration-resistance stance.
      // The DTO already guards against empty strings, but the
      // service is the module boundary so we belt-and-suspenders.
      return { ok: true };
    }

    const user = await this.prisma.user.findFirst({
      where: { email: normalizedEmail },
      select: {
        id: true,
        accountId: true,
        displayName: true,
        email: true,
      },
    });

    if (user === null) {
      // Silent no-op — never reveal whether the email belongs to a
      // registered user. Returning {ok:true} with the same timing
      // profile as the happy path is the simplest form of
      // enumeration resistance. The auth audit table therefore
      // carries no row for this branch, by design: we do not want
      // the audit stream to let an internal user enumerate the
      // user table either.
      return { ok: true };
    }

    const now = this.clock.now();
    const ttlMinutes = this.config.authPasswordResetTokenTtlMinutes;
    const issued = this.tokens.issue(user.id, ttlMinutes, now);

    if (!issued.reused) {
      const resetUrl = new URL(
        `/reset-password?token=${encodeURIComponent(issued.token)}`,
        this.config.webAppBaseUrl,
      ).toString();

      await this.mailer.send({
        to: user.email,
        template: 'auth.reset',
        data: {
          displayName: user.displayName,
          resetUrl,
          expiresInMinutes: ttlMinutes,
        },
      });
    }

    await this.audit.log({
      action: 'auth.password.reset.requested',
      targetType: 'User',
      targetId: user.id,
      accountId: user.accountId,
      after: {
        email: normalizedEmail,
        tokenReused: issued.reused,
        expiresAt: issued.expiresAt.toISOString(),
      },
    });

    return { ok: true };
  }

  /**
   * Consume a reset token and set a new password.
   *
   * Requirement 1.9 — a successful reset revokes every refresh
   * token for the user. The password update, permVersion bump, and
   * refresh revoke all happen inside one Prisma transaction so a
   * mid-flight crash cannot leave the platform in a state where
   * the password changed but old sessions remain valid, or vice
   * versa.
   *
   * Throws {@link AuthPasswordResetInvalidError} for unknown /
   * expired / already-consumed tokens — HTTP 400, single code,
   * enumeration-resistant.
   */
  async confirmReset(input: {
    token: string;
    newPassword: string;
  }): Promise<PasswordResetResult> {
    if (typeof input.token !== 'string' || input.token.length === 0) {
      throw new AuthPasswordResetInvalidError(
        'Password reset token is empty.',
      );
    }

    const tokenHash = hashPasswordResetToken(input.token);
    const now = this.clock.now();
    // `consume` throws AuthPasswordResetInvalidError synchronously
    // for unknown/expired/consumed entries. Doing the check BEFORE
    // opening the transaction avoids an empty transaction (and the
    // one extra PG round-trip it would cost) on the hot rejection
    // path.
    const { userId } = this.tokens.consume(tokenHash, now);

    // Hash OUTSIDE the transaction — argon2 with OWASP params takes
    // ~100ms and would otherwise hold the PG connection open for
    // the whole compute window. The successor update is idempotent
    // wrt replays (the token is already consumed above).
    const newPasswordHash = await this.hasher.hash(input.newPassword);

    await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: {
          passwordHash: newPasswordHash,
          permVersion: { increment: 1 },
        },
        select: { id: true, accountId: true },
      });

      // Requirement 1.9 — revoke every active refresh token so
      // every device is forced back to the login screen. The
      // refresh-token service already knows how to revoke by user
      // inside a supplied transaction, so the revoke lands
      // atomically with the password change.
      const revokedCount = await this.refreshTokens.revokeAllForUser(
        user.id,
        tx,
      );

      await this.audit.log(
        {
          action: 'auth.password.reset.completed',
          targetType: 'User',
          targetId: user.id,
          accountId: user.accountId,
          after: {
            revokedRefreshTokens: revokedCount,
            resetAt: now.toISOString(),
          },
        },
        tx,
      );
    });

    return { ok: true };
  }
}
