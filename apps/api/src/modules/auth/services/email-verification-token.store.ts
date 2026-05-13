/**
 * `EmailVerificationTokenStore` — P0 stub (task 8.6).
 *
 * An in-memory `Map<tokenHash, Entry>` that records the
 * verification tokens the RegistrationService issues. The stub is
 * deliberately not persisted: the DB-backed implementation lands in
 * a follow-up migration (`email_verification_token` table) once the
 * Phase 1 schema work picks up.
 *
 * Choosing a stub (rather than an ad-hoc JSON column on `user`) lets
 * us exercise the full registration flow in unit + integration tests
 * today and gives the follow-up migration a single swap-in point —
 * the service boundary stays the same, only the provider binding
 * changes.
 *
 * Tokens:
 *   - Raw 32 bytes of `crypto.randomBytes` rendered as base64url
 *     (43 chars without padding). 256 bits of entropy.
 *   - Hashed with SHA-256 hex for lookup. The raw token is what the
 *     client sees (in the verification URL); the hash is what the
 *     store keeps.
 */

import { Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';

import { DomainError } from '../../../errors/domain-error';
import { ErrorCodes, type ErrorCode } from '../../../errors/error-codes';

/** Record shape persisted against the token hash. */
export interface EmailVerificationStoreEntry {
  userId: string;
  tokenHash: string;
  createdAt: Date;
  expiresAt: Date;
  consumedAt: Date | null;
}

/**
 * Wire return of `issue` — the raw token is handed back exactly
 * once; callers typically pass it into the mailer and discard the
 * in-memory value.
 */
export interface IssuedEmailVerificationToken {
  token: string;
  tokenHash: string;
  expiresAt: Date;
  /**
   * True when `issue` reused an already-active entry instead of
   * minting a new one. The RegistrationService's 60 s retry window
   * reads this flag to decide whether to send a new email or not.
   */
  reused: boolean;
}

/**
 * Domain error thrown for every negative outcome of `consume` —
 * unknown hash, expired entry, already-consumed entry. The single
 * error code mirrors the "never leak which case failed" stance we
 * take on login (`AUTH_INVALID_CREDENTIALS`).
 */
export class AuthEmailVerificationInvalidError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.AUTH_EMAIL_VERIFICATION_INVALID;
  readonly httpStatus = 400;
}

/**
 * Hash a raw token with SHA-256 hex for store lookup. The raw token
 * is a 256-bit random — a slow KDF adds no security and would make
 * verify synchronously expensive.
 */
export function hashEmailVerificationToken(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

/**
 * Mint a fresh raw token + its lookup hash. Exposed as a pure
 * function so the registration service can construct the mailer
 * URL without first writing to the store (the store inserts the
 * row atomically from the service's transaction).
 */
export function mintEmailVerificationToken(): {
  token: string;
  tokenHash: string;
} {
  const raw = randomBytes(32).toString('base64url');
  return { token: raw, tokenHash: hashEmailVerificationToken(raw) };
}

@Injectable()
export class EmailVerificationTokenStore {
  /** Primary index: tokenHash → entry. */
  private readonly byHash = new Map<string, EmailVerificationStoreEntry>();

  /**
   * Insert (or reuse) a verification token for a user. When a
   * pre-existing unconsumed unexpired entry is found for the same
   * user AND its age is below `retryWindowSeconds`, the store
   * returns the existing entry untouched so the caller can skip
   * the mailer — that is the idempotency window requirement 1.3
   * surfaces at the controller layer.
   *
   * The raw token value is NOT stored; we keep only the hash. The
   * returned `token` field is the value the caller must embed in
   * the verification URL, and it is not recoverable after this
   * method returns.
   */
  issue(
    userId: string,
    ttlHours: number,
    now: Date,
    retryWindowSeconds = 60,
  ): IssuedEmailVerificationToken {
    const existing = this.findActiveByUserId(userId, now);
    if (existing !== null) {
      const ageMs = now.getTime() - existing.createdAt.getTime();
      if (ageMs < retryWindowSeconds * 1000) {
        return {
          token: '',
          tokenHash: existing.tokenHash,
          expiresAt: existing.expiresAt,
          reused: true,
        };
      }
    }

    const { token, tokenHash } = mintEmailVerificationToken();
    const expiresAt = new Date(
      now.getTime() + ttlHours * 60 * 60 * 1000,
    );
    this.byHash.set(tokenHash, {
      userId,
      tokenHash,
      createdAt: new Date(now),
      expiresAt,
      consumedAt: null,
    });
    return { token, tokenHash, expiresAt, reused: false };
  }

  /**
   * Consume a presented token: mark it used and return its owner.
   * Throws `AuthEmailVerificationInvalidError` when the token is
   * unknown, expired, or already consumed — the single error shape
   * keeps the verify endpoint resistant to probing.
   */
  consume(tokenHash: string, now: Date): { userId: string } {
    const entry = this.byHash.get(tokenHash);
    if (entry === undefined) {
      throw new AuthEmailVerificationInvalidError(
        'Email verification token not recognized.',
      );
    }
    if (entry.consumedAt !== null) {
      throw new AuthEmailVerificationInvalidError(
        'Email verification token has already been used.',
      );
    }
    if (entry.expiresAt.getTime() <= now.getTime()) {
      throw new AuthEmailVerificationInvalidError(
        'Email verification token has expired.',
      );
    }
    entry.consumedAt = new Date(now);
    return { userId: entry.userId };
  }

  /**
   * Look up the most recent unconsumed unexpired entry for a user.
   * Used by the RegistrationService retry branch to short-circuit
   * the "re-send verification email" path within the throttle
   * window.
   */
  findActiveByUserId(
    userId: string,
    now: Date,
  ): EmailVerificationStoreEntry | null {
    let best: EmailVerificationStoreEntry | null = null;
    for (const entry of this.byHash.values()) {
      if (entry.userId !== userId) continue;
      if (entry.consumedAt !== null) continue;
      if (entry.expiresAt.getTime() <= now.getTime()) continue;
      if (best === null || entry.createdAt > best.createdAt) {
        best = entry;
      }
    }
    return best;
  }

  /** Test-only: drop every stored entry so each test starts empty. */
  clearForTests(): void {
    this.byHash.clear();
  }
}
