/**
 * Unit tests for the zod env schema at `apps/api/src/infra/config/env.ts`.
 *
 * Requirement 23.6 — `loadEnv()` is the single gateway for reading environment
 * variables into the backend. The schema enforces required fields, defaults,
 * enum values, and coercion so the app never boots with a broken config.
 *
 * Design refs: §1.20 (secrets management: env is validated once at boot).
 */

import { describe, expect, it } from 'vitest';

import { loadEnv } from '../env';

describe('loadEnv — defaults', () => {
  it('applies the documented defaults when no values are provided', () => {
    const env = loadEnv({});

    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.HOST).toBe('0.0.0.0');
    expect(env.LOG_LEVEL).toBe('info');
    expect(env.COOKIE_SECRET).toBe(
      'dev-only-cookie-secret-please-change-in-production',
    );
  });

  it('returns PORT as a number (not a string) under the default branch', () => {
    const env = loadEnv({});
    expect(typeof env.PORT).toBe('number');
  });
});

describe('loadEnv — production COOKIE_SECRET enforcement', () => {
  it('throws when NODE_ENV=production and COOKIE_SECRET is missing', () => {
    expect(() => loadEnv({ NODE_ENV: 'production' })).toThrowError(
      /COOKIE_SECRET is required in production/,
    );
  });

  it('throws when NODE_ENV=production and COOKIE_SECRET is the empty string', () => {
    expect(() =>
      loadEnv({ NODE_ENV: 'production', COOKIE_SECRET: '' }),
    ).toThrowError(/COOKIE_SECRET is required in production/);
  });

  it('throws when NODE_ENV=production and COOKIE_SECRET is shorter than 32 chars', () => {
    expect(() =>
      loadEnv({ NODE_ENV: 'production', COOKIE_SECRET: 'short' }),
    ).toThrowError(/COOKIE_SECRET must be at least 32 characters/);
  });

  it('accepts a production env with a 32-char COOKIE_SECRET and returns it unchanged', () => {
    const secret = 'a'.repeat(32);

    const env = loadEnv({ NODE_ENV: 'production', COOKIE_SECRET: secret });

    expect(env.NODE_ENV).toBe('production');
    expect(env.COOKIE_SECRET).toBe(secret);
  });

  it('passes a development env with a non-empty COOKIE_SECRET through unchanged', () => {
    const env = loadEnv({ COOKIE_SECRET: 'custom-dev-secret' });
    expect(env.COOKIE_SECRET).toBe('custom-dev-secret');
  });
});

describe('loadEnv — PORT coercion and validation', () => {
  it('coerces a numeric string into a number', () => {
    const env = loadEnv({ PORT: '8080' });
    expect(env.PORT).toBe(8080);
    expect(typeof env.PORT).toBe('number');
  });

  it('throws when PORT is not a number', () => {
    expect(() => loadEnv({ PORT: 'not-a-number' })).toThrowError(/PORT/);
  });

  it('throws when PORT is zero (must be positive)', () => {
    expect(() => loadEnv({ PORT: '0' })).toThrowError(/PORT/);
  });

  it('throws when PORT is negative', () => {
    expect(() => loadEnv({ PORT: '-5' })).toThrowError(/PORT/);
  });

  it('throws when PORT is a fractional number (must be integer)', () => {
    expect(() => loadEnv({ PORT: '3.14' })).toThrowError(/PORT/);
  });
});

describe('loadEnv — enum validation', () => {
  it('throws on an unknown NODE_ENV value and mentions NODE_ENV in the message', () => {
    expect(() => loadEnv({ NODE_ENV: 'staging' })).toThrowError(/NODE_ENV/);
  });

  it('accepts every documented NODE_ENV value', () => {
    for (const nodeEnv of ['development', 'test', 'production'] as const) {
      // production requires a valid cookie secret; supply one.
      const source =
        nodeEnv === 'production'
          ? { NODE_ENV: nodeEnv, COOKIE_SECRET: 'x'.repeat(32) }
          : { NODE_ENV: nodeEnv };
      expect(loadEnv(source).NODE_ENV).toBe(nodeEnv);
    }
  });

  it('throws on an unknown LOG_LEVEL value and mentions LOG_LEVEL in the message', () => {
    expect(() => loadEnv({ LOG_LEVEL: 'silly' })).toThrowError(/LOG_LEVEL/);
  });

  it('accepts every documented LOG_LEVEL value', () => {
    for (const level of [
      'fatal',
      'error',
      'warn',
      'info',
      'debug',
      'trace',
    ] as const) {
      expect(loadEnv({ LOG_LEVEL: level }).LOG_LEVEL).toBe(level);
    }
  });
});

