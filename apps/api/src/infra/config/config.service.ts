import { Injectable } from '@nestjs/common';

import type { Env } from './env';

/**
 * Typed facade over the validated environment.
 *
 * Requirement 23.6 — every module that needs configuration injects
 * `ConfigService` and reads its typed getters. Direct `process.env` access is
 * forbidden (enforced by the `yadron/no-direct-env` ESLint rule).
 *
 * Design ref: §1.20.
 */
@Injectable()
export class ConfigService {
  constructor(private readonly env: Env) {}

  get nodeEnv(): Env['NODE_ENV'] {
    return this.env.NODE_ENV;
  }

  get port(): number {
    return this.env.PORT;
  }

  get host(): string {
    return this.env.HOST;
  }

  get logLevel(): Env['LOG_LEVEL'] {
    return this.env.LOG_LEVEL;
  }

  get cookieSecret(): string {
    return this.env.COOKIE_SECRET;
  }

  get isProduction(): boolean {
    return this.env.NODE_ENV === 'production';
  }

  get isDevelopment(): boolean {
    return this.env.NODE_ENV === 'development';
  }

  // ------------------------------------------------------------------
  // OpenTelemetry (task 2.5, design §1.16)
  // ------------------------------------------------------------------

  /**
   * Kill-switch for the tracing SDK. Defaults to off in `test` and on in
   * every other environment (see the `transform` in `env.ts`), so unit
   * suites don't spin up exporters and dev/prod boot with tracing wired.
   */
  get otelEnabled(): boolean {
    return this.env.OTEL_ENABLED;
  }

  /** `service.name` resource attribute attached to every exported span. */
  get otelServiceName(): string {
    return this.env.OTEL_SERVICE_NAME;
  }

  /**
   * OTLP/HTTP endpoint for the `traces` signal (e.g. Grafana Cloud). When
   * unset the SDK still starts but no exporter is configured — spans flow
   * through auto-instrumentation and terminate at the default no-op sink.
   */
  get otelEndpoint(): string | undefined {
    return this.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  }

  /**
   * Parse `OTEL_EXPORTER_OTLP_HEADERS` (a `key=value,key2=value2` list, the
   * shape the OTEL collector spec uses) into a plain object suitable for
   * passing to the OTLP exporter. Returns `undefined` when the env is
   * unset or contains no parseable entries, so callers can cleanly skip
   * the `headers` option entirely.
   *
   * Invalid entries (missing `=`, empty key) are silently dropped rather
   * than throwing — misconfigured headers should not crash the whole
   * service per design §1.16.
   */
  get otelHeaders(): Record<string, string> | undefined {
    const raw = this.env.OTEL_EXPORTER_OTLP_HEADERS;
    if (raw === undefined || raw.trim() === '') return undefined;

    const out: Record<string, string> = {};
    for (const entry of raw.split(',')) {
      const eq = entry.indexOf('=');
      if (eq <= 0) continue;
      const key = entry.slice(0, eq).trim();
      const value = entry.slice(eq + 1).trim();
      if (key === '') continue;
      out[key] = value;
    }

    return Object.keys(out).length === 0 ? undefined : out;
  }

  // ------------------------------------------------------------------
  // Sentry (task 2.6, design §1.16)
  // ------------------------------------------------------------------

  /**
   * DSN acting as Sentry's kill-switch. Returning `undefined` tells the
   * bootstrap to skip `Sentry.init` entirely — design §1.16 requires that
   * Sentry failures never break the service, and not initializing when no
   * DSN is provided is the simplest form of that guarantee.
   */
  get sentryDsn(): string | undefined {
    return this.env.SENTRY_DSN;
  }

  /** Transaction sampling rate passed verbatim to `Sentry.init`. */
  get sentryTracesSampleRate(): number {
    return this.env.SENTRY_TRACES_SAMPLE_RATE;
  }

  /**
   * Environment tag attached to every captured event. Defaults to the
   * resolved `NODE_ENV` (see the transform in `env.ts`).
   */
  get sentryEnvironment(): string {
    return this.env.SENTRY_ENVIRONMENT;
  }

  // ------------------------------------------------------------------
  // Auth / Argon2id password hasher (task 8.1, design §1.7, §8.1)
  // ------------------------------------------------------------------

