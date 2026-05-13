/**
 * Unit tests for the rate-limit helpers (task 2.9).
 *
 * Requirement 23.2 — rate limiting is applied globally and tightened for
 * sensitive endpoints. These tests lock the exported buckets and the
 * `keyGenerator` so changes to either surface as a failing spec rather
 * than a silent security regression.
 */

import type { FastifyRequest } from 'fastify';
import { describe, expect, it } from 'vitest';

import { ConfigService } from '../../config/config.service';
import type { Env } from '../../config/env';
import {
  DEFAULT_BUCKET,
  SENSITIVE_AUTH_BUCKET,
  WEBHOOK_BUCKET,
  buildRateLimitOptions,
  keyGenerator,
} from '../rate-limit';

function makeConfig(overrides: Partial<Env> = {}): ConfigService {
  const env: Env = {
    NODE_ENV: 'test',
    PORT: 3000,
    HOST: '0.0.0.0',
    LOG_LEVEL: 'info',
    COOKIE_SECRET: 'dev-only-cookie-secret-please-change-in-production',
    OTEL_ENABLED: false,
    OTEL_SERVICE_NAME: 'yadron-api',
    OTEL_EXPORTER_OTLP_ENDPOINT: undefined,
    OTEL_EXPORTER_OTLP_HEADERS: undefined,
    SENTRY_DSN: undefined,
    SENTRY_TRACES_SAMPLE_RATE: 0.1,
    SENTRY_ENVIRONMENT: 'test',
    CSP_DIRECTIVES: undefined,
    HSTS_MAX_AGE_SECONDS: 63072000,
    HSTS_INCLUDE_SUBDOMAINS: true,
    HSTS_PRELOAD: false,
    DATABASE_URL: undefined,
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

function makeRequest(overrides: Partial<FastifyRequest> = {}): FastifyRequest {
  return {
    ip: '10.0.0.1',
    ...overrides,
  } as unknown as FastifyRequest;
}

describe('rate-limit buckets', () => {
  it('sensitive auth bucket is stricter than the default bucket', () => {
    expect(SENSITIVE_AUTH_BUCKET.max).toBeLessThan(DEFAULT_BUCKET.max);
  });

  it('webhook bucket is the most generous (retry tolerance)', () => {
    // Payment-gateway and carrier webhooks can burst-retry; the bucket
    // is sized to let those legitimate bursts through.
    expect(WEBHOOK_BUCKET.max).toBeGreaterThanOrEqual(DEFAULT_BUCKET.max);
    expect(WEBHOOK_BUCKET.max).toBeGreaterThan(SENSITIVE_AUTH_BUCKET.max);
  });

  it('every bucket uses a 1-minute rolling window', () => {
    for (const bucket of [
      DEFAULT_BUCKET,
      SENSITIVE_AUTH_BUCKET,
      WEBHOOK_BUCKET,
    ]) {
      expect(bucket.timeWindow).toBe('1 minute');
    }
  });
});

describe('keyGenerator', () => {
  it('buckets by userId when the request carries a user context', () => {
    const req = makeRequest({
      ip: '203.0.113.42',
      userContext: { userId: 'user-1' },
    } as unknown as Partial<FastifyRequest>);

    expect(keyGenerator(req)).toBe('user:user-1');
  });

  it('falls back to the remote IP when userId is absent', () => {
    expect(keyGenerator(makeRequest({ ip: '203.0.113.42' }))).toBe(
      'ip:203.0.113.42',
    );
  });

  it('prefixes with ip: even when req.ip is missing', () => {
    const req = { ip: undefined } as unknown as FastifyRequest;
    expect(keyGenerator(req)).toBe('ip:unknown');
  });

  it('ignores an empty userId and falls back to IP', () => {
    const req = makeRequest({
      ip: '203.0.113.99',
      userContext: { userId: '' },
    } as unknown as Partial<FastifyRequest>);

    expect(keyGenerator(req)).toBe('ip:203.0.113.99');
  });
});

describe('buildRateLimitOptions', () => {
  it('registers global rate-limiting with the default bucket and key generator', () => {
    const opts = buildRateLimitOptions(makeConfig());
    expect(opts.global).toBe(true);
    expect(opts.max).toBe(DEFAULT_BUCKET.max);
    expect(opts.timeWindow).toBe(DEFAULT_BUCKET.timeWindow);
    expect(opts.keyGenerator).toBe(keyGenerator);
  });

  it('opts into the standard retry-after and x-ratelimit-* response headers', () => {
    const opts = buildRateLimitOptions(makeConfig());
    expect(opts.addHeaders).toEqual({
      'x-ratelimit-limit': true,
      'x-ratelimit-remaining': true,
      'x-ratelimit-reset': true,
      'retry-after': true,
    });
  });
});