describe('loadEnv — HOST validation', () => {
  it('throws when HOST is the empty string', () => {
    expect(() => loadEnv({ HOST: '' })).toThrowError(/HOST/);
  });

  it('accepts a non-default HOST value unchanged', () => {
    expect(loadEnv({ HOST: '127.0.0.1' }).HOST).toBe('127.0.0.1');
  });
});

describe('loadEnv — aggregated failures', () => {
  it('reports every failing path in a single error message', () => {
    try {
      loadEnv({ NODE_ENV: 'wrong', PORT: '-1' });
      throw new Error('expected loadEnv to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
      const message = (error as Error).message;
      expect(message).toMatch(/NODE_ENV/);
      expect(message).toMatch(/PORT/);
    }
  });
});

describe('loadEnv — OpenTelemetry fields (task 2.5)', () => {
  it('defaults OTEL_ENABLED to false in test', () => {
    const env = loadEnv({ NODE_ENV: 'test' });
    expect(env.OTEL_ENABLED).toBe(false);
  });

  it('defaults OTEL_ENABLED to true in development', () => {
    const env = loadEnv({ NODE_ENV: 'development' });
    expect(env.OTEL_ENABLED).toBe(true);
  });

  it('defaults OTEL_ENABLED to true in production when a cookie secret is provided', () => {
    const env = loadEnv({
      NODE_ENV: 'production',
      COOKIE_SECRET: 'x'.repeat(32),
    });
    expect(env.OTEL_ENABLED).toBe(true);
  });

  it('coerces common truthy/falsy strings for OTEL_ENABLED', () => {
    expect(loadEnv({ OTEL_ENABLED: 'true' }).OTEL_ENABLED).toBe(true);
    expect(loadEnv({ OTEL_ENABLED: '1' }).OTEL_ENABLED).toBe(true);
    expect(loadEnv({ OTEL_ENABLED: 'false' }).OTEL_ENABLED).toBe(false);
    expect(loadEnv({ OTEL_ENABLED: '0' }).OTEL_ENABLED).toBe(false);
    // Empty string falls back to NODE_ENV default (development → true).
    expect(loadEnv({ OTEL_ENABLED: '' }).OTEL_ENABLED).toBe(true);
  });

  it('rejects garbage OTEL_ENABLED values with a descriptive error', () => {
    expect(() => loadEnv({ OTEL_ENABLED: 'maybe' })).toThrowError(
      /OTEL_ENABLED/,
    );
  });

  it('defaults OTEL_SERVICE_NAME to yadron-api and accepts overrides', () => {
    expect(loadEnv({}).OTEL_SERVICE_NAME).toBe('yadron-api');
    expect(loadEnv({ OTEL_SERVICE_NAME: 'yadron-worker' }).OTEL_SERVICE_NAME)
      .toBe('yadron-worker');
  });

  it('accepts a valid OTEL_EXPORTER_OTLP_ENDPOINT URL', () => {
    const env = loadEnv({
      OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otlp.example.com/v1/traces',
    });
    expect(env.OTEL_EXPORTER_OTLP_ENDPOINT).toBe(
      'https://otlp.example.com/v1/traces',
    );
  });

  it('rejects a malformed OTEL_EXPORTER_OTLP_ENDPOINT', () => {
    expect(() => loadEnv({ OTEL_EXPORTER_OTLP_ENDPOINT: 'not-a-url' }))
      .toThrowError(/OTEL_EXPORTER_OTLP_ENDPOINT/);
  });

  it('leaves OTEL_EXPORTER_OTLP_ENDPOINT undefined when unset', () => {
    expect(loadEnv({}).OTEL_EXPORTER_OTLP_ENDPOINT).toBeUndefined();
  });

  it('passes OTEL_EXPORTER_OTLP_HEADERS through unchanged', () => {
    const env = loadEnv({
      OTEL_EXPORTER_OTLP_HEADERS: 'authorization=Basic abc,x-scope=yadron',
    });
    expect(env.OTEL_EXPORTER_OTLP_HEADERS).toBe(
      'authorization=Basic abc,x-scope=yadron',
    );
  });
});

describe('loadEnv — Sentry fields (task 2.6)', () => {
  it('leaves SENTRY_DSN undefined when unset', () => {
    expect(loadEnv({}).SENTRY_DSN).toBeUndefined();
  });

  it('accepts a valid SENTRY_DSN URL', () => {
    const dsn = 'https://public@o0.ingest.sentry.io/0';
    expect(loadEnv({ SENTRY_DSN: dsn }).SENTRY_DSN).toBe(dsn);
  });

  it('rejects a malformed SENTRY_DSN', () => {
    expect(() => loadEnv({ SENTRY_DSN: 'not-a-url' })).toThrowError(
      /SENTRY_DSN/,
    );
  });

  it('defaults SENTRY_TRACES_SAMPLE_RATE to 0.1', () => {
    expect(loadEnv({}).SENTRY_TRACES_SAMPLE_RATE).toBe(0.1);
  });

  it('coerces a numeric string for SENTRY_TRACES_SAMPLE_RATE', () => {
    expect(loadEnv({ SENTRY_TRACES_SAMPLE_RATE: '0.25' })
      .SENTRY_TRACES_SAMPLE_RATE).toBe(0.25);
  });

  it('rejects SENTRY_TRACES_SAMPLE_RATE above 1', () => {
    expect(() =>
      loadEnv({ SENTRY_TRACES_SAMPLE_RATE: '1.5' }),
    ).toThrowError(/SENTRY_TRACES_SAMPLE_RATE/);
  });

  it('rejects SENTRY_TRACES_SAMPLE_RATE below 0', () => {
    expect(() =>
      loadEnv({ SENTRY_TRACES_SAMPLE_RATE: '-0.1' }),
    ).toThrowError(/SENTRY_TRACES_SAMPLE_RATE/);
  });

  it('defaults SENTRY_ENVIRONMENT to the resolved NODE_ENV', () => {
    expect(loadEnv({ NODE_ENV: 'development' }).SENTRY_ENVIRONMENT).toBe(
      'development',
    );
    expect(loadEnv({ NODE_ENV: 'test' }).SENTRY_ENVIRONMENT).toBe('test');
  });

  it('honors an explicit SENTRY_ENVIRONMENT override', () => {
    expect(
      loadEnv({ NODE_ENV: 'development', SENTRY_ENVIRONMENT: 'staging' })
        .SENTRY_ENVIRONMENT,
    ).toBe('staging');
  });

  it('rejects an empty SENTRY_ENVIRONMENT string via fallback to NODE_ENV', () => {
    // Zod's `.min(1)` rejects empty strings outright, producing a validation
    // error rather than silently falling back. The transform only kicks in
    // when the field is `undefined`.
    expect(() =>
      loadEnv({ NODE_ENV: 'development', SENTRY_ENVIRONMENT: '' }),
    ).toThrowError(/SENTRY_ENVIRONMENT/);
  });
});

describe('loadEnv — Prisma / database (task 3.1)', () => {
  it('leaves DATABASE_URL undefined when unset so the app boots without a DB', () => {
    const env = loadEnv({});
    expect(env.DATABASE_URL).toBeUndefined();
  });

  it('passes a Postgres URL through unchanged', () => {
    const url = 'postgresql://u:p@127.0.0.1:5432/yadron?schema=public';
    const env = loadEnv({ DATABASE_URL: url });
    expect(env.DATABASE_URL).toBe(url);
  });
});

describe('loadEnv — Redis (task 5.1)', () => {
  it('leaves REDIS_URL undefined when unset so the app boots without Redis', () => {
    const env = loadEnv({});
    expect(env.REDIS_URL).toBeUndefined();
  });

  it('passes a local redis:// URL through unchanged', () => {
    const url = 'redis://127.0.0.1:6379';
    const env = loadEnv({ REDIS_URL: url });
    expect(env.REDIS_URL).toBe(url);
  });

  it('passes an Upstash rediss:// URL through unchanged (TLS handled by ioredis)', () => {
    const url = 'rediss://default:tok@up.upstash.io:6379';
    const env = loadEnv({ REDIS_URL: url });
    expect(env.REDIS_URL).toBe(url);
  });
});
