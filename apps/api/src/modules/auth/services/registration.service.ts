/**
 * `RegistrationService` — create root Account + User, send
 * verification email (task 8.6).
 *
 * Design refs: §1.7 (auth flow), §3.2 (tenant root account per
 * registration). Requirement refs: 1.1 (send verification on
 * register), 1.2 (tenant root provisioning), 1.3 (idempotent
 * re-register on an unverified duplicate; reject verified
 * duplicate with AUTH_EMAIL_ALREADY_REGISTERED).
 *
 * Flow:
 *   1. Lookup existing user by lower-cased email on the SAME
 *      transaction scope.
 *   2. If already verified → throw AUTH_EMAIL_ALREADY_REGISTERED
 *      (409). The endpoint uses this to signal "you already have an
 *      account; please log in" without leaking intermediate state.
 *   3. If unverified and inside the 60 s throttle window → return a
 *      success envelope WITHOUT re-sending mail. The frontend
 *      already kicked a verification email very recently; a
 *      click-happy user should not trigger a second delivery.
 *   4. If unverified and past the throttle window → mint a new
 *      token and re-send mail so a legitimate user who lost the
 *      previous email can continue.
 *   5. Otherwise the happy path: create Account (root, its own
 *      tenantRootId, ltree path = uuid-dashes-replaced-by-
 *      underscores), create User, issue token, send mail, record
 *      audit row. All five writes land in the same Prisma
 *      transaction so a mailer failure rolls the DB state back
 *      cleanly.
 *
 * The ltree path for a root account is the account's own id with
 * `-` replaced by `_`. The `account.path` check constraint (see
 * migration `20260510222920_account_hierarchy`) requires the first
 * label of the path to equal `tenantRootId`; for a root account that
 * is its own id. The `ltree` label type forbids `-`, so we swap for
 * `_` consistently across inserts and reads.
 */

import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { Clock, CLOCK } from '../../../core/clock/clock';
import { DomainError } from '../../../errors/domain-error';
import { ErrorCodes, type ErrorCode } from '../../../errors/error-codes';
import { ConfigService } from '../../../infra/config/config.service';
import { MailerService } from '../../../infra/mailer/mailer.service';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { PasswordHasherService } from './password-hasher.service';
import {
  EmailVerificationTokenStore,
  type IssuedEmailVerificationToken,
} from './email-verification-token.store';

/** Shape surfaced by the registration endpoint on success. */
export interface RegistrationResult {
  ok: true;
  userId: string;
  /**
   * When `true`, the service reused a recently-issued token and
   * SKIPPED sending a new email. The controller still returns a
   * 200 envelope; this field is exposed for tests + metrics.
   */
  emailReused?: boolean;
}

/**
 * Thrown when the email already belongs to a VERIFIED user. HTTP
 * 409; the frontend renders a "Please log in instead" hint.
 */
export class AuthEmailAlreadyRegisteredError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.AUTH_EMAIL_ALREADY_REGISTERED;
  readonly httpStatus = 409;
}

@Injectable()
export class RegistrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly hasher: PasswordHasherService,
    private readonly tokens: EmailVerificationTokenStore,
    private readonly mailer: MailerService,
    private readonly audit: AuditLoggerService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async register(input: {
    email: string;
    password: string;
    displayName: string;
    countryCode: string;
  }): Promise<RegistrationResult> {
    const normalizedEmail = input.email.trim().toLowerCase();
    const displayName = input.displayName.trim();
    const countryCode = input.countryCode.trim().toUpperCase();

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.user.findFirst({
        where: { email: normalizedEmail },
        select: {
          id: true,
          accountId: true,
          verifiedAt: true,
        },
      });

      if (existing !== null && existing.verifiedAt !== null) {
        throw new AuthEmailAlreadyRegisteredError(
          'Email is already registered.',
        );
      }

      const now = this.clock.now();

      if (existing !== null) {
        // Idempotent retry branch (requirement 1.3). Re-use any
        // active token minted in the last 60 s; otherwise mint a
        // fresh one and send the email again.
        const issued = this.tokens.issue(
          existing.id,
          this.config.authVerificationTokenTtlHours,
          now,
        );
        if (issued.reused) {
          return { ok: true, userId: existing.id, emailReused: true };
        }
        await this.sendVerificationEmail({
          to: normalizedEmail,
          displayName,
          token: issued.token,
        });
        await this.audit.log(
          {
            action: 'auth.register.retry',
            targetType: 'User',
            targetId: existing.id,
            accountId: existing.accountId,
            after: { email: normalizedEmail, displayName },
          },
          tx,
        );
        return { ok: true, userId: existing.id };
      }

      // Happy path: mint account + user.
      const passwordHash = await this.hasher.hash(input.password);
      const accountId = randomUUID();
      const ltreeLabel = accountId.replace(/-/g, '_');

      // ltree is an unsupported Prisma type, so the Account row is
      // inserted via raw SQL. The cast `text2ltree` coerces the
      // label into the ltree-typed column, and every other field
      // is parameterized through `Prisma.sql` so the insert is
      // injection-safe.
      await tx.$executeRaw`
        INSERT INTO "account" (
          "id", "path", "depth", "parent_account_id", "tenant_root_id",
          "name", "tax_data_sharing_policy", "billing_modality",
          "credit_limit", "default_currency_code", "country_code",
          "invoice_frequency", "disabled_at", "created_at", "updated_at"
        ) VALUES (
          ${accountId}::uuid,
          text2ltree(${ltreeLabel}),
          1,
          NULL,
          ${accountId}::uuid,
          ${displayName},
          'ISOLATE',
          'PREPAID',
          NULL,
          'MXN',
          ${countryCode},
          'OFF',
          NULL,
          now(),
          now()
        )
      `;

      const user = await tx.user.create({
        data: {
          accountId,
          tenantRootId: accountId,
          email: normalizedEmail,
          passwordHash,
          displayName,
          permVersion: 1,
        },
        select: { id: true, accountId: true },
      });

      const issued = this.tokens.issue(
        user.id,
        this.config.authVerificationTokenTtlHours,
        now,
      );
      await this.sendVerificationEmail({
        to: normalizedEmail,
        displayName,
        token: issued.token,
      });
      await this.audit.log(
        {
          action: 'auth.register',
          targetType: 'User',
          targetId: user.id,
          accountId: user.accountId,
          after: { email: normalizedEmail, displayName, countryCode },
        },
        tx,
      );

      return { ok: true, userId: user.id };
    });
  }

  /**
   * Compose the verification URL against the configured SPA base
   * and hand it to the mailer. Kept as a private helper so the two
   * call sites (happy path + retry) stay concise.
   */
  private async sendVerificationEmail(input: {
    to: string;
    displayName: string;
    token: string;
  }): Promise<void> {
    if (input.token.length === 0) {
      // Reused tokens come back with an empty string (the raw value
      // is no longer in memory). Callers gate on `reused` before
      // reaching this method; belt-and-suspenders short-circuit.
      return;
    }
    const verificationUrl = new URL(
      `/verify-email?token=${encodeURIComponent(input.token)}`,
      this.config.webAppBaseUrl,
    ).toString();

    await this.mailer.send({
      to: input.to,
      template: 'auth.verify',
      data: {
        displayName: input.displayName,
        verificationUrl,
      },
    });
  }
}
