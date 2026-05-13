/**
 * Global error handler for the `ApiError` envelope (task 23.1).
 *
 * Maps backend error codes to i18n keys so the UI can surface
 * localized toast messages. Provides a `handleApiError` helper that
 * feature code calls in catch blocks to get consistent UX.
 *
 * Design refs: §1.17 (FE localizes, BE does not).
 * Requirement refs: 39.1 (every error surfaces a toast with a
 * next-action affordance).
 */

import { ApiError } from './client';

/**
 * Known error code → i18n key mapping. Codes not listed here fall
 * through to `errors.codes.UNKNOWN`.
 */
const CODE_TO_I18N_KEY: Record<string, string> = {
  AUTH_CSRF_MISMATCH: 'errors.codes.AUTH_CSRF_MISMATCH',
  AUTH_INVALID_CREDENTIALS: 'errors.codes.AUTH_INVALID_CREDENTIALS',
  AUTH_PERM_VERSION_STALE: 'errors.codes.AUTH_PERM_VERSION_STALE',
  AUTH_TOKEN_EXPIRED: 'errors.codes.AUTH_TOKEN_EXPIRED',
  AUTH_MFA_REQUIRED: 'errors.codes.AUTH_MFA_REQUIRED',
  PERMISSION_DENIED: 'errors.codes.PERMISSION_DENIED',
  VALIDATION_FAILED: 'errors.codes.VALIDATION_FAILED',
  RATE_LIMIT_EXCEEDED: 'errors.codes.RATE_LIMIT_EXCEEDED',
  INTERNAL_ERROR: 'errors.codes.INTERNAL_ERROR',
  ROLE_NOT_FOUND: 'errors.codes.ROLE_NOT_FOUND',
  ROLE_CODE_CONFLICT: 'errors.codes.ROLE_CODE_CONFLICT',
  ROLE_IN_USE: 'errors.codes.ROLE_IN_USE',
  ROLE_IS_SYSTEM: 'errors.codes.ROLE_IS_SYSTEM',
  USER_NOT_FOUND: 'errors.codes.USER_NOT_FOUND',
  PERMISSION_CODE_UNKNOWN: 'errors.codes.PERMISSION_CODE_UNKNOWN',
};

const DEFAULT_I18N_KEY = 'errors.codes.UNKNOWN';

/**
 * Map an API error code to its i18n key. Returns the default key
 * for unknown codes so the UI always has something to render.
 */
export function mapErrorCodeToI18nKey(code: string): string {
  return CODE_TO_I18N_KEY[code] ?? DEFAULT_I18N_KEY;
}

/** Variant for the toast based on HTTP status. */
function variantForStatus(status: number): 'error' | 'warning' {
  if (status >= 500) return 'error';
  return 'warning';
}

/**
 * Options for `handleApiError`. The `showToast` callback is injected
 * by the caller so this module stays framework-agnostic (no direct
 * import of the Toast composable — avoids circular deps and makes
 * testing trivial).
 */
export interface ErrorHandlerOptions {
  showToast?: (opts: {
    variant: 'error' | 'warning';
    title: string;
    description?: string;
  }) => void;
  /** Optional i18n `t()` function for localized messages. */
  t?: (key: string) => string;
}

/**
 * Handle an unknown error. If it's an `ApiError`, surface a toast
 * with a localized message. Otherwise re-throw so unexpected errors
 * propagate to the global error boundary.
 */
export function handleApiError(
  error: unknown,
  options: ErrorHandlerOptions = {},
): void {
  if (!(error instanceof ApiError)) {
    // Not an API error — let it propagate.
    throw error;
  }

  const { showToast, t } = options;
  if (showToast === undefined) return;

  const i18nKey = mapErrorCodeToI18nKey(error.code);
  const title = t !== undefined ? t(i18nKey) : error.message;
  const variant = variantForStatus(error.status);

  showToast({ variant, title });
}
