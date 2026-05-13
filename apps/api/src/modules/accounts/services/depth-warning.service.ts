/**
 * `DepthWarningService` — pure, injectable helper that checks whether
 * an account's resulting depth exceeds the configured soft limit
 * (task 15.5).
 *
 * Design refs:
 *   - §0.1 Q1 — UI enforces a soft depth limit (default 6) with a
 *     non-blocking warning. Data layer stays unbounded so a tenant
 *     can opt out.
 *   - §2.1 — `depth = nlevel(path)` is the authoritative measure;
 *     this service consumes the pre-computed value.
 *
 * Requirement refs:
 *   - 2.3 — the data layer does NOT impose a hard numeric cap on
 *     `nlevel(path)`.
 *   - 2.4 — creating an account that would exceed the tenant's
 *     configured soft depth limit returns a non-blocking warning
 *     with code `HIERARCHY_SOFT_DEPTH_WARNING`; the account is still
 *     created unless the tenant has promoted the soft limit to a
 *     hard limit (left to a future task).
 *
 * Kept intentionally simple so unit tests can drive it without the
 * Nest DI container — pure integer comparison + warning payload.
 */

import { Injectable } from '@nestjs/common';

import type { SoftDepthWarning } from '../domain/account-types';

/**
 * Default soft depth limit per the prompt ("emit warning at depth
 * > 5"). Exported so tests and later config providers reference a
 * single literal instead of duplicating the magic number.
 */
export const DEFAULT_SOFT_DEPTH_LIMIT = 5;

@Injectable()
export class DepthWarningService {
  private readonly softLimit: number;

  /**
   * Construct the service with an explicit soft limit. The module
   * wires the default through a factory provider so later tasks can
   * swap in a per-tenant value read from a settings table without
   * touching any call site.
   */
  constructor(softLimit: number = DEFAULT_SOFT_DEPTH_LIMIT) {
    // A non-positive limit would make the warning constantly fire
    // for every valid account; reject it at construction time rather
    // than silently masking it.
    if (!Number.isFinite(softLimit) || softLimit <= 0) {
      throw new RangeError(
        `DepthWarningService: softLimit must be a positive integer, got ${String(softLimit)}.`,
      );
    }
    this.softLimit = Math.floor(softLimit);
  }

  /** The effective soft limit used by {@link check}. */
  get limit(): number {
    return this.softLimit;
  }

  /**
   * Return a warning payload when `actualDepth` exceeds the soft
   * limit, otherwise `undefined`. Pure — no side effects, safe to
   * call in any order, safe to call multiple times.
   */
  check(actualDepth: number): SoftDepthWarning | undefined {
    if (!Number.isFinite(actualDepth) || actualDepth <= this.softLimit) {
      return undefined;
    }
    return {
      code: 'HIERARCHY_SOFT_DEPTH_WARNING',
      softLimit: this.softLimit,
      actualDepth: Math.floor(actualDepth),
    };
  }
}
