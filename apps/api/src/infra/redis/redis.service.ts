/**
 * `RedisService` — the single entry point for Redis access across the API
 * (task 5.1).
 *
 * Design refs:
 *   - §1.14 — BullMQ runs on Redis; queue wiring in task 5.2 will inject
 *     the underlying client via the `REDIS_CLIENT` token.
 *   - §1.15 — Redis is the cross-process cache tier (permission resolver,
 *     carrier rate cards, idempotency keys).
 *   - §4.2 — `infra/redis` owns the connection lifecycle; feature modules
 *     never instantiate `ioredis` directly.
 *
 * Requirement refs:
 *   - 25.3 — readiness probes include Redis reachability. The
 *     `/healthz/redis` sub-probe (see `redis.health.controller.ts`) calls
 *     `ping()` from here.
 *   - 27.2 — the service tolerates a missing connection (lazy boot) so
 *     `/healthz`, unit suites, and the OpenAPI doc stay reachable even
 *     when Redis is down or unconfigured.
 *
 * Lifecycle contract mirrors `PrismaService` (task 3.1):
 *   - Constructor builds the client with `lazyConnect: true` so no socket
 *     opens until `onModuleInit` explicitly connects. When `REDIS_URL` is
 *     unset, the service stays in a lazy state and every op throws a
 *     deterministic `Error` via `assertReady` — the spec requires the
 *     process to still boot so health/config/OpenAPI routes keep working.
 *   - `onModuleDestroy` calls `client.quit()` so Nest's `enableShutdownHooks`
 *     drains pending commands cleanly. Falls back to `disconnect()` if
 *     `quit()` rejects (happens when the socket is already dead).
 */

