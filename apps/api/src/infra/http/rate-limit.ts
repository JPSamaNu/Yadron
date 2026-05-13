/**
 * `@fastify/rate-limit` options builder.
 *
 * Requirement 23.2 — rate limiting is applied globally and tightened on
 * authentication + webhook routes so credential-stuffing and webhook replay
 * attempts are throttled before they reach the domain layer.
 *
 * Design refs: §1.15 (three-layer caching — Redis is the per-node bucket
 * store so horizontal scale of the API tier does not multiply each user's
 * allowance), §8.1 (`security-baseline.md`).
 *
 * Strategy:
 *   - A single plugin registration at global scope covers the generous
 *     default bucket (every HTTP request).
 *   - Stricter buckets for sensitive routes are applied per-route at the
 *     controller layer, consuming the `SENSITIVE_AUTH_BUCKET` and
 *     `WEBHOOK_BUCKET` descriptors exported below. The controller code
 *     that ships in task 8.x / 11.x will opt-in to these by setting
 *     `config: { rateLimit: ... }` on the Fastify route.
 *   - When Redis is configured (`REDIS_URL` set, land in task 5.1), the
 *     bucket store is a shared Redis store so multiple pods share the
 *     counters. Until Redis lands, the default in-process store is used —
 *     the plugin API is identical, only the store changes.
 */

import type { FastifyRequest } from 'fastify';

import type { ConfigService } from '../config/config.service';

/**
 * Per-route rate-limit descriptor.
 *
 * Fastify accepts `config: { rateLimit: { max, timeWindow } }` on every
 * route definition. We expose descriptors rather than raw options so the
 * numbers live in one place and can evolve independently of each
 * controller.
 */
export interface RateLimitBucket {
  /** Requests allowed in the rolling `timeWindow`. */
  max: number;
  /** Time window, accepted as the human-readable string fastify parses. */
  timeWindow: string;
}

/**
 * Default bucket applied globally to every route unless the route opts into
 * a different one. 120 req/min/IP is generous enough to cover normal SPA
 * browsing while slowing naive scanners.
 */
export const DEFAULT_BUCKET: RateLimitBucket = {
  max: 120,
  timeWindow: '1 minute',
};

/**
 * Tight bucket for authentication endpoints: login, refresh, register,
 * forgot/reset password, email verification. 10 req/min/IP keeps the
 * surface usable for legitimate retries while making credential stuffing
 * unproductive.
 */
export const SENSITIVE_AUTH_BUCKET: RateLimitBucket = {
  max: 10,
  timeWindow: '1 minute',
};

/**
 * Bucket for inbound webhook handlers (payment gateways, carriers). The
 * limit is per-IP and sized to accommodate burst replays from a gateway's
 * retry logic without letting a misconfigured integration flood the API.
 */
export const WEBHOOK_BUCKET: RateLimitBucket = {
  max: 300,
  timeWindow: '1 minute',
};

/**
 * Resolve the key used to bucket rate-limit counters for a given request.
 *
 * When a request carries an authenticated user context (attached by the
 * auth interceptor in task 8.4), we bucket on `userId` so a single user
 * on NAT-shared IPs still gets a predictable allowance. Otherwise we fall
 * back to the remote IP — `req.ip` — which Fastify populates from the
 * socket address and `X-Forwarded-For` once `trustProxy` is enabled.
 *
 * Exported so unit tests can validate both branches without standing up
 * Fastify.
 */
export function keyGenerator(req: FastifyRequest): string {
  const userContext = (req as { userContext?: { userId?: string } }).userContext;
  if (userContext?.userId !== undefined && userContext.userId.length > 0) {
    return 'user:' + userContext.userId;
  }
  return 'ip:' + (req.ip ?? 'unknown');
}

/**
 * The runtime shape accepted by `@fastify/rate-limit`'s global registration.
 * The library's exported `FastifyRateLimitOptions` is a union that hides
 * these fields from the caller; we re-declare the subset we set so both
 * the production caller and the unit tests get strongly-typed access.
 */
export interface GlobalRateLimitPluginOptions {
  global: boolean;
  max: number;
  timeWindow: string;
  keyGenerator: typeof keyGenerator;
  addHeaders: {
    'x-ratelimit-limit': boolean;
    'x-ratelimit-remaining': boolean;
    'x-ratelimit-reset': boolean;
    'retry-after': boolean;
  };
}

/**
 * Build the global rate-limit plugin options.
 *
 * The returned object is passed to `app.register(rateLimit, options)` so
 * the plugin sets up its global hook. Route-specific tightening happens
 * per-route via the exported buckets.
 *
 * `configService` is threaded through so a future task (5.1) can swap the
 * in-process store for a Redis-backed one without changing this signature.
 */
export function buildRateLimitOptions(
  configService: ConfigService,
): GlobalRateLimitPluginOptions {
  // `configService` is consumed once the Redis store is wired in task 5.1.
  // Today the parameter is kept in the signature so callers never need to
  // revisit `main.ts` when that change lands.
  void configService;
  return {
    global: true,
    max: DEFAULT_BUCKET.max,
    timeWindow: DEFAULT_BUCKET.timeWindow,
    keyGenerator,
    // Emit the standard `retry-after`, `x-ratelimit-limit`, `x-ratelimit-remaining`,
    // `x-ratelimit-reset` headers so clients can back off intelligently.
    addHeaders: {
      'x-ratelimit-limit': true,
      'x-ratelimit-remaining': true,
      'x-ratelimit-reset': true,
      'retry-after': true,
    },
    // The default error response from the plugin is already JSON but its
    // shape is `{ statusCode, error, message }` — we want the `ApiError`
    // envelope from task 2.7. The global exception filter handles that
    // translation because the plugin throws `HttpError(429)`.
  };
}
