/**
 * `InvitationService` — issue, accept, resend, and revoke sub-user
 * invitations (task 16.1).
 *
 * Design refs: §3.2 (Users module — sub-user invitations). Requirement
 * refs: 4.1 (invite creates pending Invitation + single-use token
 * email; no User row until accept), 4.2 (accept creates the User and
 * assigns any roles), 4.5 (email uniqueness per tenant root).
 *
 * Flow:
 *   1. `invite(...)` — caller has `user.invite` permission and is
 *      scoped to an account in the target tenant. The service:
 *        - Normalizes the email; rejects if it already belongs to a
 *          verified user under the same tenant
 *          (`USER_EMAIL_TAKEN`).
 *        - Mints a 256-bit random token, stores its SHA-256 hex
 *          hash with a 7-day TTL.
 *        - Inserts the `Invitation` row + writes the audit row in
 *          the same Prisma transaction.
 *        - Sends the `auth.invitation` email with a fully-qualified
 *          acceptance URL.
 *
 *   2. `accept(...)` — public endpoint (the token is the
 *      cryptographic proof, there is no session yet). The service:
 *        - Hashes the presented token for lookup.
 *        - Loads the row; rejects on unknown / expired / revoked /
 *          already-accepted.
 *        - Hashes the new password outside the transaction (Argon2
 *          ~100ms) so the tx holds no PG connection while compute
 *          runs.
 *        - In a Prisma transaction: create User, mark invitation
 *          accepted, grant each `rolesToGrant` that resolves, write
 *          audit row.
 *
 *   3. `resend(invitationId, now)` — admin-triggered. Rotates the
 *      token (new hash, new expiry) and re-sends the email.
 *
 *   4. `revoke(invitationId, now)` — admin-triggered. Marks
 *      `revokedAt = now`; subsequent accept attempts surface
 *      `INVITATION_EXPIRED`.
 */

import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { Clock, CLOCK } from '../../../core/clock/clock';
import { ConfigService } from '../../../infra/config/config.service';
import { MailerService } from '../../../infra/mailer/mailer.service';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import { PasswordHasherService } from '../../auth/services/password-hasher.service';

import type { Invitation, InvitationAcceptResult } from '../domain/user-types';
import {
  InvitationAlreadyAcceptedError,
  InvitationExpiredError,
  InvitationNotFoundError,
  UserEmailTakenError,
} from '../domain/errors';
import {
  hashInvitationToken,
  InvitationRepository,
  mintInvitationToken,
} from '../repositories/invitation.repository';
import { UsersModuleUserRepository } from '../repositories/user.repository';

/**
 * TTL for a pending invitation token. Task text fixes this at 7 days;
 * kept as a module constant so the accept-path test can reference the
 * exact value.
 */
export const INVITATION_TTL_DAYS = 7;

/**
 * Return shape for `invite`. `token` is the raw value the mailer
 * embeds in the acceptance URL; callers never store it.
 */
export interface InviteResult {
  readonly invitation: Invitation;
}

/**
 * Caller context passed to `invite`. Distilled to the four fields
 * the service actually needs so the controller doesn't pass the
 * full `UserContext`.
 */
export interface InviteActor {
  readonly userId: string;
  readonly accountId: string;
  readonly tenantRootId: string;
}

