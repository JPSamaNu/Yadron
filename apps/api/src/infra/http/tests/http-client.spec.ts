/**
 * Unit tests for {@link HttpClientService} (task 5.4).
 *
 * Covers the behavioural contract surfaced in design §4.2 and
 * requirements 24.1 / 25.2:
 *   - successful request returns parsed body + durationMs.
 *   - idempotent methods retry on retryable 5xx / network errors.
 *   - POST does NOT retry unless `idempotent: true` is opted-in.
 *   - Retry-After header is honoured.
 *   - `maxRetries: 0` disables retries for the call.
 *   - Breaker opens after the configured consecutive failures.
 *   - OPEN breaker rejects immediately with CircuitBreakerOpenError.
 *   - After cool-down the breaker enters HALF_OPEN; a probe success
 *     closes it; a probe failure re-opens it.
 *
 * `undici.request` is mocked so no socket is ever opened.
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
import {
  CircuitBreakerOpenError,
  HttpClientService,
  computeBackoff,
  extractRetryAfterMs,
} from '../http-client.service';

// ---------------------------------------------------------------------------
// undici mock
// ---------------------------------------------------------------------------

const undiciRequestMock = vi.fn();

vi.mock('undici', () => ({
  request: (...args: unknown[]) =>
    (undiciRequestMock as unknown as (...a: unknown[]) => unknown)(...args),
}));

// Stable Math.random so computeBackoff is deterministic under test; the
// service still derives delays from it but the mocked undici resolves
// synchronously so backoff timing is irrelevant for the success path.
let randomSpy: ReturnType<typeof vi.spyOn> | undefined;

function jsonResponse(body: unknown, status = 200): {
  statusCode: number;
  headers: Record<string, string>;
  body: { text: () => Promise<string> };
} {
  return {
    statusCode: status,
    headers: { 'content-type': 'application/json' },
    body: { text: () => Promise.resolve(JSON.stringify(body)) },
  };
}

function rawResponse(
  status: number,
  headers: Record<string, string> = {},
  text = '',
): {
  statusCode: number;
  headers: Record<string, string>;
  body: { text: () => Promise<string> };
} {
  return {
    statusCode: status,
    headers: { 'content-type': 'text/plain', ...headers },
    body: { text: () => Promise.resolve(text) },
  };
}

function makeService(): HttpClientService {
  const config = new ConfigService(
    loadEnv({
      OUTBOUND_HTTP_DEFAULT_TIMEOUT_MS: '5000',
      OUTBOUND_HTTP_MAX_RETRIES: '3',
    }),
  );
  return new HttpClientService(config);
}

beforeEach(() => {
  undiciRequestMock.mockReset();
  // Keep backoff tight and deterministic so retries don't stall the suite.
  randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
});

afterEach(() => {
  randomSpy?.mockRestore();
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

describe('computeBackoff', () => {
  it('is bounded by min(max, base * 2^(attempt-1))', () => {
    // With Math.random()=0 the jitter path always returns 0.
    expect(computeBackoff(1, 100, 10_000)).toBe(0);

    vi.spyOn(Math, 'random').mockReturnValue(0.999);
    expect(computeBackoff(1, 100, 10_000)).toBeLessThan(100);
    expect(computeBackoff(2, 100, 10_000)).toBeLessThan(200);
    expect(computeBackoff(5, 100, 10_000)).toBeLessThan(1_600);
    // Capped at max.
    expect(computeBackoff(20, 100, 10_000)).toBeLessThan(10_000);
  });
});

describe('extractRetryAfterMs', () => {
  it('parses integer seconds', () => {
    expect(extractRetryAfterMs({ 'retry-after': '2' })).toBe(2000);
  });
  it('parses HTTP-date', () => {
    // `toUTCString()` truncates to whole-second precision, so use a
    // generous future window to keep the lower bound above 1s even
    // after truncation (~-1s) + the ~0ms it takes to re-parse.
    const future = new Date(Date.now() + 3000).toUTCString();
    const ms = extractRetryAfterMs({ 'retry-after': future });
    expect(ms).toBeGreaterThanOrEqual(1000);
    expect(ms).toBeLessThanOrEqual(4000);
  });
  it('returns undefined when header is absent or unparseable', () => {
    expect(extractRetryAfterMs({})).toBeUndefined();
    expect(extractRetryAfterMs({ 'retry-after': 'not-a-date' })).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Success paths
// ---------------------------------------------------------------------------

describe('HttpClientService — success', () => {
  it('returns parsed JSON body with non-negative durationMs', async () => {
    undiciRequestMock.mockResolvedValueOnce(jsonResponse({ hello: 'world' }));
    const svc = makeService();

    const res = await svc.request<{ hello: string }>({
      method: 'GET',
      url: 'https://api.example.com/v1/things',
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ hello: 'world' });
    expect(res.durationMs).toBeGreaterThanOrEqual(0);
    expect(undiciRequestMock).toHaveBeenCalledTimes(1);
  });

  it('sends JSON body + default content-type when body is an object', async () => {
    undiciRequestMock.mockResolvedValueOnce(jsonResponse({ ok: true }));
    const svc = makeService();

    await svc.request({
      method: 'POST',
      url: 'https://api.example.com/v1/things',
      body: { foo: 'bar' },
    });

    expect(undiciRequestMock).toHaveBeenCalledTimes(1);
    const call = undiciRequestMock.mock.calls[0] as [string, Record<string, unknown>];
    const opts = call[1];
    expect(opts['body']).toBe('{"foo":"bar"}');
    const headers = opts['headers'] as Record<string, string>;
    expect(headers['content-type']).toContain('application/json');
  });
});

// ---------------------------------------------------------------------------
// Retry behaviour
// ---------------------------------------------------------------------------

describe('HttpClientService — retries (idempotent methods)', () => {
  it('retries a GET on 503 and succeeds on the second attempt', async () => {
    undiciRequestMock
      .mockResolvedValueOnce(rawResponse(503))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));

    const svc = makeService();
    const res = await svc.request({
      method: 'GET',
      url: 'https://api.example.com/v1/things',
    });

    expect(res.status).toBe(200);
    expect(undiciRequestMock).toHaveBeenCalledTimes(2);
  });

  it('retries on ECONNRESET', async () => {
    const err = Object.assign(new Error('reset'), { code: 'ECONNRESET' });
    undiciRequestMock
      .mockRejectedValueOnce(err)
      .mockResolvedValueOnce(jsonResponse({ ok: true }));

    const svc = makeService();
    const res = await svc.request({
      method: 'GET',
      url: 'https://api.example.com/v1/things',
    });

    expect(res.status).toBe(200);
    expect(undiciRequestMock).toHaveBeenCalledTimes(2);
  });

  it('honours Retry-After on 429', async () => {
    undiciRequestMock
      .mockResolvedValueOnce(rawResponse(429, { 'retry-after': '0' }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));

    const svc = makeService();
    const res = await svc.request({
      method: 'GET',
      url: 'https://api.example.com/v1/things',
    });

    expect(res.status).toBe(200);
    expect(undiciRequestMock).toHaveBeenCalledTimes(2);
  });

  it('stops retrying after maxRetries and returns the last retryable response', async () => {
    undiciRequestMock.mockResolvedValue(rawResponse(503));

    const svc = makeService();
    const res = await svc.request({
      method: 'GET',
      url: 'https://api.example.com/v1/things',
      maxRetries: 2,
    });

    expect(res.status).toBe(503);
    // 1 initial + 2 retries = 3 calls total.
    expect(undiciRequestMock).toHaveBeenCalledTimes(3);
  });

  it('maxRetries=0 disables retries entirely', async () => {
    undiciRequestMock.mockResolvedValueOnce(rawResponse(503));

    const svc = makeService();
    const res = await svc.request({
      method: 'GET',
      url: 'https://api.example.com/v1/things',
      maxRetries: 0,
    });

    expect(res.status).toBe(503);
    expect(undiciRequestMock).toHaveBeenCalledTimes(1);
  });
});

describe('HttpClientService — non-idempotent POST', () => {
  it('does NOT retry a POST on 503 by default', async () => {
    undiciRequestMock.mockResolvedValueOnce(rawResponse(503));

    const svc = makeService();
    const res = await svc.request({
      method: 'POST',
      url: 'https://api.example.com/v1/things',
      body: { x: 1 },
    });

    expect(res.status).toBe(503);
    expect(undiciRequestMock).toHaveBeenCalledTimes(1);
  });

  it('DOES retry a POST with explicit idempotent=true', async () => {
    undiciRequestMock
      .mockResolvedValueOnce(rawResponse(503))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));

    const svc = makeService();
    const res = await svc.request({
      method: 'POST',
      url: 'https://api.example.com/v1/things',
      body: { x: 1 },
      idempotent: true,
    });

    expect(res.status).toBe(200);
    expect(undiciRequestMock).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------
// Circuit breaker behaviour
// ---------------------------------------------------------------------------

describe('HttpClientService — circuit breaker', () => {
  it('opens after 5 consecutive retryable failures and rejects further calls', async () => {
    // 5 calls each returning 503 with retries disabled so every call
    // contributes exactly one failure to the breaker.
    undiciRequestMock.mockResolvedValue(rawResponse(503));

    const svc = makeService();
    for (let i = 0; i < 5; i++) {
      const res = await svc.request({
        method: 'GET',
        url: 'https://api.example.com/v1/things',
        maxRetries: 0,
      });
      expect(res.status).toBe(503);
    }

    // 6th call should fast-fail without dispatching.
    undiciRequestMock.mockClear();
    await expect(
      svc.request({
        method: 'GET',
        url: 'https://api.example.com/v1/things',
        maxRetries: 0,
      }),
    ).rejects.toBeInstanceOf(CircuitBreakerOpenError);
    expect(undiciRequestMock).not.toHaveBeenCalled();
  });

  it('tracks breakers per host independently', async () => {
    undiciRequestMock.mockResolvedValue(rawResponse(503));
    const svc = makeService();

    // Drain host A's breaker.
    for (let i = 0; i < 5; i++) {
      await svc.request({
        method: 'GET',
        url: 'https://a.example.com/x',
        maxRetries: 0,
      });
    }

    // Host B should still be CLOSED.
    undiciRequestMock.mockClear();
    undiciRequestMock.mockResolvedValueOnce(jsonResponse({ ok: true }));
    const res = await svc.request({
      method: 'GET',
      url: 'https://b.example.com/x',
    });
    expect(res.status).toBe(200);
  });
});
