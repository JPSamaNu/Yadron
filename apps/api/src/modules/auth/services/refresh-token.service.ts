/**
 * `RefreshTokenService` — policy layer for the refresh-token
 * rotation + family-invalidation flow (task 8.3).
 *
 * Design refs: §1.7 (refresh-token rotation; theft detection by
 * family invalidation). Requirement refs: 1.4 (refresh-on-access),
 * 1.6 (rotation on every refresh), 1.7 (replay of a used token
 * revokes the whole family).
 *
 * Flow:
 *   1. A client presents a raw refresh token at `/auth/refresh`.
 *   2. `rotate(token)` looks it up by SHA-256 hash.
 *   3. If the row is missing / expired / revoked → throw
 *      `AuthRefreshRevokedError`. The DB never distinguishes those
 *      failure modes on the wire, so an attacker can't tell an
 *      unknown-token from an expired-one without access to the DB.
 *   4. If the row has `usedAt` already set → a replay. Revoke the
 *      whole family via `revokeFamily` and throw
 *      `AuthRefreshTheftDetectedError`. This is the
 *      "known-stolen token" branch — the cookie that we issued is
 *      still in flight somewhere, but whoever is presenting it now
 *      is not the rightful owner.
 *   5. Otherwise, in a single transaction: mark the presented
 *      token `usedAt = now` and insert a new token in the same
 *      family with a fresh 30-day expiry. Return the raw new
 *      token to the caller so the controller can set it as a
 *      cookie.
 */

import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';

import { DomainError } from '../../../errors/domain-error';
import { ErrorCodes, type ErrorCode } from '../../../errors/error-codes';
import { Clock, CLOCK } from '../../../core/clock/clock';
import { ConfigService } from '../../../infra/config/config.service';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  hashForLookup,
  mintRawToken,
  RefreshTokenRepository,
} from '../repositories/refresh-token.repository';

/**
 * Reply shape surfaced on a successful `issue` or `rotate`. The raw
 * token is returned ONCE — the controller must set it immediately on
 * the response cookie; the service does not cache it anywhere.
 */
export interface IssuedRefreshToken {
  /** Raw 256-bit random token (base64url). Place in the HttpOnly cookie. */
  token: string;
  /** Primary key of the newly-created row. Exposed for audit correlation. */
  tokenId: string;
  /** Family id the new token belongs to. Reuses the caller's on `rotate`. */
  familyId: string;
  /**
   * User the token authenticates. Carried back to the controller so a
   * downstream principal lookup (accountId, permVersion) can mint the
   * matching access JWT without a second `findByHash` round-trip.
   */
  userId: string;
  /** Absolute expiry (now + `AUTH_REFRESH_TTL_DAYS`). */
  expiresAt: Date;
}

/** Thrown when the presented refresh token is unknown, expired, or already revoked. */
export class AuthRefreshRevokedError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.AUTH_REFRESH_REVOKED;
  readonly httpStatus = 401;
}

/** Thrown when a replay of a previously-used token is detected. Caller must clear cookies. */
export class AuthRefreshTheftDetectedError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.AUTH_REFRESH_THEFT_DETECTED;
  readonly httpStatus = 401;
}

