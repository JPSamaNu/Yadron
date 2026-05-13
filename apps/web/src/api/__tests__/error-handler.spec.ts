/**
 * Unit tests for the global error handler (task 23.1).
 */

import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '../client';
import { handleApiError, mapErrorCodeToI18nKey } from '../error-handler';

describe('mapErrorCodeToI18nKey', () => {
  it('maps known codes to their i18n key', () => {
    expect(mapErrorCodeToI18nKey('AUTH_CSRF_MISMATCH')).toBe(
      'errors.codes.AUTH_CSRF_MISMATCH',
    );
    expect(mapErrorCodeToI18nKey('PERMISSION_DENIED')).toBe(
      'errors.codes.PERMISSION_DENIED',
    );
    expect(mapErrorCodeToI18nKey('RATE_LIMIT_EXCEEDED')).toBe(
      'errors.codes.RATE_LIMIT_EXCEEDED',
    );
    expect(mapErrorCodeToI18nKey('VALIDATION_FAILED')).toBe(
      'errors.codes.VALIDATION_FAILED',
    );
    expect(mapErrorCodeToI18nKey('INTERNAL_ERROR')).toBe(
      'errors.codes.INTERNAL_ERROR',
    );
  });

  it('returns the default key for unknown codes', () => {
    expect(mapErrorCodeToI18nKey('SOME_RANDOM_CODE')).toBe(
      'errors.codes.UNKNOWN',
    );
    expect(mapErrorCodeToI18nKey('')).toBe('errors.codes.UNKNOWN');
  });
});

describe('handleApiError', () => {
  it('calls showToast with warning variant for 4xx errors', () => {
    const showToast = vi.fn();
    const error = new ApiError(403, {
      code: 'PERMISSION_DENIED',
      message: 'Forbidden',
    });

    handleApiError(error, { showToast });

    expect(showToast).toHaveBeenCalledWith({
      variant: 'warning',
      title: 'Forbidden',
    });
  });

  it('calls showToast with error variant for 5xx errors', () => {
    const showToast = vi.fn();
    const error = new ApiError(500, {
      code: 'INTERNAL_ERROR',
      message: 'Server error',
    });

    handleApiError(error, { showToast });

    expect(showToast).toHaveBeenCalledWith({
      variant: 'error',
      title: 'Server error',
    });
  });

  it('uses the t() function when provided to localize the title', () => {
    const showToast = vi.fn();
    const t = vi.fn((key: string) => `translated:${key}`);
    const error = new ApiError(400, {
      code: 'VALIDATION_FAILED',
      message: 'Bad request',
    });

    handleApiError(error, { showToast, t });

    expect(t).toHaveBeenCalledWith('errors.codes.VALIDATION_FAILED');
    expect(showToast).toHaveBeenCalledWith({
      variant: 'warning',
      title: 'translated:errors.codes.VALIDATION_FAILED',
    });
  });

  it('re-throws non-ApiError errors', () => {
    const plainError = new Error('network failure');
    expect(() => handleApiError(plainError)).toThrow('network failure');
  });

  it('does nothing when showToast is not provided', () => {
    const error = new ApiError(400, {
      code: 'VALIDATION_FAILED',
      message: 'Bad request',
    });
    // Should not throw
    handleApiError(error);
  });
});
