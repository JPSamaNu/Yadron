/**
 * `PasswordResetTokenStore` — P0 stub (task 8.7).
 *
 * In-memory `Map<tokenHash, Entry>` that records the reset tokens
 * the PasswordResetService issues. Mirrors the shape of
 * {@link EmailVerificationTokenStore} from task 8.6 so the follow-up
 * migration (`password_reset_token` table) lands at a single
 * boundary: the service depends on the interface below, only the
 * provider binding changes when the DB-backed implementation ships.
 *
 * TTL units differ from the verification store: requirement 1.8
 * fixes the reset-token lifetime at 60 MINUTES, not hours. The
 * `issue(...)` signature takes `ttlMinutes` to make this explicit
 * at the call site — no ambiguous time unit passed around.
 *
 * Tokens:
 *   - 32 bytes from `crypto.randomBytes` rendered as base64url
 *     (43 chars without padding). 256 bits of entropy.
 *   - Hashed with SHA-256 hex for lookup. The raw token is what the
 *     client sees in the reset URL; the hash is what the store keeps.
 */

import { Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';

import { DomainError } from '../../../errors/domain-error';
import { ErrorCodes, type ErrorCode } from '../../../errors/error-codes';

/** Record shape persisted against the token hash. */
export interface PasswordResetStoreEntry {
  userId: string;
  tokenHash: string;
  createdAt: Date;
  expiresAt: Date;
  consumedAt: Date | null;
}

/**
 * Wire return of `issue` — the raw token is handed back exactly
 * once; callers typically pass it into the mailer and drop the
 * in-memory value after the send.
 */
export interface IssuedPasswordResetToken {
  token: string;
  tokenHash: string;
  expiresAt: Date;
  /**
   * True when `issue` reused an already-active entry instead of
   * minting a new one. PasswordResetService inspects this flag to
   * skip re-sending the email within the 60-second retry window.
   */
  reused: boolean;
}

/**
 * Domain error thrown for every negative outcome of `consume` —
 * unknown hash, expired entry, already-consumed entry. Single code
 * mirrors the email-verification store's "never leak which case
 * failed" stance.
 */
export class AuthPasswordResetInvalidError extends DomainError {
  readonly code: ErrorCode = ErrorCodes.AUTH_PASSWORD_RESET_INVALID;
  readonly httpStatus = 400;
}

/**
 * Hash a raw token with SHA-256 hex for constant-time lookup. The
 * raw token is a 256-bit random — a slow KDF adds no security and
 * would make verify synchronously expensive.
 */
export function hashPasswordResetToken(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

/**
 * Mint a fresh raw token + its lookup hash. Exposed as a pure
 * function so callers can pre-compute the pair without first
 * inserting into the store — helpful for tests that want to
 * exercise the rejection paths with known-good shapes.
 */
export function mintPasswordResetToken(): {
  token: string;
  tokenHash: string;
} {
  const raw = randomBytes(32).toString('base64url');
  return { token: raw, tokenHash: hashPasswordResetToken(raw) };
}

@Injectable()
export class PasswordResetTokenStore {
  /** Primary index: tokenHash → entry. */
  private readonly byHash = new Map<string, PasswordResetStoreEntry>();

  /**
   * Insert (or reuse) a password-reset token for a user.
   *
   * When an active entry already exists for the same user AND its
   * age is below `retryWindowSeconds`, the store returns the
   * existing entry untouched so the caller can skip the mailer —
   * that is the 60-second throttle the PasswordResetService relies
   * on to keep email traffic bounded when a click-happy user mashes
   * the "Send reset link" button.
   *
   * The raw token value is NOT stored; we keep only the hash. The
   * returned `token` field is the value the caller must embed in
   * the reset URL — it is not recoverable after this method
   * returns.
   *
   * TTL is in MINUTES (requirement 1.8 fixes the window at 60
   * minutes).
   */
  issue(
    userId: string,
    ttlMinutes: number,
    now: Date,
    retryWindowSeconds = 60,
  ): IssuedPasswordResetToken {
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

    const { token, tokenHash } = mintPasswordResetToken();
    const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000);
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
   * Consume a presented token hash: mark it used and return its
   * owner. Throws {@link AuthPasswordResetInvalidError} when the
   * token is unknown, expired, or already consumed — the single
   * error shape keeps the reset endpoint resistant to probing.
   */
  consume(tokenHash: string, now: Date): { userId: string } {
    const entry = this.byHash.get(tokenHash);
    if (entry === undefined) {
      throw new AuthPasswordResetInvalidError(
        'Password reset token not recognized.',
      );
    }
    if (entry.consumedAt !== null) {
      throw new AuthPasswordResetInvalidError(
        'Password reset token has already been used.',
      );
    }
    if (entry.expiresAt.getTime() <= now.getTime()) {
      throw new AuthPasswordResetInvalidError(
        'Password reset token has expired.',
      );
    }
    entry.consumedAt = new Date(now);
    return { userId: entry.userId };
  }

  /**
   * Look up the most recent unconsumed unexpired entry for a user.
   * Used by the PasswordResetService retry branch to short-circuit
   * the "re-send reset email" path within the throttle window.
   */
  findActiveByUserId(
    userId: string,
    now: Date,
  ): PasswordResetStoreEntry | null {
    let best: PasswordResetStoreEntry | null = null;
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