@Injectable()
export class InvitationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly hasher: PasswordHasherService,
    private readonly mailer: MailerService,
    private readonly audit: AuditLoggerService,
    private readonly invitations: InvitationRepository,
    private readonly users: UsersModuleUserRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * Create a pending invitation. Requirement 4.1 — the `User` row
   * is NOT created here; only the `Invitation` plus the single-use
   * token.
   *
   * The caller supplies the target `accountId`; the service
   * authoritatively derives `tenantRootId` from the account row so
   * controllers never have to guess (the UserContext attached by the
   * permission guard today does not carry `tenantRootId`).
   */
  async invite(input: {
    actor: InviteActor;
    accountId: string;
    tenantRootId?: string;
    email: string;
    rolesToGrant?: readonly string[];
    accountDisplayName?: string;
    inviterDisplayName?: string;
  }): Promise<InviteResult> {
    const normalizedEmail = input.email.trim().toLowerCase();

    return this.prisma.$transaction(async (tx) => {
      // Read the target account's denormalized tenant root so the
      // uniqueness guard below runs against the authoritative value.
      // Trusting the caller's claimed `tenantRootId` is unsafe — a
      // subtree-scoped admin could otherwise invite a user under a
      // different tenant's account by crafting a mismatched pair.
      const account = await tx.account.findUnique({
        where: { id: input.accountId },
        select: { tenantRootId: true },
      });
      if (account === null) {
        throw new UserEmailTakenError(
          `Account ${input.accountId} does not exist.`,
          { accountId: input.accountId },
        );
      }
      const tenantRootId = account.tenantRootId;

      // Requirement 4.5 — email is unique per tenant root. A
      // verified user under the same tenant is a hard conflict;
      // pending invitations are allowed to coexist (a second
      // invite to the same unverified address is treated as a
      // resend-style no-op at this layer — controllers can
      // differentiate via the explicit `/resend` endpoint).
      const existingUser = await this.users.findByTenantEmail(
        tenantRootId,
        normalizedEmail,
        tx,
      );
      if (existingUser !== null && existingUser.verifiedAt !== null) {
        throw new UserEmailTakenError(
          `Email "${normalizedEmail}" already belongs to a verified user in this tenant.`,
          { tenantRootId },
        );
      }

      const now = this.clock.now();
      const { token, tokenHash } = mintInvitationToken();
      const expiresAt = this.computeExpiresAt(now);

      const invitation = await this.invitations.create(
        {
          accountId: input.accountId,
          tenantRootId,
          email: normalizedEmail,
          tokenHash,
          rolesToGrant: input.rolesToGrant ?? [],
          expiresAt,
          createdByUserId: input.actor.userId,
        },
        tx,
      );

      await this.audit.log(
        {
          action: 'user.invited',
          targetType: 'Invitation',
          targetId: invitation.id,
          accountId: invitation.accountId,
          actorUserId: input.actor.userId,
          after: {
            email: normalizedEmail,
            rolesToGrant: invitation.rolesToGrant,
            expiresAt: invitation.expiresAt.toISOString(),
          },
        },
        tx,
      );

      await this.sendInvitationEmail({
        to: normalizedEmail,
        token,
        inviterName: input.inviterDisplayName ?? 'Administrator',
        accountName: input.accountDisplayName ?? 'Yadron',
      });

      return { invitation };
    });
  }

  /**
   * Consume a presented invitation token and create the bound User.
   * Requirement 4.2 — the accept step is where the User row comes
   * into being and any `rolesToGrant` are applied.
   */
  async accept(input: {
    token: string;
    password: string;
    displayName: string;
  }): Promise<InvitationAcceptResult> {
    const rawToken = input.token?.trim() ?? '';
    if (rawToken.length === 0) {
      throw new InvitationNotFoundError(
        'Invitation token is empty.',
      );
    }

    const tokenHash = hashInvitationToken(rawToken);
    const now = this.clock.now();

    // Look up and validate the invitation OUTSIDE the heavy
    // transaction so the hot rejection paths (unknown / expired /
    // accepted) don't pay the BEGIN…COMMIT cost.
    const invitation = await this.invitations.findByTokenHash(tokenHash);
    if (invitation === null) {
      throw new InvitationNotFoundError(
        'Invitation token not recognized.',
      );
    }
    this.assertAcceptable(invitation, now);

    // Argon2id hashing takes ~100ms with OWASP params — running it
    // before `$transaction` keeps the PG connection free until we
    // actually need it. The hash is useless without the User row
    // we insert below, so there's no leak if the subsequent tx
    // rolls back.
    const passwordHash = await this.hasher.hash(input.password);
    const displayName = input.displayName.trim();

    return this.prisma.$transaction(async (tx) => {
      // Re-validate inside the tx in case a concurrent request (a
      // second browser tab, a racing `/accept` retry) consumed the
      // same token between our findByTokenHash call and now. The
      // findByTokenHash return is a snapshot, not a lock.
      const fresh = await this.invitations.findByTokenHash(tokenHash, tx);
      if (fresh === null) {
        throw new InvitationNotFoundError(
          'Invitation token not recognized.',
        );
      }
      this.assertAcceptable(fresh, now);

      // Requirement 4.5 — email uniqueness at the tenant-root
      // level. If a user was created under the same tenant
      // between invite and accept (via a second invitation or an
      // admin-driven path), fail cleanly.
      const existingUser = await this.users.findByTenantEmail(
        fresh.tenantRootId,
        fresh.email,
        tx,
      );
      if (existingUser !== null) {
        throw new UserEmailTakenError(
          `Email "${fresh.email}" already belongs to a user in this tenant.`,
          { tenantRootId: fresh.tenantRootId },
        );
      }

      const user = await this.users.create(
        {
          accountId: fresh.accountId,
          tenantRootId: fresh.tenantRootId,
          email: fresh.email,
          passwordHash,
          displayName: displayName.length > 0 ? displayName : fresh.email,
          verifiedAt: now,
        },
        tx,
      );

      await this.invitations.markAccepted(fresh.id, now, tx);

      // Grant each role declared on the invitation. We look up the
      // role row by `(accountId | NULL, code)` so both system
      // roles (accountId NULL) and tenant roles (accountId =
      // invitation's account) resolve. Unknown codes are silently
      // skipped with an audit note — admin can re-grant later
      // without being blocked by a bad row.
      const grantedRoleIds: string[] = [];
      const skippedRoleCodes: string[] = [];
      for (const code of fresh.rolesToGrant) {
        const role = await tx.role.findFirst({
          where: {
            code,
            OR: [
              { accountId: null },
              { accountId: fresh.accountId },
            ],
          },
          select: { id: true },
        });
        if (role === null) {
          skippedRoleCodes.push(code);
          continue;
        }
        await tx.userRole.createMany({
          data: [{ userId: user.id, roleId: role.id }],
          skipDuplicates: true,
        });
        grantedRoleIds.push(role.id);
      }

      await this.audit.log(
        {
          action: 'user.invitation.accepted',
          targetType: 'User',
          targetId: user.id,
          accountId: user.accountId,
          after: {
            invitationId: fresh.id,
            email: fresh.email,
            grantedRoleIds,
            skippedRoleCodes,
          },
        },
        tx,
      );

      return {
        ok: true,
        userId: user.id,
        accountId: user.accountId,
        invitationId: fresh.id,
      };
    });
  }

  /**
   * Rotate the token on an outstanding invitation and re-send the
   * email. Admin-facing — the action is audit-logged so operators
   * can track repeated resends on the same invitation.
   */
  async resend(input: {
    invitationId: string;
    actor: InviteActor;
    inviterDisplayName?: string;
    accountDisplayName?: string;
  }): Promise<{ invitation: Invitation }> {
    const now = this.clock.now();

    return this.prisma.$transaction(async (tx) => {
      const invitation = await this.invitations.findById(
        input.invitationId,
        tx,
      );
      if (invitation === null) {
        throw new InvitationNotFoundError(
          'Invitation not found.',
        );
      }
      if (invitation.acceptedAt !== null) {
        throw new InvitationAlreadyAcceptedError(
          'Invitation has already been accepted; cannot resend.',
        );
      }
      if (invitation.revokedAt !== null) {
        throw new InvitationExpiredError(
          'Invitation has been revoked; cannot resend.',
        );
      }

      const { token, tokenHash } = mintInvitationToken();
      const expiresAt = this.computeExpiresAt(now);
      const rotated = await this.invitations.rotateToken(
        invitation.id,
        { tokenHash, expiresAt },
        tx,
      );

      await this.audit.log(
        {
          action: 'user.invitation.resent',
          targetType: 'Invitation',
          targetId: rotated.id,
          accountId: rotated.accountId,
          actorUserId: input.actor.userId,
          after: { expiresAt: rotated.expiresAt.toISOString() },
        },
        tx,
      );

      await this.sendInvitationEmail({
        to: rotated.email,
        token,
        inviterName: input.inviterDisplayName ?? 'Administrator',
        accountName: input.accountDisplayName ?? 'Yadron',
      });

      return { invitation: rotated };
    });
  }

  /**
   * Revoke an outstanding invitation. Revoked and expired
   * invitations share the `INVITATION_EXPIRED` code on accept —
   * single error shape resists probing.
   */
  async revoke(input: {
    invitationId: string;
    actor: InviteActor;
  }): Promise<{ invitationId: string }> {
    const now = this.clock.now();

    return this.prisma.$transaction(async (tx) => {
      const invitation = await this.invitations.findById(
        input.invitationId,
        tx,
      );
      if (invitation === null) {
        throw new InvitationNotFoundError(
          'Invitation not found.',
        );
      }
      if (invitation.acceptedAt !== null) {
        throw new InvitationAlreadyAcceptedError(
          'Invitation has already been accepted; cannot revoke.',
        );
      }
      if (invitation.revokedAt !== null) {
        // Idempotent revoke — surface the existing state as
        // success rather than a confusing 409.
        return { invitationId: invitation.id };
      }
      await this.invitations.markRevoked(invitation.id, now, tx);
      await this.audit.log(
        {
          action: 'user.invitation.revoked',
          targetType: 'Invitation',
          targetId: invitation.id,
          accountId: invitation.accountId,
          actorUserId: input.actor.userId,
          after: { revokedAt: now.toISOString() },
        },
        tx,
      );
      return { invitationId: invitation.id };
    });
  }

  /**
   * Internal guard: throw the right error for every unacceptable
   * invitation state. Both accept + resend paths use it so the
   * error semantics stay consistent.
   */
  private assertAcceptable(invitation: Invitation, now: Date): void {
    if (invitation.acceptedAt !== null) {
      throw new InvitationAlreadyAcceptedError(
        'Invitation has already been accepted.',
      );
    }
    if (invitation.revokedAt !== null) {
      throw new InvitationExpiredError(
        'Invitation has been revoked.',
      );
    }
    if (invitation.expiresAt.getTime() <= now.getTime()) {
      throw new InvitationExpiredError(
        'Invitation has expired.',
      );
    }
  }

  private computeExpiresAt(from: Date): Date {
    return new Date(
      from.getTime() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000,
    );
  }

  /**
   * Build the acceptance URL + dispatch the `auth.invitation` mail.
   * Extracted so the invite / resend paths share one implementation.
   */
  private async sendInvitationEmail(input: {
    to: string;
    token: string;
    inviterName: string;
    accountName: string;
  }): Promise<void> {
    const acceptanceUrl = new URL(
      `/accept-invitation?token=${encodeURIComponent(input.token)}`,
      this.config.webAppBaseUrl,
    ).toString();
    await this.mailer.send({
      to: input.to,
      template: 'auth.invitation',
      data: {
        inviterName: input.inviterName,
        accountName: input.accountName,
        acceptanceUrl,
      },
    });
  }
}

// Explicit type-only re-export of `Prisma` so the transaction
// callback return type narrows correctly in downstream `.d.ts`
// generation (Prisma ships noisy types that TypeScript's declaration
// emit otherwise complains about). The import is unused at runtime
// because the `tx` parameter is inferred from `$transaction`, but
// the re-export silences `verbatimModuleSyntax` warnings when
// consumers re-export this module.
export type { Prisma };
