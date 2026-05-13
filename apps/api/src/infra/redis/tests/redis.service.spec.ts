/**
 * Unit tests for `RedisService` (task 5.1).
 *
 * Requirement 25.3 — `/healthz/redis` reachability probe exercises the
 * service's `ping()` method, which these tests drive directly so the
 * probe's contract (never throw, report latency) is pinned down without
 * needing a live Redis.
 *
 * Requirement 27.2 — the service tolerates a missing or failed
 * connection so `/healthz`, unit suites, and the OpenAPI doc still boot.
 * These tests assert both branches: a clean "no URL" boot and a failed
 * connect at `onModuleInit`.
 *
 * NOTE on mocking: we mock `ioredis` entirely so the test exercises the
 * service's behaviour (lazy connect, readiness gating, shutdown
 * semantics, op wrappers) without opening a socket. A separate
 * integration test against the Docker-compose Redis covers wire-level
 * behaviour.
 */

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from 'vitest';

import { ConfigService } from '../../config/config.service';
import { loadEnv } from '../../config/env';
import { RedisService } from '../redis.service';

// ---------------------------------------------------------------------------
// `ioredis` mock. A single shared `fakeClient` is recreated in `beforeEach`
// and returned by the mocked `Redis` constructor so each test starts from a
// clean slate without re-mocking the module.
// ---------------------------------------------------------------------------

interface FakeClient {
  connect: Mock;
  quit: Mock;
  disconnect: Mock;
  get: Mock;
  set: Mock;
  del: Mock;
  incr: Mock;
  expire: Mock;
  mget: Mock;
  pipeline: Mock;
  eval: Mock;
  ping: Mock;
}

let fakeClient: FakeClient;
let redisConstructorMock: Mock;

vi.mock('ioredis', () => {
  return {
    Redis: vi.fn().mockImplementation(() => fakeClient),
  };
});

function makeFakeClient(): FakeClient {
  return {
    connect: vi.fn().mockResolvedValue(undefined),
    quit: vi.fn().mockResolvedValue('OK'),
    disconnect: vi.fn(),
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
    incr: vi.fn(),
    expire: vi.fn(),
    mget: vi.fn(),
    pipeline: vi.fn(),
    eval: vi.fn(),
    ping: vi.fn(),
  };
}

function makeConfig(env: NodeJS.ProcessEnv = {}): ConfigService {
  return new ConfigService(loadEnv(env));
}

async function makeReadyService(
  env: NodeJS.ProcessEnv = { REDIS_URL: 'redis://127.0.0.1:6379' },
): Promise<RedisService> {
  const service = new RedisService(makeConfig(env));
  await service.onModuleInit();
  return service;
}

beforeEach(async () => {
  fakeClient = makeFakeClient();
  const ioredis = await import('ioredis');
  redisConstructorMock = ioredis.Redis as unknown as Mock;
  redisConstructorMock.mockClear();
  redisConstructorMock.mockImplementation(() => fakeClient);
});

afterEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Construction + lifecycle
// ---------------------------------------------------------------------------

describe('RedisService — construction without REDIS_URL', () => {
  it('does not instantiate an ioredis client when REDIS_URL is unset', () => {
    const service = new RedisService(makeConfig({}));
    expect(redisConstructorMock).not.toHaveBeenCalled();
    expect(service.isReady).toBe(false);
  });

  it('boots cleanly without a URL (onModuleInit is a no-op)', async () => {
    const service = new RedisService(makeConfig({}));
    await expect(service.onModuleInit()).resolves.toBeUndefined();
    expect(service.isReady).toBe(false);
  });

  it('throws from every op when unready', async () => {
    const service = new RedisService(makeConfig({}));
    await service.onModuleInit();

    expect(() => service.assertReady()).toThrowError(
      /RedisService is not connected/,
    );
    await expect(service.get('k')).rejects.toThrowError(
      /RedisService is not connected/,
    );
    await expect(service.set('k', 'v')).rejects.toThrowError(
      /RedisService is not connected/,
    );
  });

  it('ping() returns { ok: false, latencyMs: 0 } when unready', async () => {
    const service = new RedisService(makeConfig({}));
    await service.onModuleInit();

    const result = await service.ping();
    expect(result).toEqual({ ok: false, latencyMs: 0 });
  });

  it('onModuleDestroy is a no-op when the client was never created', async () => {
    const service = new RedisService(makeConfig({}));
    await service.onModuleInit();
    await expect(service.onModuleDestroy()).resolves.toBeUndefined();
  });
});

