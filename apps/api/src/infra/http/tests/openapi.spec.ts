/**
 * Unit tests for `buildOpenApiConfig` (task 2.10, requirement 29.1).
 *
 * The document construction is pure — it doesn't need the Nest app.
 * These specs lock the metadata (title, version, tag set, security
 * schemes) so accidental regressions in the wire contract fail CI.
 */

import { describe, expect, it } from 'vitest';

import { ConfigService } from '../../config/config.service';
import type { Env } from '../../config/env';
import {
  OPENAPI_JSON_PATH,
  SWAGGER_UI_PATH,
  buildOpenApiConfig,
} from '../openapi';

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

describe('buildOpenApiConfig', () => {
  it('sets title, description, and version', () => {
    const config = buildOpenApiConfig(makeConfig());
    expect(config.info.title).toBe('Yadron API');
    expect(config.info.version).toBe('0.0.0');
    expect(config.info.description).toContain('/api/v1');
  });

  it('registers a root server entry', () => {
    const config = buildOpenApiConfig(makeConfig());
    expect(Array.isArray(config.servers)).toBe(true);
    expect(config.servers?.[0]?.url).toBe('/');
  });

  it('declares a `health` tag so /healthz groups correctly in the UI', () => {
    const config = buildOpenApiConfig(makeConfig());
    expect(config.tags?.map((t) => t.name)).toContain('health');
  });

  it('registers the cookie access-token and CSRF api-key security schemes', () => {
    const config = buildOpenApiConfig(makeConfig());
    const securitySchemes = config.components?.securitySchemes ?? {};
    expect(securitySchemes).toHaveProperty('cookie');
    expect(securitySchemes).toHaveProperty('csrf');

    const csrf = securitySchemes['csrf'] as {
      type: string;
      in: string;
      name: string;
    };
    expect(csrf.type).toBe('apiKey');
    expect(csrf.in).toBe('header');
    expect(csrf.name).toBe('X-CSRF-Token');
  });
});

describe('OpenAPI mount points', () => {
  it('exposes the JSON at the canonical versioned path', () => {
    expect(OPENAPI_JSON_PATH).toBe('/api/v1/openapi.json');
  });

  it('exposes the Swagger UI under the same /api/v1 prefix', () => {
    expect(SWAGGER_UI_PATH).toBe('/api/v1/docs');
  });
});
