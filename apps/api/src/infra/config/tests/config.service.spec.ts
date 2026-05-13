/**
 * Unit tests for `ConfigService`.
 *
 * Requirement 23.6 — every module in the backend reads configuration through
 * the typed `ConfigService`. These tests instantiate the service directly with
 * an `Env` built via `loadEnv()` so the production wiring is exercised end to
 * end (schema → service → getter).
 *
 * Design refs: §1.20.
 */

import { describe, expect, it } from 'vitest';

import { ConfigService } from '../config.service';
import { loadEnv } from '../env';

describe('ConfigService — getter values', () => {
  it('exposes each env field via a typed getter', () => {
    const secret = 'x'.repeat(32);
    const env = loadEnv({
      NODE_ENV: 'production',
      PORT: '4000',
      HOST: '127.0.0.1',
      LOG_LEVEL: 'debug',
      COOKIE_SECRET: secret,
    });

    const config = new ConfigService(env);

    expect(config.nodeEnv).toBe('production');
    expect(config.port).toBe(4000);
    expect(config.host).toBe('127.0.0.1');
    expect(config.logLevel).toBe('debug');
    expect(config.cookieSecret).toBe(secret);
  });

  it('falls back to the documented development defaults when env is empty', () => {
    const config = new ConfigService(loadEnv({}));

    expect(config.nodeEnv).toBe('development');
    expect(config.port).toBe(3000);
    expect(config.host).toBe('0.0.0.0');
    expect(config.logLevel).toBe('info');
    expect(config.cookieSecret).toBe(
      'dev-only-cookie-secret-please-change-in-production',
    );
  });
});

describe('ConfigService — environment predicates', () => {
  it('reports isProduction=true and isDevelopment=false for production', () => {
    const env = loadEnv({
      NODE_ENV: 'production',
      COOKIE_SECRET: 'y'.repeat(32),
    });
    const config = new ConfigService(env);

    expect(config.isProduction).toBe(true);
    expect(config.isDevelopment).toBe(false);
  });

  it('reports isProduction=false and isDevelopment=true for development', () => {
    const config = new ConfigService(loadEnv({ NODE_ENV: 'development' }));

    expect(config.isProduction).toBe(false);
    expect(config.isDevelopment).toBe(true);
  });

  it('reports isProduction=false and isDevelopment=false for test', () => {
    const config = new ConfigService(loadEnv({ NODE_ENV: 'test' }));

    expect(config.isProduction).toBe(false);
    expect(config.isDevelopment).toBe(false);
  });
});

describe('ConfigService — OpenTelemetry getters (task 2.5)', () => {
  it('exposes otelEnabled honoring the env default for test', () => {
    const config = new ConfigService(loadEnv({ NODE_ENV: 'test' }));
    expect(config.otelEnabled).toBe(false);
  });

  it('exposes otelEnabled=true in development by default', () => {
    const config = new ConfigService(loadEnv({ NODE_ENV: 'development' }));
    expect(config.otelEnabled).toBe(true);
  });

  it('defaults otelServiceName to yadron-api', () => {
    const config = new ConfigService(loadEnv({}));
    expect(config.otelServiceName).toBe('yadron-api');
  });

  it('returns the configured OTLP endpoint', () => {
    const config = new ConfigService(
      loadEnv({
        OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otlp.example.com/v1/traces',
      }),
    );
    expect(config.otelEndpoint).toBe('https://otlp.example.com/v1/traces');
  });

  it('returns undefined when no endpoint is configured', () => {
    const config = new ConfigService(loadEnv({}));
    expect(config.otelEndpoint).toBeUndefined();
  });

  it('parses OTEL headers from the key=value,key2=value2 shape', () => {
    const config = new ConfigService(
      loadEnv({
        OTEL_EXPORTER_OTLP_HEADERS: 'authorization=Basic abc,x-scope=yadron',
      }),
    );
    expect(config.otelHeaders).toEqual({
      authorization: 'Basic abc',
      'x-scope': 'yadron',
    });
  });

  it('drops malformed OTEL header entries silently', () => {
    const config = new ConfigService(
      loadEnv({
        OTEL_EXPORTER_OTLP_HEADERS: 'good=1,=bad,alsoBad,trailing=',
      }),
    );
    // `=bad` → missing key (silently dropped)
    // `alsoBad` → no `=` (silently dropped)
    // `trailing=` → empty value, still kept
    expect(config.otelHeaders).toEqual({ good: '1', trailing: '' });
  });

  it('returns undefined when OTEL_EXPORTER_OTLP_HEADERS is unset', () => {
    const config = new ConfigService(loadEnv({}));
    expect(config.otelHeaders).toBeUndefined();
  });

  it('returns undefined when OTEL_EXPORTER_OTLP_HEADERS contains no valid entries', () => {
    const config = new ConfigService(
      loadEnv({ OTEL_EXPORTER_OTLP_HEADERS: ',,onlyGarbage' }),
    );
    expect(config.otelHeaders).toBeUndefined();
  });
});

