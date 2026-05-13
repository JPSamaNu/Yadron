/**
 * Shared types for the outbound HTTP client (task 5.4).
 *
 * Kept in their own module so both `HttpClientService` and its tests can
 * import the types without pulling in the service class itself (which
 * would otherwise force tests to import `undici` as a side effect of
 * the module-level `import { request } from 'undici'` in
 * `http-client.service.ts`).
 */

/** HTTP verbs supported by `HttpClientService#request`. */
export type HttpMethod =
  | 'GET'
  | 'HEAD'
  | 'POST'
  | 'PUT'
  | 'PATCH'
  | 'DELETE';

/** Canonical header bag shape — `undici` tolerates `string | string[]`. */
export type HttpHeaders = Record<string, string | string[] | undefined>;

/**
 * Request options passed to `HttpClientService#request`. Intentionally
 * narrower than `undici.Dispatcher.RequestOptions` — carrier / PAC /
 * payment integrations only need the shape below, and keeping the
 * surface minimal lets the service apply its invariants (timeout,
 * retry, breaker) without callers smuggling in conflicting knobs.
 */
export interface HttpRequestOptions {
  method: HttpMethod;
  /** Absolute URL. `undici.request` also accepts a URL object; we keep strings only to keep logs grep-friendly. */
  url: string;
  headers?: HttpHeaders;
  /**
   * Body payload. Accepts the three shapes we produce in practice —
   * JSON object (serialized + `application/json` header applied when no
   * `Content-Type` was provided), raw string, or `Buffer` / typed array.
   * `null` / `undefined` means "no body".
   */
  body?: unknown;
  /**
   * Per-call override for the default outbound timeout. Falls back to
   * `ConfigService#outboundHttpDefaultTimeoutMs` when absent.
   */
  timeoutMs?: number;
  /**
   * Per-call override for the retry budget. Falls back to
   * `ConfigService#outboundHttpMaxRetries`. A value of 0 disables
   * retries for this call regardless of idempotency.
   */
  maxRetries?: number;
  /**
   * Force-enable retries on a method that would otherwise be treated as
   * non-idempotent (POST / PATCH). Callers set this when they know
   * their endpoint is safe to replay (e.g. a webhook handler that keys
   * on an `Idempotency-Key` header). Defaults to `false`; GET / HEAD /
   * PUT / DELETE are always treated as idempotent regardless.
   */
  idempotent?: boolean;
}

/**
 * Result of a successful request. Body is eagerly parsed to the
 * requested type so callers do not carry an undici stream around.
 */
export interface HttpResponse<T> {
  status: number;
  headers: HttpHeaders;
  body: T;
  /** Wall-clock elapsed time for the final (successful) attempt. */
  durationMs: number;
}