  /**
   * Argon2id `memoryCost` in kibibytes (KiB). Floor: 65 536 KiB = 64 MiB,
   * matching OWASP 2023's Argon2id configurable minimums. Requirement
   * 1.5 — every stored password is hashed with Argon2id at or above the
   * OWASP floor. Operators can raise this to trade per-verify latency
   * for resistance to GPU cracking; lowering below 65 536 is rejected
   * at schema level in `env.ts`.
   */
  get authArgonMemoryKib(): number {
    return this.env.AUTH_ARGON_MEMORY_KIB;
  }

  /** Argon2id `timeCost` (iteration count). OWASP 2023 minimum: 3. */
  get authArgonTimeCost(): number {
    return this.env.AUTH_ARGON_TIME_COST;
  }

  /** Argon2id `parallelism` (lane count). OWASP 2023 minimum: 1. */
  get authArgonParallelism(): number {
    return this.env.AUTH_ARGON_PARALLELISM;
  }

  // ------------------------------------------------------------------
  // Auth / Ed25519 JWT signer (task 8.2, design §1.7)
  // ------------------------------------------------------------------

  /**
   * JWT `iss` claim and the issuer expected by `verifyAccessToken`.
   * Default `yadron-api` matches the service's OTEL resource name.
   */
  get authJwtIssuer(): string {
    return this.env.AUTH_JWT_ISSUER;
  }

  /**
   * JWT `aud` claim and the audience expected by `verifyAccessToken`.
   * Default `yadron-web` targets the primary frontend — additional
   * audiences (mobile, Shopify app extensions) ship as a follow-up.
   */
  get authJwtAudience(): string {
    return this.env.AUTH_JWT_AUDIENCE;
  }

  /**
   * Access-token TTL in seconds. Default 900 (15 min) per design §1.7;
   * shorter windows improve revocation latency at the cost of more
   * refresh-token traffic.
   */
  get authJwtAccessTtlSeconds(): number {
    return this.env.AUTH_JWT_ACCESS_TTL_SECONDS;
  }

  /**
   * PKCS#8 PEM-encoded Ed25519 private key. Returning `undefined`
   * tells `TokenSignerService` to generate an ephemeral key at boot
   * and log a warning. Operators pre-provision via the platform's
   * secret manager and paste it here in production.
   */
  get authJwtPrivateKeyPem(): string | undefined {
    return this.env.AUTH_JWT_PRIVATE_KEY_PEM;
  }

  /**
   * SPKI PEM-encoded Ed25519 public key. Pairs with
   * `authJwtPrivateKeyPem` — both must be set, or both unset. The
   * service logs a warning when either is set alone and falls back
   * to an ephemeral key pair.
   */
  get authJwtPublicKeyPem(): string | undefined {
    return this.env.AUTH_JWT_PUBLIC_KEY_PEM;
  }

  /**
   * Absolute TTL for refresh tokens in days (task 8.3). Default 30
   * days per design §1.7. Rotation happens on every use; this
   * bounds the lifetime of an unrotated family — the session
   * anchor guards the longer-lived identity.
   */
  get authRefreshTtlDays(): number {
    return this.env.AUTH_REFRESH_TTL_DAYS;
  }

  /**
   * Absolute TTL for the email-verification token in hours
   * (task 8.6). Default 24 h balances operational friction against
   * attack surface. The RegistrationService throttles reissues at
   * 60 s so legitimate retry traffic does not inflate mail volume.
   */
  get authVerificationTokenTtlHours(): number {
    return this.env.AUTH_VERIFICATION_TOKEN_TTL_HOURS;
  }

  /**
   * Absolute TTL for the single-use password-reset token in
   * minutes (task 8.7). Default 60 min per requirement 1.8.
   * Shorter than the verification TTL because the reset flow
   * inherently replaces an authentication secret — tighter
   * exposure bounds are warranted. PasswordResetService throttles
   * reissues at 60 s so legitimate retry traffic does not inflate
   * mail volume.
   */
  get authPasswordResetTokenTtlMinutes(): number {
    return this.env.AUTH_PASSWORD_RESET_TOKEN_TTL_MINUTES;
  }

  /**
   * Fully-qualified URL the SPA is served from. The registration
   * mailer (task 8.6) uses it to build absolute verification links
   * so the email works the same regardless of where the API is
   * deployed.
   */
  get webAppBaseUrl(): string {
    return this.env.WEB_APP_BASE_URL;
  }

  // ------------------------------------------------------------------
  // Security headers (task 2.8, design §1.7, §8.1)
  // ------------------------------------------------------------------