import {
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { Redis, type ChainableCommander } from 'ioredis';

import { ConfigService } from '../config/config.service';

import { DEFAULT_REDIS_OPTIONS } from './redis.constants';

/**
 * Result of a `/healthz/redis` probe. Surfaces the measured PING latency
 * so operators can spot degraded Upstash round trips before they page.
 */
export interface RedisPingResult {
  ok: boolean;
  latencyMs: number;
}

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis | null;
  private connected = false;

  constructor(private readonly configService: ConfigService) {
    const url = configService.redisUrl;
    if (url === undefined) {
      this.client = null;
      return;
    }
    // ioredis parses TLS + auth directly from the URL — `rediss://` flips
    // TLS on with SNI, and any `user:password@` segment is forwarded as
    // AUTH. No extra options are needed to make Upstash work.
    this.client = new Redis(url, DEFAULT_REDIS_OPTIONS);
  }

  async onModuleInit(): Promise<void> {
    if (this.client === null) {
      this.logger.warn(
        'REDIS_URL is not configured — RedisService will refuse ops until set.',
      );
      return;
    }
    try {
      await this.client.connect();
      this.connected = true;
    } catch (err) {
      // A failed boot-time connect must NOT crash the process — design
      // §6 keeps the API up even when Redis is degraded, and `/healthz`
      // must stay reachable so operators can diagnose the outage. The
      // service reports unready via `/healthz/redis`; live traffic that
      // needs Redis will throw via `assertReady()` at call time.
      this.connected = false;
      this.logger.error(
        `RedisService failed to connect on boot: ${(err as Error).message}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client === null || !this.connected) return;
    try {
      await this.client.quit();
    } catch {
      // Force-close if `quit()` fails (socket already dead, hung TLS
      // handshake). `disconnect()` is synchronous and never throws.
      this.client.disconnect();
    } finally {
      this.connected = false;
    }
  }

  /**
   * Guard for every public op. Throws a deterministic error when the
   * service was constructed without `REDIS_URL` or when the initial
   * connection failed, so callers see a clean failure instead of a
   * cryptic ioredis "Connection is closed" diagnostic.
   */
  assertReady(): void {
    if (this.client === null || !this.connected) {
      throw new Error(
        'RedisService is not connected. Set REDIS_URL and restart the API.',
      );
    }
  }

  /**
   * Returns `true` when the service holds a live connection. Used by
   * `/healthz/redis` to distinguish between "configured but down" and
   * "not configured at all" without throwing.
   */
  get isReady(): boolean {
    return this.client !== null && this.connected;
  }

  // ------------------------------------------------------------------
  // Typed op wrappers. Every method calls `assertReady()` first so
  // "Redis down" surfaces identically regardless of which op tripped
  // over it.
  // ------------------------------------------------------------------

  async get(key: string): Promise<string | null> {
    this.assertReady();
    return this.requireClient().get(key);
  }

  /**
   * Set `key` to `value`. When `ttlSeconds` is provided, emits `SET key
   * value EX ttl` atomically so the TTL is applied in the same round
   * trip. Without it, this is a plain `SET`.
   */
  async set(key: string, value: string, ttlSeconds?: number): Promise<'OK'> {
    this.assertReady();
    const client = this.requireClient();
    const result =
      ttlSeconds !== undefined
        ? await client.set(key, value, 'EX', ttlSeconds)
        : await client.set(key, value);
    // `ioredis` types `set` as `Promise<'OK' | null>` but the non-NX/XX
    // overload above always resolves `'OK'`. Narrow explicitly so
    // callers don't need to repeat the check.
    return result as 'OK';
  }

  async del(...keys: string[]): Promise<number> {
    this.assertReady();
    if (keys.length === 0) return 0;
    return this.requireClient().del(...keys);
  }

  async incr(key: string): Promise<number> {
    this.assertReady();
    return this.requireClient().incr(key);
  }

  /**
   * Set a TTL on `key`. Returns `true` when the TTL was applied, `false`
   * when the key does not exist (ioredis returns `1`/`0` — we narrow it).
   */
  async expire(key: string, ttlSeconds: number): Promise<boolean> {
    this.assertReady();
    const result = await this.requireClient().expire(key, ttlSeconds);
    return result === 1;
  }

  async mget(...keys: string[]): Promise<(string | null)[]> {
    this.assertReady();
    if (keys.length === 0) return [];
    return this.requireClient().mget(...keys);
  }

  /**
   * Start a MULTI/EXEC pipeline. Callers chain commands on the returned
   * `ChainableCommander` and invoke `.exec()` themselves. Exposing the
   * raw pipeline (rather than wrapping every command) keeps the type
   * surface manageable — ioredis's pipeline covers the full command set
   * and lints cleanly.
   */
  pipeline(): ChainableCommander {
    this.assertReady();
    return this.requireClient().pipeline();
  }

  /**
   * Execute a Lua script server-side. `keys` and `args` follow ioredis
   * conventions: `numberOfKeys` is inferred from `keys.length`, and the
   * raw client is called with the flat `[numKeys, ...keys, ...args]`
   * argument list. Return type is `unknown` because Lua scripts can
   * return heterogenous shapes; callers narrow at their boundary.
   */
  async eval(
    script: string,
    keys: readonly string[],
    args: readonly (string | number)[],
  ): Promise<unknown> {
    this.assertReady();
    return this.requireClient().eval(
      script,
      keys.length,
      ...keys,
      ...args,
    );
  }

  /**
   * Health-probe PING. Measures round-trip latency so the readiness
   * endpoint can surface degraded Upstash connectivity before it
   * manifests as HTTP p99 drift. Returns `{ ok: false, latencyMs: 0 }`
   * when the service is unready (unconfigured or disconnected) so the
   * probe never throws — design §6 requires health probes to be total.
   */
  async ping(): Promise<RedisPingResult> {
    if (!this.isReady) return { ok: false, latencyMs: 0 };
    const started = Date.now();
    try {
      const reply = await this.requireClient().ping();
      const latencyMs = Date.now() - started;
      return { ok: reply === 'PONG', latencyMs };
    } catch {
      return { ok: false, latencyMs: Date.now() - started };
    }
  }

  /**
   * Escape hatch for infrastructure modules (BullMQ queue registration
   * in task 5.2) that need the raw client. Not exported from the public
   * barrel — consumers should inject the `REDIS_CLIENT` token instead.
   *
   * @internal
   */
  getClient(): Redis {
    this.assertReady();
    return this.requireClient();
  }

  /**
   * Internal accessor that narrows `client` from `Redis | null` to
   * `Redis`. Every public method calls `assertReady()` first, which
   * already rejects the `null` case; this helper simply re-narrows for
   * TypeScript without a non-null assertion (forbidden by rule 29.6).
   */
  private requireClient(): Redis {
    if (this.client === null) {
      // Unreachable in practice — `assertReady` runs before every caller.
      // Keeping the explicit throw here satisfies the type narrower and
      // documents the invariant.
      throw new Error('RedisService client is null.');
    }
    return this.client;
  }
}
