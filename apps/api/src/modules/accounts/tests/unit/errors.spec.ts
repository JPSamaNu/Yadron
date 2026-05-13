/**
 * Unit tests for the accounts module domain errors
 * (tasks 15.4 / 15.5).
 *
 * Covers the three typed errors the service throws so the HTTP
 * exception filter can map them deterministically:
 *   - `HIERARCHY_CYCLE_FORBIDDEN`            → 409
 *   - `HIERARCHY_CROSS_TENANT_MOVE_FORBIDDEN`→ 403
 *   - `HIERARCHY_SOFT_DEPTH_WARNING`         → 422
 *
 * Requirement refs: 2.4, 2.6, 2.7.
 */

import { describe, expect, it } from 'vitest';

import { DomainError } from '../../../../errors/domain-error';
import { ErrorCodes } from '../../../../errors/error-codes';
import {
  HierarchyCrossTenantMoveForbiddenError,
  HierarchyCycleForbiddenError,
  HierarchySoftDepthWarningError,
} from '../../domain/errors';

describe('accounts/domain/errors', () => {
  it('HierarchyCycleForbiddenError carries code + status', () => {
    const err = new HierarchyCycleForbiddenError('cycle detected');
    expect(err).toBeInstanceOf(DomainError);
    expect(err.code).toBe(ErrorCodes.HIERARCHY_CYCLE_FORBIDDEN);
    expect(err.httpStatus).toBe(409);
    expect(err.message).toBe('cycle detected');
  });

  it('HierarchyCrossTenantMoveForbiddenError carries code + status', () => {
    const err = new HierarchyCrossTenantMoveForbiddenError('cross-tenant');
    expect(err).toBeInstanceOf(DomainError);
    expect(err.code).toBe(ErrorCodes.HIERARCHY_CROSS_TENANT_MOVE_FORBIDDEN);
    expect(err.httpStatus).toBe(403);
  });

  it('HierarchySoftDepthWarningError carries code + status', () => {
    const err = new HierarchySoftDepthWarningError('soft depth exceeded');
    expect(err).toBeInstanceOf(DomainError);
    expect(err.code).toBe(ErrorCodes.HIERARCHY_SOFT_DEPTH_WARNING);
    expect(err.httpStatus).toBe(422);
  });

  it('passes details and cause through the base class', () => {
    const cause = new Error('underlying');
    const err = new HierarchyCycleForbiddenError('x', { sourceId: 'a' }, cause);
    expect(err.details).toEqual({ sourceId: 'a' });
    expect((err as { cause?: unknown }).cause).toBe(cause);
  });
});
