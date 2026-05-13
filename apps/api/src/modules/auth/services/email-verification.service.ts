/**
 * `EmailVerificationService` — consume a verification token,
 * mark the user verified, grant the default `owner` role
 * (task 8.6).
 *
 * Design refs: §1.7 (email-verification flow). Requirement refs:
 * 1.1 (verify-on-click), 1.2 (default role assignment on verify),
 * 1.3 (idempotent-ish — a second click surfaces
 * `AUTH_EMAIL_VERIFICATION_INVALID` via the store's consumed-token
 * branch).
 *
 * Flow:
 *   1. Hash the presented token (SHA-256 hex — same canonical form
 *      the store keeps).
 *   2. Consume the entry atomically. Any negative outcome
 *      (unknown / expired / already-consumed) surfaces as
 *      `AuthEmailVerificationInvalidError` (HTTP 400).
 *   3. In a Prisma transaction:
 *      - Mark `user.verifiedAt = now`.
 *      - Look up the system `owner` role
 *        (`accountId IS NULL AND isSystem = true`).
 *      - Insert a `UserRole` row linking user → role IF one does
 *        not already exist (idempotent against a rare replay
 *        from the admin path).
 *      - Write an audit row.
 */

import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { Clock, CLOCK } from '../../../core/clock/clock';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  EmailVerificationTokenStore,
  hashEmailVerificationToken,
  AuthEmailVerificationInvalidError,
} from './email-verification-token.store';

/** Shape returned on a successful verify. */
export interface EmailVerificationResult {
  ok: true;
  userId: string;
}

@Injectable()
export class EmailVerificationService {
  private readonly logger = new Logger(EmailVerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: EmailVerificationTokenStore,
    private readonly audit: AuditLoggerService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async verify(presentedToken: string): Promise<EmailVerificationResult> {
    if (typeof presentedToken !== 'string' || presentedToken.length === 0) {
      throw new AuthEmailVerificationInvalidError(
        'Email verification token is empty.',
      );
    }

    const tokenHash = hashEmailVerificationToken(presentedToken);
    const now = this.clock.now();
    const { userId } = this.tokens.consume(tokenHash, now);

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: { verifiedAt: now },
        select: { id: true, accountId: true, verifiedAt: true },
      });

      // Find the system `owner` role. The partial unique index on
      // `role` (see migration 20260510223524_permissions) guarantees
      // at most one row exists for (code='owner', accountId=NULL,
      // isSystem=true) — findFirst is safe.
      const ownerRole = await tx.role.findFirst({
        where: {
          code: 'owner',
          accountId: null,
          isSystem: true,
        },
        select: { id: true },
      });

      if (ownerRole === null) {
        // Seed missing — the migration + seed invariants kept this
        // impossible in practice, but the fallback emits a loud log
        // line and throws the generic invalid-token error so the
        // user sees a retryable 400 rather than a leaky 500.
        this.logger.error(
          'System role `owner` missing; seed has not run. ' +
            'Email verification cannot grant default role.',
        );
        throw new AuthEmailVerificationInvalidError(
          'Server configuration error; please contact support.',
        );
      }

      // Idempotent grant — prior verify for the same user never
      // re-reaches this branch (the token is already consumed), but
      // an operational replay from the admin path might. The
      // composite PK on `UserRole` (user_id + role_id) means
      // `createMany({ skipDuplicates: true })` is a safe no-op when
      // the row already exists.
      await tx.userRole.createMany({
        data: [
          {
            userId: user.id,
            roleId: ownerRole.id,
          },
        ],
        skipDuplicates: true,
      });

      await this.audit.log(
        {
          action: 'auth.email.verified',
          targetType: 'User',
          targetId: user.id,
          accountId: user.accountId,
          after: { verifiedAt: now.toISOString() },
        },
        tx,
      );

      return { ok: true, userId: user.id };
    });
  }
}
