/**
 * Unit tests for {@link DepthWarningService} (task 15.5).
 *
 * Covers the three behaviours the service promises:
 *   1. Strictly-greater-than comparison — a depth equal to the soft
 *      limit produces no warning.
 *   2. The warning payload carries the canonical code, the limit it
 *      was compared against, and the authoritative `actualDepth`.
 *   3. Non-positive / non-finite limits are rejected at construction
 *      time so a tenant cannot accidentally configure a service that
 *      warns on every row.
 *
 * Requirement refs: 2.3, 2.4, 38.1.
 */

import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SOFT_DEPTH_LIMIT,
  DepthWarningService,
} from '../../services/depth-warning.service';

describe('DepthWarningService', () => {
  it('exposes the default limit of 5 as documented in the spec', () => {
    expect(DEFAULT_SOFT_DEPTH_LIMIT).toBe(5);
    expect(new DepthWarningService().limit).toBe(5);
  });

  it('returns undefined when depth is at or below the soft limit', () => {
    const service = new DepthWarningService(5);
    expect(service.check(1)).toBeUndefined();
    expect(service.check(3)).toBeUndefined();
    expect(service.check(5)).toBeUndefined();
  });

  it('returns a typed warning payload when depth exceeds the limit', () => {
    const service = new DepthWarningService(5);

    const warning = service.check(6);

    expect(warning).toEqual({
      code: 'HIERARCHY_SOFT_DEPTH_WARNING',
      softLimit: 5,
      actualDepth: 6,
    });
  });

  it('floors non-integer depths into the warning payload', () => {
    const service = new DepthWarningService(5);

    const warning = service.check(7.9);

    expect(warning?.actualDepth).toBe(7);
  });

  it('honours a custom soft limit', () => {
    const service = new DepthWarningService(3);

    expect(service.check(3)).toBeUndefined();
    expect(service.check(4)).toEqual({
      code: 'HIERARCHY_SOFT_DEPTH_WARNING',
      softLimit: 3,
      actualDepth: 4,
    });
  });

  it('rejects a non-positive soft limit at construction time', () => {
    expect(() => new DepthWarningService(0)).toThrow(RangeError);
    expect(() => new DepthWarningService(-1)).toThrow(RangeError);
  });

  it('rejects a non-finite soft limit at construction time', () => {
    expect(() => new DepthWarningService(Number.NaN)).toThrow(RangeError);
    expect(() => new DepthWarningService(Number.POSITIVE_INFINITY)).toThrow(
      RangeError,
    );
  });

  it('is safe to call `check` with non-finite values (returns undefined)', () => {
    const service = new DepthWarningService(5);

    expect(service.check(Number.NaN)).toBeUndefined();
    expect(service.check(Number.POSITIVE_INFINITY)).toBeUndefined();
  });
});
