/**
 * Unit tests for {@link EmailVerificationTokenStore} (task 8.6).
 *
 * Covers:
 *   - issue → consume round-trip.
 *   - Throttle window (reuse within 60 s).
 *   - Reissue after window.
 *   - Missing / consumed / expired tokens all surface as
 *     `AuthEmailVerificationInvalidError`.
 *   - findActiveByUserId returns the most recent eligible entry.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import { ErrorCodes } from '../../../errors/error-codes';
import {
  AuthEmailVerificationInvalidError,
  EmailVerificationTokenStore,
  hashEmailVerificationToken,
} from '../services/email-verification-token.store';

const USER_ID = '00000000-0000-0000-0000-000000000001';

let store: EmailVerificationTokenStore;
let now: Date;

beforeEach(() => {
  store = new EmailVerificationTokenStore();
  now = new Date('2026-05-11T12:00:00.000Z');
});

describe('issue → consume round-trip', () => {
  it('mints a fresh base64url token and the matching hash', () => {
    const issued = store.issue(USER_ID, 24, now);
    expect(issued.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(issued.tokenHash).toBe(hashEmailVerificationToken(issued.token));
    expect(issued.reused).toBe(false);
  });

  it('consume returns the owning user', () => {
    const issued = store.issue(USER_ID, 24, now);
    const { userId } = store.consume(issued.tokenHash, now);
    expect(userId).toBe(USER_ID);
  });
});

describe('throttle window', () => {
  it('reuses the active entry within 60 seconds', () => {
    const first = store.issue(USER_ID, 24, now);
    const secondTime = new Date(now.getTime() + 30_000);
    const second = store.issue(USER_ID, 24, secondTime);

    expect(second.reused).toBe(true);
    expect(second.tokenHash).toBe(first.tokenHash);
    // The raw token is NOT returned on reuse — only the hash +
    // expiry. Callers gate on `reused` before reaching the mailer.
    expect(second.token).toBe('');
  });

  it('mints a new entry after the throttle window elapses', () => {
    const first = store.issue(USER_ID, 24, now);
    const laterTime = new Date(now.getTime() + 61_000);
    const second = store.issue(USER_ID, 24, laterTime);

    expect(second.reused).toBe(false);
    expect(second.tokenHash).not.toBe(first.tokenHash);
    expect(second.token.length).toBeGreaterThan(0);
  });
});

describe('rejection paths', () => {
  it('rejects an unknown hash with AUTH_EMAIL_VERIFICATION_INVALID', () => {
    const err = (() => {
      try {
        store.consume('deadbeef'.repeat(8), now);
        return undefined;
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(AuthEmailVerificationInvalidError);
    expect((err as AuthEmailVerificationInvalidError).code).toBe(
      ErrorCodes.AUTH_EMAIL_VERIFICATION_INVALID,
    );
  });

  it('rejects a consumed token on a second attempt', () => {
    const issued = store.issue(USER_ID, 24, now);
    store.consume(issued.tokenHash, now);
    expect(() => store.consume(issued.tokenHash, now)).toThrow(
      AuthEmailVerificationInvalidError,
    );
  });

  it('rejects an expired token', () => {
    const issued = store.issue(USER_ID, 1, now); // 1-hour TTL
    const later = new Date(now.getTime() + 2 * 60 * 60 * 1000);
    expect(() => store.consume(issued.tokenHash, later)).toThrow(
      AuthEmailVerificationInvalidError,
    );
  });
});

describe('findActiveByUserId', () => {
  it('returns null when the user has no active entries', () => {
    expect(store.findActiveByUserId(USER_ID, now)).toBeNull();
  });

  it('returns the most recently-issued entry', () => {
    store.issue(USER_ID, 24, now);
    const later = new Date(now.getTime() + 120_000);
    const second = store.issue(USER_ID, 24, later);

    const active = store.findActiveByUserId(USER_ID, later);
    expect(active?.tokenHash).toBe(second.tokenHash);
  });

  it('skips consumed entries', () => {
    const issued = store.issue(USER_ID, 24, now);
    store.consume(issued.tokenHash, now);
    expect(store.findActiveByUserId(USER_ID, now)).toBeNull();
  });
});