@Injectable()
export class RefreshTokenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly repo: RefreshTokenRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /**
   * Issue the first refresh token of a new family. Called from
   * `/auth/login` (task 8.4) and `/auth/register` (task 8.6) right
   * after a successful password check. A follow-up call to
   * `rotate` is what the client will make on subsequent refreshes.
   */
  async issue(
    input: { userId: string; familyId?: string },
    tx?: Prisma.TransactionClient,
  ): Promise<IssuedRefreshToken> {
    const { token, tokenHash } = mintRawToken();
    const familyId = input.familyId ?? randomUUID();
    const expiresAt = this.computeExpiresAt();

    const row = await this.repo.create(
      { tokenHash, familyId, userId: input.userId, expiresAt },
      tx,
    );

    return {
      token,
      tokenId: row.id,
      familyId: row.familyId,
      userId: row.userId,
      expiresAt: row.expiresAt,
    };
  }

  /**
   * Rotate: accept a presented token, invalidate it, and return
   * its successor. The whole thing runs in a Prisma transaction so
   * a crash between "mark old used" and "insert new" rolls both
   * sides back and the caller retries cleanly.
   */
  async rotate(presentedToken: string): Promise<IssuedRefreshToken> {
    if (typeof presentedToken !== 'string' || presentedToken.length === 0) {
      throw new AuthRefreshRevokedError(
        'Refresh token is empty or missing.',
      );
    }

    const tokenHash = hashForLookup(presentedToken);
    const now = this.clock.now();

    return this.prisma.$transaction(async (tx) => {
      const row = await this.repo.findByHash(tokenHash, tx);

      if (row === null) {
        throw new AuthRefreshRevokedError(
          'Refresh token not recognized.',
        );
      }

      if (row.revokedAt !== null) {
        throw new AuthRefreshRevokedError(
          'Refresh token has been revoked.',
        );
      }

      if (row.expiresAt <= now) {
        throw new AuthRefreshRevokedError(
          'Refresh token has expired.',
        );
      }

      if (row.usedAt !== null) {
        // Theft detected: someone already rotated this token once.
        // Kill the whole family so both the legitimate owner and the
        // attacker are forced back to the password prompt. Returning
        // a different error code from the "revoked" branch lets the
        // frontend surface a distinct "suspicious activity" message.
        await this.repo.revokeFamily(row.familyId, now, tx);
        throw new AuthRefreshTheftDetectedError(
          'Refresh token replay detected; family revoked.',
          { familyId: row.familyId, userId: row.userId },
        );
      }

      // Happy path: mark used, insert successor.
      await this.repo.markUsed(row.id, now, tx);
      const { token, tokenHash: newHash } = mintRawToken();
      const expiresAt = this.computeExpiresAt(now);
      const newRow = await this.repo.create(
        {
          tokenHash: newHash,
          familyId: row.familyId,
          userId: row.userId,
          expiresAt,
        },
        tx,
      );
      return {
        token,
        tokenId: newRow.id,
        familyId: newRow.familyId,
        userId: newRow.userId,
        expiresAt: newRow.expiresAt,
      };
    });
  }

  /**
   * Revoke the family the presented raw refresh token belongs to
   * without rotating. Used by `POST /auth/logout` so a click on
   * "Sign out" kills every device anchored on the same family.
   *
   * Unlike `rotate`, this method is deliberately forgiving: if the
   * presented token does not resolve to any row the operation is a
   * no-op (returns 0). Logout is idempotent — a repeat click, an
   * already-logged-out SPA, and a stale cookie all converge on the
   * same outcome (cookies cleared, family rows revoked if they
   * exist).
   */
  async revokeByPresentedToken(presentedToken: string): Promise<number> {
    if (typeof presentedToken !== 'string' || presentedToken.length === 0) {
      return 0;
    }
    const tokenHash = hashForLookup(presentedToken);
    const row = await this.repo.findByHash(tokenHash);
    if (row === null) return 0;
    return this.repo.revokeFamily(row.familyId, this.clock.now());
  }

  /**
   * Revoke every active token in a family. Called on explicit
   * logout (task 8.4) with the current cookie's family id.
   */
  async revokeFamily(
    familyId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    return this.repo.revokeFamily(familyId, this.clock.now(), tx);
  }

  /**
   * Revoke every active token for a user — used by the password
   * reset flow (task 8.7) so a successful reset forces every
   * device back to the login screen.
   */
  async revokeAllForUser(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    return this.repo.revokeAllForUser(userId, this.clock.now(), tx);
  }

  private computeExpiresAt(from: Date = this.clock.now()): Date {
    const ms = this.config.authRefreshTtlDays * 24 * 60 * 60 * 1000;
    return new Date(from.getTime() + ms);
  }
}
