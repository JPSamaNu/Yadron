/**
 * Unit tests for the UUID helpers (task 4.5).
 */

import { describe, expect, it } from 'vitest';

import { isUuid, newUuid, parseUuid } from '../uuid';

describe('newUuid', () => {
  it('produces unique RFC-4122 UUIDs', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i += 1) {
      const id = newUuid();
      expect(seen.has(id)).toBe(false);
      seen.add(id);
    }
    expect(seen.size).toBe(1000);
  });

  it('every generated id matches the canonical shape', () => {
    for (let i = 0; i < 20; i += 1) {
      expect(isUuid(newUuid())).toBe(true);
    }
  });
});

describe('isUuid', () => {
  it('accepts canonical UUID strings', () => {
    expect(isUuid('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
  });

  it('rejects malformed strings', () => {
    expect(isUuid('nope')).toBe(false);
    expect(isUuid('550e8400e29b41d4a716446655440000')).toBe(false);
    expect(isUuid('')).toBe(false);
  });

  it('rejects non-string inputs', () => {
    expect(isUuid(123)).toBe(false);
    expect(isUuid(null)).toBe(false);
    expect(isUuid(undefined)).toBe(false);
  });
});

describe('parseUuid', () => {
  it('returns the branded value for valid input', () => {
    expect(parseUuid('550e8400-e29b-41d4-a716-446655440000')).toBe(
      '550e8400-e29b-41d4-a716-446655440000',
    );
  });

  it('throws for invalid input', () => {
    expect(() => parseUuid('nope')).toThrow(/not a valid UUID/);
  });
});
