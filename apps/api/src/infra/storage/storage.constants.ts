/**
 * Storage module constants (task 5.3).
 *
 * Colocated in a separate file so tests and future providers (e.g. a
 * signed-URL cache in Phase 2) can import tokens and default options
 * without pulling in the full `@aws-sdk/client-s3` transitive closure
 * just to reference a symbol.
 *
 * Design refs: §4.2 (`infra/storage`).
 */

/**
 * Default TTL for signed GET URLs when callers do not specify one.
 *
 * 10 minutes balances two concerns:
 *   - Long enough for a user to click through from an email or admin
 *     screen (label PDF, CFDI XML/PDF) without racing the URL expiry.
 *   - Short enough that an accidentally logged or screenshotted URL
 *     stops working before it can be exploited (requirement 23.7 —
 *     minimize window during which sensitive fiscal artifacts are
 *     reachable from a leaked link).
 *
 * Callers that need longer windows (batch exports, operator
 * investigations) pass an explicit `expiresInSeconds` to
 * `StorageService#getSignedUrl`.
 */
export const DEFAULT_SIGNED_URL_TTL_SECONDS = 600;

/**
 * Maximum TTL AWS's SigV4 presigner allows for a signed URL: 7 days.
 * Passing a larger value silently clips at the SDK boundary, which is a
 * surprising footgun. `StorageService#getSignedUrl` clamps explicitly
 * and throws a clean error if the caller requests beyond this bound.
 */
export const MAX_SIGNED_URL_TTL_SECONDS = 60 * 60 * 24 * 7;

/**
 * Error message emitted by every `StorageService` op when the service
 * was constructed without the full S3 env set. Shared constant so tests
 * can assert against it without duplicating the string.
 */
export const STORAGE_NOT_CONFIGURED_MESSAGE =
  'StorageService is not configured. Set S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY and restart the API.';