  /**
   * Optional CSP override. When set, `buildHelmetOptions` disables helmet's
   * built-in defaults and forwards the parsed directive map verbatim.
   * Requirement 23.9.
   */
  get cspDirectives(): string | undefined {
    return this.env.CSP_DIRECTIVES;
  }

  /** Strict-Transport-Security `max-age` in seconds. OWASP baseline: 2 years. */
  get hstsMaxAgeSeconds(): number {
    return this.env.HSTS_MAX_AGE_SECONDS;
  }

  /** Emit `includeSubDomains` on the HSTS header. */
  get hstsIncludeSubdomains(): boolean {
    return this.env.HSTS_INCLUDE_SUBDOMAINS;
  }

  /** Emit `preload` on the HSTS header. Opt-in per deploy. */
  get hstsPreload(): boolean {
    return this.env.HSTS_PRELOAD;
  }

  // ------------------------------------------------------------------
  // Prisma / database (task 3.1, design §1.4)
  // ------------------------------------------------------------------

  /**
   * Postgres connection URL. Returns `undefined` when the app boots
   * without a database (local tinkering, unit-test harness). Callers
   * that need a live connection must guard for this and throw
   * `DATABASE_NOT_CONFIGURED` at their boundary rather than connecting
   * to whatever the shell env happens to carry.
   */
  get databaseUrl(): string | undefined {
    return this.env.DATABASE_URL;
  }

  // ------------------------------------------------------------------
  // Redis (task 5.1, design §1.14 / §1.15)
  // ------------------------------------------------------------------

  /**
   * Redis connection URL. Accepts both `redis://` (local Docker) and
   * `rediss://` (Upstash / any TLS endpoint). Returns `undefined` when
   * the app boots without Redis — `RedisService` stays in a lazy state
   * in that case so `/healthz` and unit tests keep working without
   * a running Redis instance. Anything that actually performs Redis
   * ops must guard for this via `RedisService#assertReady` (mirrors
   * the Prisma pattern from task 3.1).
   */
  get redisUrl(): string | undefined {
    return this.env.REDIS_URL;
  }

  // ------------------------------------------------------------------
  // BullMQ queues (task 5.2, design §1.14)
  // ------------------------------------------------------------------

  /**
   * Redis key namespace BullMQ uses for every queue/meta/lock key. Default
   * `bull` matches BullMQ's own default and what the design §1.14 runbook
   * inspects with `redis-cli KEYS bull:*`. Override per environment to
   * namespace prod / staging / preview on a shared Redis.
   */
  get queuePrefix(): string {
    return this.env.QUEUE_PREFIX;
  }

  // ------------------------------------------------------------------
  // Outbox drainer (task 7.2, design §3.5)
  // ------------------------------------------------------------------

  /**
   * Kill-switch for the BullMQ outbox drainer loop (`OutboxDrainer`).
   * Defaults to `true` in dev/prod and `false` in `test` so unit suites
   * don't race a live polling cycle. Operators can force-disable in any
   * environment by setting `OUTBOX_DRAINER_ENABLED=false`.
   */
  get outboxDrainerEnabled(): boolean {
    return this.env.OUTBOX_DRAINER_ENABLED;
  }

  /**
   * Gap between polling cycles (recursive setTimeout — cycles never
   * overlap). 2 s is the default: low enough to keep tail latency tight
   * on `shipment.requested_label`-style hot topics, high enough to stay
   * out of PG lock contention at idle.
   */
  get outboxDrainerIntervalMs(): number {
    return this.env.OUTBOX_DRAINER_INTERVAL_MS;
  }

  /**
   * Rows claimed per cycle by the SKIP LOCKED `SELECT FOR UPDATE`.
   * Default 100 saturates a single API pod's worker concurrency without
   * holding row locks long enough to starve parallel publishers.
   */
  get outboxDrainerBatchSize(): number {
    return this.env.OUTBOX_DRAINER_BATCH_SIZE;
  }

  /**
   * Poison-pill ceiling. After this many failed dispatch attempts the
   * drainer force-marks the row `published_at = now()` with a
   * `POISON_PILL` marker in `last_error` so the loop stops retrying
   * it. Operators investigate offline.
   */
  get outboxDrainerMaxAttempts(): number {
    return this.env.OUTBOX_DRAINER_MAX_ATTEMPTS;
  }

  // ------------------------------------------------------------------
  // Object storage / S3 (task 5.3, design §4.2 `infra/storage`)
  // ------------------------------------------------------------------

