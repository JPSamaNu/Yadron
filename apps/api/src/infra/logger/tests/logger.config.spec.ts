import { describe, expect, it } from 'vitest';

import { ConfigService } from '../../config/config.service';
import type { Env } from '../../config/env';
import {
  buildErrorObject,
  buildLoggerOptions,
  buildSuccessObject,
  reqCustomProps,
  resolveTraceId,
} from '../logger.config';

/**
 * Unit tests for the pino logger configuration.
 *
 * Requirement 25.1 — every JSON log line must carry `traceId`, `method`,
 * `path`, `statusCode`, `durationMs` (plus `userId`/`accountId` once the
 * auth interceptor from task 8.4 is wired). These tests lock down the
 * pure functions that feed those fields into pino-http.
 */

function makeConfig(overrides: Partial<Env> = {}): ConfigService {
  const env: Env = {
    NODE_ENV: 'test',
    PORT: 3000,
    HOST: '0.0.0.0',
    LOG_LEVEL: 'info',
    COOKIE_SECRET: 'dev-only-cookie-secret-please-change-in-production',
    // OTEL fields landed in task 2.5; default to disabled here so the
    // logger tests don't spin up the tracing SDK.
    OTEL_ENABLED: false,
    OTEL_SERVICE_NAME: 'yadron-api',
    // Sentry fields landed in task 2.6; default to a benign value so the
    // logger tests don't need to know about the Sentry bootstrap.
    SENTRY_TRACES_SAMPLE_RATE: 0.1,
    SENTRY_ENVIRONMENT: 'test',
    // Helmet / HSTS fields landed in task 2.8; default to the resolved
    // values the env transform would produce so the logger tests stay
    // decoupled from header policy.
    HSTS_MAX_AGE_SECONDS: 63072000,
    HSTS_INCLUDE_SUBDOMAINS: true,
    HSTS_PRELOAD: false,
    // Prisma field landed in task 3.1; left undefined so the logger tests
    // don't need to know about the database bootstrap.
    DATABASE_URL: undefined,
    // Redis (task 5.1) / BullMQ (task 5.2) / Mailer / S3 / outbound HTTP
    // fields — left at their canonical test defaults so the logger
    // fixture carries a complete `Env` without pulling the rest of the
    // infrastructure into scope.
    REDIS_URL: undefined,
    QUEUE_PREFIX: 'bull',
    MAIL_DRIVER: 'log',
    MAIL_FROM: 'no-reply@yadron.dev',
    MAIL_HOST: 'mailhog',
    MAIL_PORT: 1025,
    MAIL_POSTMARK_TOKEN: undefined,
    S3_ENDPOINT: undefined,
    S3_REGION: undefined,
    S3_BUCKET: undefined,
    S3_ACCESS_KEY_ID: undefined,
    S3_SECRET_ACCESS_KEY: undefined,
    S3_FORCE_PATH_STYLE: true,
    OUTBOUND_HTTP_DEFAULT_TIMEOUT_MS: 10000,
    OUTBOUND_HTTP_MAX_RETRIES: 3,
    OUTBOX_DRAINER_ENABLED: false,
    OUTBOX_DRAINER_INTERVAL_MS: 2000,
    OUTBOX_DRAINER_BATCH_SIZE: 100,
    OUTBOX_DRAINER_MAX_ATTEMPTS: 10,
    AUTH_ARGON_MEMORY_KIB: 65536,
    AUTH_ARGON_TIME_COST: 3,
    AUTH_ARGON_PARALLELISM: 1,
    AUTH_JWT_ISSUER: 'yadron-api',
    AUTH_JWT_AUDIENCE: 'yadron-web',
    AUTH_JWT_ACCESS_TTL_SECONDS: 900,
    AUTH_JWT_PRIVATE_KEY_PEM: undefined,
    AUTH_JWT_PUBLIC_KEY_PEM: undefined,
    AUTH_REFRESH_TTL_DAYS: 30,
    AUTH_VERIFICATION_TOKEN_TTL_HOURS: 24,
    AUTH_PASSWORD_RESET_TOKEN_TTL_MINUTES: 60,
    WEB_APP_BASE_URL: 'http://localhost:5173',
    ...overrides,
  };
  return new ConfigService(env);
}