describe('ConfigService — Sentry getters (task 2.6)', () => {
  it('returns undefined sentryDsn when unset', () => {
    const config = new ConfigService(loadEnv({}));
    expect(config.sentryDsn).toBeUndefined();
  });

  it('returns the configured sentryDsn unchanged', () => {
    const dsn = 'https://public@o0.ingest.sentry.io/0';
    const config = new ConfigService(loadEnv({ SENTRY_DSN: dsn }));
    expect(config.sentryDsn).toBe(dsn);
  });

  it('defaults sentryTracesSampleRate to 0.1', () => {
    const config = new ConfigService(loadEnv({}));
    expect(config.sentryTracesSampleRate).toBe(0.1);
  });

  it('honors an explicit sentryTracesSampleRate', () => {
    const config = new ConfigService(
      loadEnv({ SENTRY_TRACES_SAMPLE_RATE: '0.5' }),
    );
    expect(config.sentryTracesSampleRate).toBe(0.5);
  });

  it('defaults sentryEnvironment to the NODE_ENV value', () => {
    const dev = new ConfigService(loadEnv({ NODE_ENV: 'development' }));
    expect(dev.sentryEnvironment).toBe('development');

    const testEnv = new ConfigService(loadEnv({ NODE_ENV: 'test' }));
    expect(testEnv.sentryEnvironment).toBe('test');
  });

  it('returns the explicit sentryEnvironment when provided', () => {
    const config = new ConfigService(
      loadEnv({
        NODE_ENV: 'production',
        COOKIE_SECRET: 'z'.repeat(32),
        SENTRY_ENVIRONMENT: 'prod-mx',
      }),
    );
    expect(config.sentryEnvironment).toBe('prod-mx');
  });
});

describe('ConfigService — Prisma / database getters (task 3.1)', () => {
  it('returns undefined databaseUrl when DATABASE_URL is unset', () => {
    const config = new ConfigService(loadEnv({}));
    expect(config.databaseUrl).toBeUndefined();
  });

  it('returns the configured databaseUrl verbatim', () => {
    const url = 'postgresql://u:p@127.0.0.1:5432/yadron?schema=public';
    const config = new ConfigService(loadEnv({ DATABASE_URL: url }));
    expect(config.databaseUrl).toBe(url);
  });
});

describe('ConfigService — Redis getters (task 5.1)', () => {
  it('returns undefined redisUrl when REDIS_URL is unset', () => {
    const config = new ConfigService(loadEnv({}));
    expect(config.redisUrl).toBeUndefined();
  });

  it('returns a local redis:// URL verbatim', () => {
    const url = 'redis://127.0.0.1:6379';
    const config = new ConfigService(loadEnv({ REDIS_URL: url }));
    expect(config.redisUrl).toBe(url);
  });

  it('returns an Upstash rediss:// URL verbatim', () => {
    const url = 'rediss://default:tok@up.upstash.io:6379';
    const config = new ConfigService(loadEnv({ REDIS_URL: url }));
    expect(config.redisUrl).toBe(url);
  });
});

describe('ConfigService — BullMQ getters (task 5.2)', () => {
  it('defaults queuePrefix to `bull` (BullMQ upstream default)', () => {
    const config = new ConfigService(loadEnv({}));
    expect(config.queuePrefix).toBe('bull');
  });

  it('returns an explicit queuePrefix verbatim for environment scoping', () => {
    const config = new ConfigService(loadEnv({ QUEUE_PREFIX: 'bull:prod' }));
    expect(config.queuePrefix).toBe('bull:prod');
  });

  it('rejects an empty QUEUE_PREFIX at schema level', () => {
    // Requirement 29.4 — empty strings must not satisfy `.min(1)`.
    expect(() => loadEnv({ QUEUE_PREFIX: '' })).toThrowError(
      /QUEUE_PREFIX/,
    );
  });
});
