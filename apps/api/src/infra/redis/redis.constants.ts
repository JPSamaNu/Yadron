/**
 * Redis module constants (task 5.1).
 *
 * Extracted into their own file so both production wiring (`redis.module.ts`)
 * and tests can import them without pulling in the full service (and
 * therefore the `ioredis` dependency) just to reference an injection token
 * or a key prefix.
 *
 * Design refs: §1.14 (queues — BullMQ on Redis), §1.15 (three-layer cache
 * Redis tier), §4.2 (`infra/redis`).
 */

/**
 * DI token for the underlying `ioredis` client. The service exposes a typed
 * wrapper, but low-level consumers (BullMQ queue registration, Lua scripts
 * shared with the permission cache) occasionally need the raw client —
 * this token lets them inject it without violating the boundary rule in
 * `eslint-plugin-boundaries`.
 *
 * Kept as a `Symbol` so it collides with nothing in the global string-token
 * namespace; mirrors how `ConfigModule` names its `ENV_TOKEN`.
 */
export const REDIS_CLIENT = Symbol('yadron.redis.client');

/**
 * Default `ioredis` connection options applied on top of whatever the
 * connection URL encodes. Kept here (rather than inline in the factory) so
 * tests can reuse the exact same defaults and so future ops tuning has a
 * single place to land.
 *
 * - `lazyConnect: true` — we do NOT open a socket at construction time.
 *   `RedisService#onModuleInit` calls `connect()` explicitly when a URL is
 *   present, and unit tests can construct the service without hitting the
 *   network. Also gives us a deterministic "no Redis configured" boot that
 *   the spec requires (task 5.1 "Done when … starts without REDIS_URL …
 *   still boots").
 * - `maxRetriesPerRequest: 3` — bounds per-command retry amplification so
 *   a flaky Redis doesn't cascade latency into HTTP p99 (design §6
 *   reliability). `null` would disable retries entirely and is reserved
 *   for BullMQ workers which have their own retry semantics.
 * - `enableAutoPipelining: true` — bundles commands issued in the same
 *   event-loop tick into a single network round trip. Upstash's
 *   per-command latency (typically 30–80ms cross-region) makes this a
 *   meaningful optimization and it is transparent to the API.
 */
export const DEFAULT_REDIS_OPTIONS = Object.freeze({
  lazyConnect: true,
  maxRetriesPerRequest: 3,
  enableAutoPipelining: true,
});