describe('resolveTraceId', () => {
  it('returns the inbound X-Request-Id header verbatim when present', () => {
    const id = resolveTraceId({ headers: { 'x-request-id': 'trace-abc' } });
    expect(id).toBe('trace-abc');
  });

  it('uses the first value when X-Request-Id is an array header', () => {
    const id = resolveTraceId({
      headers: { 'x-request-id': ['trace-first', 'trace-second'] },
    });
    expect(id).toBe('trace-first');
  });

  it('falls back to a UUID when the header is missing', () => {
    const id = resolveTraceId({ headers: {} });
    // RFC-4122 UUID v4 shape: 8-4-4-4-12 hex segments.
    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it('falls back to a UUID when the header is an empty string', () => {
    const id = resolveTraceId({ headers: { 'x-request-id': '' } });
    expect(id).not.toBe('');
    expect(id.length).toBeGreaterThan(0);
  });

  it('falls back to a UUID when the header is an empty array', () => {
    const id = resolveTraceId({ headers: { 'x-request-id': [] } });
    expect(id.length).toBeGreaterThan(0);
  });
});

describe('reqCustomProps', () => {
  it('returns traceId plus undefined user context keys before auth runs', () => {
    const req = {
      id: 'trace-abc',
      headers: {},
    } as unknown as Parameters<typeof reqCustomProps>[0];
    const res = {} as Parameters<typeof reqCustomProps>[1];

    const props = reqCustomProps(req, res);

    expect(props).toEqual({
      traceId: 'trace-abc',
      userId: undefined,
      accountId: undefined,
    });
  });

  it('surfaces userId/accountId once the auth interceptor attaches them', () => {
    const req = {
      id: 'trace-abc',
      headers: {},
      userContext: { userId: 'u-1', accountId: 'a-1' },
    } as unknown as Parameters<typeof reqCustomProps>[0];
    const res = {} as Parameters<typeof reqCustomProps>[1];

    const props = reqCustomProps(req, res);

    expect(props).toEqual({
      traceId: 'trace-abc',
      userId: 'u-1',
      accountId: 'a-1',
    });
  });
});

describe('buildSuccessObject', () => {
  it('merges method, path, and statusCode into the finished-request object', () => {
    const req = { method: 'GET', url: '/healthz' } as Parameters<
      typeof buildSuccessObject
    >[0];
    const res = { statusCode: 200 } as Parameters<
      typeof buildSuccessObject
    >[1];
    const base = { durationMs: 4, res: { statusCode: 200 } };

    const out = buildSuccessObject(req, res, base);

    expect(out).toEqual({
      durationMs: 4,
      res: { statusCode: 200 },
      method: 'GET',
      path: '/healthz',
      statusCode: 200,
    });
  });
});

describe('buildErrorObject', () => {
  it('matches the success shape (error itself is pino-http `err`)', () => {
    const req = { method: 'POST', url: '/boom' } as Parameters<
      typeof buildErrorObject
    >[0];
    const res = { statusCode: 500 } as Parameters<typeof buildErrorObject>[1];
    const base = { durationMs: 12, err: new Error('bang') };

    const out = buildErrorObject(req, res, new Error('bang'), base);

    expect(out['method']).toBe('POST');
    expect(out['path']).toBe('/boom');
    expect(out['statusCode']).toBe(500);
    expect(out['durationMs']).toBe(12);
  });
});

describe('buildLoggerOptions', () => {
  it('wires the renamed `durationMs` attribute and success message', () => {
    const opts = buildLoggerOptions(makeConfig());
    expect(opts.pinoHttp).toBeDefined();
    // narrow — we know `pinoHttp` is the Options shape in tests.
    const http = opts.pinoHttp as {
      customAttributeKeys?: { responseTime?: string };
      customSuccessMessage?: () => string;
      customErrorMessage?: () => string;
      level?: string;
      genReqId?: (req: { headers: Record<string, string> }) => string;
    };
    expect(http.customAttributeKeys?.responseTime).toBe('durationMs');
    expect(http.customSuccessMessage?.()).toBe('request completed');
    expect(http.customErrorMessage?.()).toBe('request completed');
    expect(http.level).toBe('info');
  });

  it('does not configure the pino-pretty transport in production/test', () => {
    const opts = buildLoggerOptions(makeConfig({ NODE_ENV: 'production' }));
    const http = opts.pinoHttp as { transport?: unknown };
    expect(http.transport).toBeUndefined();
  });

  it('enables pino-pretty in development for readable local output', () => {
    const opts = buildLoggerOptions(makeConfig({ NODE_ENV: 'development' }));
    const http = opts.pinoHttp as {
      transport?: { target?: string };
    };
    expect(http.transport?.target).toBe('pino-pretty');
  });
});