  /**
   * Custom S3 endpoint. Unset = real AWS (endpoint inferred from
   * region). Set = R2 (`https://<account>.r2.cloudflarestorage.com`) or
   * MinIO (`http://127.0.0.1:9000`).
   */
  get s3Endpoint(): string | undefined {
    return this.env.S3_ENDPOINT;
  }

  /** AWS/R2 region for the bucket. Requirement 23.7 — must be MX-adjacent. */
  get s3Region(): string | undefined {
    return this.env.S3_REGION;
  }

  /** Bucket name. */
  get s3Bucket(): string | undefined {
    return this.env.S3_BUCKET;
  }

  /** IAM access key id (or R2 token id, or MinIO root user). */
  get s3AccessKeyId(): string | undefined {
    return this.env.S3_ACCESS_KEY_ID;
  }

  /** IAM secret (or R2 token secret, or MinIO root password). */
  get s3SecretAccessKey(): string | undefined {
    return this.env.S3_SECRET_ACCESS_KEY;
  }

  /**
   * Use path-style addressing (`https://host/bucket/key`) instead of
   * virtual-hosted-style (`https://bucket.host/key`). Defaults to `true`
   * because MinIO and R2 require it; real AWS accepts either style.
   */
  get s3ForcePathStyle(): boolean {
    return this.env.S3_FORCE_PATH_STYLE;
  }

  /**
   * `true` only when every required S3 field is set (bucket, region,
   * access key id, secret access key). `StorageService` uses this to
   * decide whether to construct an `S3Client` or stay in a lazy
   * "unconfigured" state that throws deterministic errors from ops.
   */
  get isS3Configured(): boolean {
    return (
      this.env.S3_REGION !== undefined &&
      this.env.S3_BUCKET !== undefined &&
      this.env.S3_ACCESS_KEY_ID !== undefined &&
      this.env.S3_SECRET_ACCESS_KEY !== undefined
    );
  }

  // ------------------------------------------------------------------
  // Outbound HTTP client (task 5.4, design §4.2 `infra/http`)
  // ------------------------------------------------------------------

  /**
   * Default timeout applied to every outbound request dispatched via
   * `HttpClientService`. Requirement 24.1 — a failing carrier / PAC /
   * payment endpoint must be bounded so a single slow upstream cannot
   * drain BullMQ worker concurrency. Per-call overrides are allowed.
   */
  get outboundHttpDefaultTimeoutMs(): number {
    return this.env.OUTBOUND_HTTP_DEFAULT_TIMEOUT_MS;
  }

  /**
   * Default retry budget for idempotent outbound requests. The service
   * applies exponential backoff + full jitter up to this many attempts
   * on connection errors, timeouts, and retryable 4xx/5xx responses.
   * Non-idempotent methods (POST / PATCH) never retry regardless of
   * this value.
   */
  get outboundHttpMaxRetries(): number {
    return this.env.OUTBOUND_HTTP_MAX_RETRIES;
  }

  // ------------------------------------------------------------------
  // Mailer (task 5.5, design §4.2 `infra/mailer`)
  // ------------------------------------------------------------------

  /**
   * Active mailer adapter. `log` (default) writes every send to pino —
   * safe for unit tests, CI, and local dev without Mailhog running.
   * `mailhog` dispatches through nodemailer to the local SMTP sink.
   * `postmark` is a stub in P0; selecting it today throws
   * `MAIL_ADAPTER_NOT_IMPLEMENTED` on first send (Phase 1 ships the
   * real integration). Requirement refs: 1.1, 1.8, 4.1.
   */
  get mailDriver(): Env['MAIL_DRIVER'] {
    return this.env.MAIL_DRIVER;
  }

  /** Default `From:` address applied to every outbound email. */
  get mailFrom(): string {
    return this.env.MAIL_FROM;
  }

  /** SMTP host for the Mailhog driver. Defaults to `mailhog`. */
  get mailHost(): string {
    return this.env.MAIL_HOST;
  }

  /** SMTP port for the Mailhog driver. Defaults to `1025`. */
  get mailPort(): number {
    return this.env.MAIL_PORT;
  }

  /**
   * Postmark server token. Optional in P0 — the Postmark adapter is a
   * stub and throws before needing the token; see task 5.5 design
   * notes. Phase 1 will promote this to a required field when
   * `MAIL_DRIVER === 'postmark'`.
   */
  get mailPostmarkToken(): string | undefined {
    return this.env.MAIL_POSTMARK_TOKEN;
  }
}
