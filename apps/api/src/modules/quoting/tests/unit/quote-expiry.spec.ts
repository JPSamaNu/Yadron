/**
 * Unit tests for `quote-expiry` helpers (task 20.6).
 *
 * Requirement refs:
 *   - 8.7 — a quote expires 15 minutes after `createdAt`; the
 *     helper throws `QuoteExpiredError` past that boundary.
 *   - 10.2 — the shipments module's purchase flow uses this
 *     helper; both branches (fresh + expired) must be exercised.
 */

import { describe, expect, it } from 'vitest';

import {
  assertNotExpired,
  isExpired,
  type QuoteExpirable,
} from '../../domain/quote-expiry';
import { QuoteExpiredError } from '../../domain/errors';
import { QuoteExpiryService } from '../../services/quote-expiry.service';

function makeQuote(expiresAt: Date, id = 'q-1'): QuoteExpirable {
  return { id, expiresAt };
}

describe('quote-expiry helpers', () => {
  describe('isExpired', () => {
    it('returns false when expiresAt is in the future', () => {
      const now = new Date('2026-05-19T12:00:00Z');
      const quote = makeQuote(new Date('2026-05-19T12:14:59Z'));
      expect(isExpired(quote, now)).toBe(false);
    });

    it('returns true when expiresAt is strictly in the past', () => {
      const now = new Date('2026-05-19T12:16:00Z');
      const quote = makeQuote(new Date('2026-05-19T12:15:00Z'));
      expect(isExpired(quote, now)).toBe(true);
    });

    it('treats the exact expiry instant as expired', () => {
      // Inclusive boundary — safer to reject a borderline quote
      // than let a race-condition purchase slip through.
      const now = new Date('2026-05-19T12:15:00Z');
      const quote = makeQuote(new Date('2026-05-19T12:15:00Z'));
      expect(isExpired(quote, now)).toBe(true);
    });

    it('defaults `now` to the current wall-clock time', () => {
      const expiresAt = new Date(Date.now() + 60_000);
      expect(isExpired(makeQuote(expiresAt))).toBe(false);
      const expiredAt = new Date(Date.now() - 60_000);
      expect(isExpired(makeQuote(expiredAt))).toBe(true);
    });
  });

  describe('assertNotExpired', () => {
    it('is a no-op when the quote is still fresh', () => {
      const now = new Date('2026-05-19T12:00:00Z');
      const quote = makeQuote(new Date('2026-05-19T12:10:00Z'), 'fresh');
      expect(() => assertNotExpired(quote, now)).not.toThrow();
    });

    it('throws QuoteExpiredError when the quote has expired', () => {
      const now = new Date('2026-05-19T12:16:00Z');
      const quote = makeQuote(new Date('2026-05-19T12:15:00Z'), 'stale');
      expect(() => assertNotExpired(quote, now)).toThrow(QuoteExpiredError);
    });

    it('carries the quote id + expiry in the error details', () => {
      const expiresAt = new Date('2026-05-19T12:15:00Z');
      const now = new Date('2026-05-19T12:20:00Z');
      const quote = makeQuote(expiresAt, 'carries-id');

      let captured: unknown;
      try {
        assertNotExpired(quote, now);
      } catch (err) {
        captured = err;
      }
      expect(captured).toBeInstanceOf(QuoteExpiredError);
      expect((captured as QuoteExpiredError).details).toMatchObject({
        quoteId: 'carries-id',
        expiresAt: expiresAt.toISOString(),
      });
    });
  });

  describe('QuoteExpiryService facade', () => {
    it('delegates both methods to the pure helpers', () => {
      const service = new QuoteExpiryService();
      const now = new Date('2026-05-19T12:00:00Z');
      const fresh = makeQuote(new Date('2026-05-19T12:10:00Z'), 'fresh');
      const stale = makeQuote(new Date('2026-05-19T11:50:00Z'), 'stale');

      expect(service.isExpired(fresh, now)).toBe(false);
      expect(service.isExpired(stale, now)).toBe(true);
      expect(() => service.assertNotExpired(fresh, now)).not.toThrow();
      expect(() => service.assertNotExpired(stale, now)).toThrow(
        QuoteExpiredError,
      );
    });
  });
});
