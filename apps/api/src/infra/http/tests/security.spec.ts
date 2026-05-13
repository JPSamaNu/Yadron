/**
 * Unit tests for `parseCspString` and `buildHelmetOptions` (task 2.8).
 *
 * Requirement 23.9 — ensure the HTTP security headers are configured
 * deterministically from `ConfigService` and that the CSP override path
 * disables helmet's built-in defaults.
 *
 * Design refs: §1.7, §8.1.
 */

import { describe, expect, it } from 'vitest';

import { ConfigService } from '../../config/config.service';
import type { Env } from '../../config/env';
import { buildHelmetOptions, parseCspString } from '../security';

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

describe('parseCspString', () => {
  it('splits a canonical directive list into the structured map', () => {
    const out = parseCspString("default-src 'self'; img-src 'self' data:");
    expect(out).toEqual({
      'default-src': ["'self'"],
      'img-src': ["'self'", 'data:'],
    });
  });

  it('tolerates trailing and empty semicolon segments', () => {
    const out = parseCspString(" default-src 'self'; ; ; ");
    expect(out).toEqual({ 'default-src': ["'self'"] });
  });

  it('collapses multi-space whitespace between tokens', () => {
    const out = parseCspString("default-src   'self'    'none'");
    expect(out).toEqual({ 'default-src': ["'self'", "'none'"] });
  });

  it('allows directives without values', () => {
    const out = parseCspString('upgrade-insecure-requests;');
    expect(out).toEqual({ 'upgrade-insecure-requests': [] });
  });

  it('returns an empty map for an entirely blank input', () => {
    expect(parseCspString('')).toEqual({});
    expect(parseCspString('   ;  ;')).toEqual({});
  });
});

describe('buildHelmetOptions', () => {
  it('ships the hardened default CSP when no override is present', () => {
    const opts = buildHelmetOptions(makeConfig());
    const csp = opts.contentSecurityPolicy as {
      useDefaults?: boolean;
      directives: Record<string, string[]>;
    };
    expect(csp.useDefaults).toBeUndefined();
    expect(csp.directives['default-src']).toEqual(["'self'"]);
    expect(csp.directives['object-src']).toEqual(["'none'"]);
    expect(csp.directives['frame-ancestors']).toEqual(["'none'"]);
    expect(csp.directives['img-src']).toEqual(["'self'", 'data:']);
  });

  it('switches to useDefaults=false and uses the parsed override when set', () => {
    const opts = buildHelmetOptions(
      makeConfig({
        CSP_DIRECTIVES: "default-src 'self' https://cdn.example.com",
      }),
    );
    const csp = opts.contentSecurityPolicy as {
      useDefaults: boolean;
      directives: Record<string, string[]>;
    };
    expect(csp.useDefaults).toBe(false);
    expect(csp.directives).toEqual({
      'default-src': ["'self'", 'https://cdn.example.com'],
    });
  });

  it('propagates HSTS knobs from ConfigService', () => {
    const opts = buildHelmetOptions(
      makeConfig({
        HSTS_MAX_AGE_SECONDS: 120,
        HSTS_INCLUDE_SUBDOMAINS: false,
        HSTS_PRELOAD: true,
      }),
    );
    expect(opts.hsts).toEqual({
      maxAge: 120,
      includeSubDomains: false,
      preload: true,
    });
  });

  it('emits the non-negotiable OWASP headers', () => {
    const opts = buildHelmetOptions(makeConfig());
    expect(opts.noSniff).toBe(true);
    expect(opts.frameguard).toEqual({ action: 'deny' });
    expect(opts.referrerPolicy).toEqual({ policy: 'no-referrer' });
    expect(opts.crossOriginResourcePolicy).toEqual({ policy: 'same-origin' });
    expect(opts.crossOriginOpenerPolicy).toEqual({ policy: 'same-origin' });
    expect(opts.crossOriginEmbedderPolicy).toBe(false);
    expect(opts.xssFilter).toBe(false);
  });

  it('treats an empty-string CSP override as "no override"', () => {
    const opts = buildHelmetOptions(
      makeConfig({ CSP_DIRECTIVES: '   ' }),
    );
    const csp = opts.contentSecurityPolicy as {
      useDefaults?: boolean;
      directives: Record<string, string[]>;
    };
    expect(csp.useDefaults).toBeUndefined();
    expect(csp.directives['default-src']).toEqual(["'self'"]);
  });
});