describe('RedisService — construction with REDIS_URL', () => {
  it('passes the URL to the ioredis constructor alongside default options', () => {
    new RedisService(makeConfig({ REDIS_URL: 'redis://127.0.0.1:6379' }));

    expect(redisConstructorMock).toHaveBeenCalledTimes(1);
    const [url, options] = redisConstructorMock.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(url).toBe('redis://127.0.0.1:6379');
    // The spec requires lazy connection and bounded retries.
    expect(options['lazyConnect']).toBe(true);
    expect(options['maxRetriesPerRequest']).toBe(3);
  });

  it('forwards an Upstash rediss:// URL verbatim (TLS handled by ioredis)', () => {
    const url = 'rediss://default:tok@up.upstash.io:6379';
    new RedisService(makeConfig({ REDIS_URL: url }));

    const [forwardedUrl] = redisConstructorMock.mock.calls[0] as [string];
    expect(forwardedUrl).toBe(url);
  });

  it('connects on onModuleInit and flips isReady=true', async () => {
    const service = await makeReadyService();

    expect(fakeClient.connect).toHaveBeenCalledTimes(1);
    expect(service.isReady).toBe(true);
  });

  it('survives a failed boot-time connect and stays unready', async () => {
    fakeClient.connect.mockRejectedValueOnce(new Error('ECONNREFUSED'));

    const service = new RedisService(
      makeConfig({ REDIS_URL: 'redis://127.0.0.1:6379' }),
    );
    // Must not throw — requirement 27.2 keeps the process alive even when
    // a dependency is unreachable.
    await expect(service.onModuleInit()).resolves.toBeUndefined();
    expect(service.isReady).toBe(false);
  });

  it('calls quit() on shutdown when connected', async () => {
    const service = await makeReadyService();

    await service.onModuleDestroy();
    expect(fakeClient.quit).toHaveBeenCalledTimes(1);
    expect(service.isReady).toBe(false);
  });

  it('falls back to disconnect() when quit() rejects', async () => {
    const service = await makeReadyService();
    fakeClient.quit.mockRejectedValueOnce(new Error('socket already closed'));

    await expect(service.onModuleDestroy()).resolves.toBeUndefined();
    expect(fakeClient.disconnect).toHaveBeenCalledTimes(1);
    expect(service.isReady).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Op wrappers
// ---------------------------------------------------------------------------

describe('RedisService — op wrappers', () => {
  it('get() delegates to ioredis.get', async () => {
    const service = await makeReadyService();
    fakeClient.get.mockResolvedValueOnce('value-1');

    await expect(service.get('k1')).resolves.toBe('value-1');
    expect(fakeClient.get).toHaveBeenCalledWith('k1');
  });

  it('set() without TTL emits a plain SET', async () => {
    const service = await makeReadyService();
    fakeClient.set.mockResolvedValueOnce('OK');

    await expect(service.set('k', 'v')).resolves.toBe('OK');
    expect(fakeClient.set).toHaveBeenCalledWith('k', 'v');
  });

  it('set() with ttlSeconds emits SET … EX ttl atomically', async () => {
    const service = await makeReadyService();
    fakeClient.set.mockResolvedValueOnce('OK');

    await service.set('k', 'v', 60);
    expect(fakeClient.set).toHaveBeenCalledWith('k', 'v', 'EX', 60);
  });

  it('del() short-circuits on empty keys', async () => {
    const service = await makeReadyService();

    await expect(service.del()).resolves.toBe(0);
    expect(fakeClient.del).not.toHaveBeenCalled();
  });

  it('del() forwards a variadic list of keys to ioredis', async () => {
    const service = await makeReadyService();
    fakeClient.del.mockResolvedValueOnce(2);

    await expect(service.del('a', 'b')).resolves.toBe(2);
    expect(fakeClient.del).toHaveBeenCalledWith('a', 'b');
  });

  it('incr() delegates to ioredis.incr', async () => {
    const service = await makeReadyService();
    fakeClient.incr.mockResolvedValueOnce(7);

    await expect(service.incr('counter')).resolves.toBe(7);
    expect(fakeClient.incr).toHaveBeenCalledWith('counter');
  });

  it('expire() narrows the ioredis 1/0 result into a boolean', async () => {
    const service = await makeReadyService();
    fakeClient.expire.mockResolvedValueOnce(1);
    await expect(service.expire('k', 30)).resolves.toBe(true);

    fakeClient.expire.mockResolvedValueOnce(0);
    await expect(service.expire('missing', 30)).resolves.toBe(false);
  });

  it('mget() short-circuits on empty keys', async () => {
    const service = await makeReadyService();

    await expect(service.mget()).resolves.toEqual([]);
    expect(fakeClient.mget).not.toHaveBeenCalled();
  });

  it('mget() forwards the variadic keys and returns nullable strings', async () => {
    const service = await makeReadyService();
    fakeClient.mget.mockResolvedValueOnce(['a', null, 'c']);

    await expect(service.mget('k1', 'k2', 'k3')).resolves.toEqual([
      'a',
      null,
      'c',
    ]);
    expect(fakeClient.mget).toHaveBeenCalledWith('k1', 'k2', 'k3');
  });

  it('pipeline() returns the raw ioredis pipeline', async () => {
    const service = await makeReadyService();
    const fakePipeline = { exec: vi.fn() };
    fakeClient.pipeline.mockReturnValueOnce(fakePipeline);

    expect(service.pipeline()).toBe(fakePipeline);
  });

  it('eval() forwards numberOfKeys followed by keys and args', async () => {
    const service = await makeReadyService();
    fakeClient.eval.mockResolvedValueOnce(42);

    const script = 'return 42';
    await expect(
      service.eval(script, ['k1', 'k2'], ['a1', 3]),
    ).resolves.toBe(42);
    expect(fakeClient.eval).toHaveBeenCalledWith(script, 2, 'k1', 'k2', 'a1', 3);
  });
});

// ---------------------------------------------------------------------------
// Health probe
// ---------------------------------------------------------------------------

describe('RedisService — ping()', () => {
  it('reports ok=true with non-negative latency when Redis returns PONG', async () => {
    const service = await makeReadyService();
    fakeClient.ping.mockResolvedValueOnce('PONG');

    const result = await service.ping();
    expect(result.ok).toBe(true);
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('reports ok=false when Redis answers something other than PONG', async () => {
    const service = await makeReadyService();
    fakeClient.ping.mockResolvedValueOnce('NOPE');

    const result = await service.ping();
    expect(result.ok).toBe(false);
  });

  it('reports ok=false and never throws when PING rejects', async () => {
    const service = await makeReadyService();
    fakeClient.ping.mockRejectedValueOnce(new Error('connection lost'));

    const result = await service.ping();
    expect(result.ok).toBe(false);
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });
});
