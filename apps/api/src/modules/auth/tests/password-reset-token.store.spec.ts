/**
 * Unit tests for {@link PasswordResetTokenStore} (task 8.7).
 *
 * Mirrors the `email-verification-token.store.spec.ts` suite one-to-
 * one so the two stores share the same behavioral contract; the
 * only meaningful difference is the TTL unit (minutes vs hours).
 *
 * Covers:
 *   - issue → consume round-trip returns the owning user.
 *   - 60-second throttle reuses the active entry.
 *   - Reissue after the window mints a new token.
 *   - Missing / consumed / expired tokens all surface as
 *     AuthPasswordResetInvalidError with code
 *     AUTH_PASSWORD_RESET_INVALID.
 *   - findActiveByUserId returns the most recent eligible entry.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import { ErrorCodes } from '../../../errors/error-codes';
import {
  AuthPasswordResetInvalidError,
  PasswordResetTokenStore,
  hashPasswordResetToken,
} from '../services/password-reset-token.store';

const USER_ID = '00000000-0000-0000-0000-000000000001';
const TTL_MINUTES = 60;

let store: PasswordResetTokenStore;
let now: Date;

beforeEach(() => {
  store = new PasswordResetTokenStore();
  now = new Date('2026-05-11T12:00:00.000Z');
});

describe('issue → consume round-trip', () => {
  it('mints a fresh base64url token and the matching hash', () => {
    const issued = store.issue(USER_ID, TTL_MINUTES, now);
    expect(issued.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(issued.tokenHash).toBe(hashPasswordResetToken(issued.token));
    expect(issued.reused).toBe(false);
    // 60 minutes → 3 600 000 ms ahead of `now`.
    expect(issued.expiresAt.getTime() - now.getTime()).toBe(60 * 60 * 1000);
  });

  it('consume returns the owning user', () => {
    const issued = store.issue(USER_ID, TTL_MINUTES, now);
    const { userId } = store.consume(issued.tokenHash, now);
    expect(userId).toBe(USER_ID);
  });
});

describe('throttle window', () => {
  it('reuses the active entry within 60 seconds', () => {
    const first = store.issue(USER_ID, TTL_MINUTES, now);
    const secondTime = new Date(now.getTime() + 30_000);
    const second = store.issue(USER_ID, TTL_MINUTES, secondTime);

    expect(second.reused).toBe(true);
    expect(second.tokenHash).toBe(first.tokenHash);
    // The raw token is NOT returned on reuse — only the hash +
    // expiry. Callers gate on `reused` before reaching the mailer.
    expect(second.token).toBe('');
  });

  it('mints a new entry after the throttle window elapses', () => {
    const first = store.issue(USER_ID, TTL_MINUTES, now);
    const laterTime = new Date(now.getTime() + 61_000);
    const second = store.issue(USER_ID, TTL_MINUTES, laterTime);

    expect(second.reused).toBe(false);
    expect(second.tokenHash).not.toBe(first.tokenHash);
    expect(second.token.length).toBeGreaterThan(0);
  });
});

describe('rejection paths', () => {
  it('rejects an unknown hash with AUTH_PASSWORD_RESET_INVALID', () => {
    const err = (() => {
      try {
        store.consume('deadbeef'.repeat(8), now);
        return undefined;
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(AuthPasswordResetInvalidError);
    expect((err as AuthPasswordResetInvalidError).code).toBe(
      ErrorCodes.AUTH_PASSWORD_RESET_INVALID,
    );
  });

  it('rejects a consumed token on a second attempt', () => {
    const issued = store.issue(USER_ID, TTL_MINUTES, now);
    store.consume(issued.tokenHash, now);
    expect(() => store.consume(issued.tokenHash, now)).toThrow(
      AuthPasswordResetInvalidError,
    );
  });

  it('rejects an expired token', () => {
    const issued = store.issue(USER_ID, 1, now); // 1-minute TTL
    const later = new Date(now.getTime() + 2 * 60 * 1000);
    expect(() => store.consume(issued.tokenHash, later)).toThrow(
      AuthPasswordResetInvalidError,
    );
  });
});

describe('findActiveByUserId', () => {
  it('returns null when the user has no active entries', () => {
    expect(store.findActiveByUserId(USER_ID, now)).toBeNull();
  });

  it('returns the most recently-issued entry', () => {
    store.issue(USER_ID, TTL_MINUTES, now);
    const later = new Date(now.getTime() + 120_000);
    const second = store.issue(USER_ID, TTL_MINUTES, later);

    const active = store.findActiveByUserId(USER_ID, later);
    expect(active?.tokenHash).toBe(second.tokenHash);
  });

  it('skips consumed entries', () => {
    const issued = store.issue(USER_ID, TTL_MINUTES, now);
    store.consume(issued.tokenHash, now);
    expect(store.findActiveByUserId(USER_ID, now)).toBeNull();
  });
});
