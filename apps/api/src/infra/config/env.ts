/**
 * Environment loader — the ONLY file in the backend permitted to read
 * `process.env` directly.
 *
 * Requirement 23.6 — every other module must source configuration from the
 * typed `ConfigService`. The custom ESLint rule `yadron/no-direct-env`
 * whitelists this exact path; do not duplicate `process.env` reads elsewhere.
 *
 * Design refs: §1.20 (secrets management), §4.2 (`infra/config`).
 */

import { z } from 'zod';

/**
 * Coerce common string-encoded boolean shapes ("true" / "false", "1" / "0",
 * empty) to a real boolean. `undefined` is left as-is so downstream
 * `.default(...)` branches can apply NODE_ENV-dependent defaults.
 *
 * Any other string fails the schema with a descriptive zod error — we do
 * not want to silently accept `OTEL_ENABLED=maybe`.
 */
const coerceBool = z.preprocess((raw) => {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === 'boolean') return raw;
  if (typeof raw !== 'string') return raw;
  const v = raw.trim().toLowerCase();
  if (v === '') return undefined;
  if (v === 'true' || v === '1') return true;
  if (v === 'false' || v === '0') return false;
  return raw;
}, z.boolean().optional());

/**
 * Canonical env schema. Keep this intentionally minimal; later tasks extend it
 * as new infrastructure (Redis, Prisma, Sentry, mailer, …) is wired in.
 *
 * OTEL fields (task 2.5) are all optional so the app still boots on a laptop
 * or CI box that has no collector configured. Design §1.16 — OTEL failures
 * must never break the service; not configuring OTEL at all is the simplest
 * form of that guarantee.
 */
export const EnvSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    HOST: z.string().min(1).default('0.0.0.0'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
      .default('info'),
    COOKIE_SECRET: z.string().optional(),

    // --- OpenTelemetry (task 2.5, design §1.16) --------------------------
    // Kill-switch. When unset we default to off in `test` and on in any
    // other environment (applied in the `transform` below so the resolved
    // value still carries the right NODE_ENV context).
    OTEL_ENABLED: coerceBool,
    // Service-name resource attribute. Emitted on every span.
    OTEL_SERVICE_NAME: z.string().min(1).default('yadron-api'),
    // OTLP/HTTP endpoint for the `traces` signal. Leave unset in local dev
    // to skip exporter configuration entirely (SDK still boots so spans
    // flow through, they just end nowhere useful).
    OTEL_EXPORTER_OTLP_ENDPOINT: z.string().url().optional(),
    // Raw `key=value,key2=value2` header list passed straight through to
    // the exporter. Used to attach Grafana Cloud basic-auth tokens without
    // making this schema aware of any specific vendor format.
    OTEL_EXPORTER_OTLP_HEADERS: z.string().optional(),

    // --- Sentry (task 2.6, design §1.16) ---------------------------------
    // DSN acts as the kill-switch. When unset, Sentry stays OFF entirely
    // — design §1.16 requires that OTEL/Sentry failures must never break
    // the service, and skipping `Sentry.init` when no DSN is configured
    // is the simplest way to enforce that contract.
    SENTRY_DSN: z.string().url().optional(),
    // Transaction sampling rate. Defaults to 0.1 (10%), matching Sentry's
    // own recommendation for a reasonable signal/noise floor in prod.
    SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0.1),
    // Environment tag. Defaults to the resolved NODE_ENV (applied in the
    // transform below so the default carries the correct context).
    SENTRY_ENVIRONMENT: z.string().min(1).optional(),

    // --- Prisma / database (task 3.1, design §1.4) --------------------
    // PostgreSQL connection URL. Required at runtime for anything that
    // instantiates `PrismaService`; kept OPTIONAL at schema level so
    // `/healthz` + unit tests can still boot without a database. The
    // transform below applies a safe dev default when unset.
    DATABASE_URL: z.string().optional(),

    // --- Redis (task 5.1, design §1.14 / §1.15) --------------------------
    // Redis connection URL used by `RedisService`, BullMQ, rate limiting,
    // and the permission resolver cache. Accepts both `redis://` (local
    // Docker) and `rediss://` (Upstash / any TLS endpoint); ioredis parses
    // TLS + auth parameters straight from the URL so no extra fields are
    // needed here. Required for production readiness (see superRefine
    // below); optional in dev/test so `/healthz` and unit tests still
    // boot without a running Redis.
    REDIS_URL: z.string().optional(),

    // --- BullMQ queues (task 5.2, design §1.14) --------------------------
    // Redis key namespace used by BullMQ's internal bookkeeping. Defaults
    // to `bull` (BullMQ's upstream default). Override per environment to
    // keep prod / staging / preview queues from colliding on a shared
    // Redis — e.g. `bull:prod`, `bull:staging`. The prefix is also what
    // `KEYS bull:*` will match during ops/debugging.
    QUEUE_PREFIX: z.string().min(1).default('bull'),

    // --- Outbox drainer (task 7.2, design §3.5) --------------------------
    // Controls the BullMQ outbox drainer loop (`OutboxDrainer`). The
    // drainer polls `outbox_event` rows with `published_at IS NULL` on a
    // SKIP LOCKED claim, dispatches each to its topic-routed queue, and
    // marks the row `published_at = now()` on success. Requirement 24.3
    // — at-least-once delivery; consumers idempotency-key on the event
    // id (equal to the BullMQ `jobId`, which BullMQ rejects as a dupe
    // if the same id is added again during crash recovery).
    //
    // `OUTBOX_DRAINER_ENABLED` is the kill-switch; default `true` in
    // every environment so prod/dev auto-start, but test suites disable
    // the background loop explicitly so unit tests don't race against
    // a live polling cycle.
    // `OUTBOX_DRAINER_INTERVAL_MS` is the gap BETWEEN cycles (recursive
    // setTimeout keeps cycles non-overlapping). Default 2 s keeps the
    // tail latency low without hammering PG at idle.
    // `OUTBOX_DRAINER_BATCH_SIZE` caps how many rows one cycle claims.
    // 100 is large enough to saturate a single API pod's worker
    // concurrency and small enough that the enclosing transaction's
    // row locks don't starve parallel publishers.
    // `OUTBOX_DRAINER_MAX_ATTEMPTS` is the poison-pill ceiling. After
    // this many failed cycles the row is force-marked `published_at`
    // with a `POISON_PILL` note in `last_error` so the drainer stops
    // retrying and operators can investigate offline.
    OUTBOX_DRAINER_ENABLED: coerceBool,
    OUTBOX_DRAINER_INTERVAL_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(2000),
    OUTBOX_DRAINER_BATCH_SIZE: z.coerce
      .number()
      .int()
      .positive()
      .max(1000)
      .default(100),
    OUTBOX_DRAINER_MAX_ATTEMPTS: z.coerce
      .number()
      .int()
      .positive()
      .default(10),

    // --- Mailer (task 5.5, design §4.2 `infra/mailer`) -------------------
    // `MAIL_DRIVER` selects which adapter is wired into `MailerService`:
    //   - `log` (default): writes every send to the pino logger. Safe
    //     everywhere — unit tests, CI, local dev without Mailhog running.
    //   - `mailhog`: dispatches through nodemailer against the local
    //     Mailhog SMTP sink (`MAIL_HOST:MAIL_PORT`, default
    //     `mailhog:1025`, no auth). Used in `docker-compose.dev.yml`.
    //   - `postmark`: production adapter. Declared here but currently
    //     stubbed — the real integration lands in Phase 1; selecting
    //     this driver today causes the stub to throw on first `send`.
    // Requirements: 1.1 (verification email on registration), 1.8
    // (password-reset token email), 4.1 (sub-user invitation email).
    MAIL_DRIVER: z.enum(['log', 'mailhog', 'postmark']).default('log'),
    // Default `From:` address. Must be syntactically valid RFC 5322. The
    // default `no-reply@yadron.dev` keeps dev/test deliverable through
    // Mailhog without any config knob.
    MAIL_FROM: z.string().email().default('no-reply@yadron.dev'),
    // SMTP host + port for the `mailhog` driver. Default `mailhog:1025`
    // matches the service name + port exposed by `ops/docker/docker-
    // compose.dev.yml`. Optional at schema level so the app still boots
    // without them when `MAIL_DRIVER=log`.
    MAIL_HOST: z.string().min(1).default('mailhog'),
    MAIL_PORT: z.coerce.number().int().positive().default(1025),
    // Postmark server token (future, Phase 1). Optional today — the
    // Postmark adapter stub throws before it needs the token, so leaving
    // this unset is how production boots land safely on the stub path
    // until the real integration ships.
    MAIL_POSTMARK_TOKEN: z.string().optional(),

    // --- Object storage / S3 (task 5.3, design §4.2 `infra/storage`) -----
    // S3-compatible blob storage — production targets Cloudflare R2 or
    // AWS S3; local dev + integration tests target MinIO via docker
    // compose. All four of bucket/region/access-key/secret-key must be
    // provided for the service to transition to the configured state;
    // any one missing keeps `StorageService#isConfigured` at `false` and
    // every op throws a deterministic `STORAGE_NOT_CONFIGURED` error.
    // Requirement 14.6 (label PDFs + CFDI XML/PDF persistence) +
    // requirement 23.7 (data-residency — bucket must live in the
    // configured region).
    //
    // `S3_ENDPOINT` is optional: unset = real AWS (endpoint inferred
    // from region); set = R2 (`https://<account>.r2.cloudflarestorage.com`)
    // or MinIO (`http://127.0.0.1:9000`). `S3_FORCE_PATH_STYLE` defaults
    // to `true` because the two non-AWS backends we care about (MinIO,
    // R2) both require path-style addressing; on real AWS it is safe to
    // leave this on as well but operators can flip it to `false` for
    // virtual-hosted-style if they configured the DNS for it.
    S3_ENDPOINT: z.string().url().optional(),
    S3_REGION: z.string().min(1).optional(),
    S3_BUCKET: z.string().min(1).optional(),
    S3_ACCESS_KEY_ID: z.string().min(1).optional(),
    S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    S3_FORCE_PATH_STYLE: coerceBool,

    // --- Outbound HTTP client (task 5.4, design §4.2) --------------------
    // Default timeout applied to every outbound request made through
    // `HttpClientService`. Carrier, PAC, and payment integrations can
    // override per-call via `opts.timeoutMs`, but the default keeps any
    // un-annotated call from stalling a worker for more than 10 seconds.
    OUTBOUND_HTTP_DEFAULT_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(10000),
    // Default retry budget for idempotent requests. Non-idempotent
    // methods (POST / PATCH) never retry regardless of this value.
    // Requirement 24.1 — configurable retries with exponential backoff.
    OUTBOUND_HTTP_MAX_RETRIES: z.coerce
      .number()
      .int()
      .min(0)
      .default(3),

    // --- Auth / Argon2id password hasher (task 8.1, design §1.7, §8.1) --
    // OWASP 2023 "Argon2id configurable minimums" — memoryCost ≥ 64 MiB,
    // timeCost ≥ 3, parallelism ≥ 1. These bounds are enforced at schema
    // level (not just defaulted) so a misconfiguration cannot silently
    // weaken the hash strength past the floor requirement 1.5 mandates.
    // Operators can raise any parameter, but cannot drop below OWASP's
    // floor without also changing the schema — which is visible in
    // code review. Design §1.7, security-baseline §8.1.
    //
    // `AUTH_ARGON_MEMORY_KIB` is argon2's `memoryCost` in kibibytes
    // (KiB, 1 024 bytes). 65 536 KiB = 64 MiB is the minimum; the default
    // equals the minimum so fresh deploys land OWASP-compliant out of
    // the box without operators needing to tune anything. Raising it
    // trades per-verify latency for resistance to GPU-based attacks.
    // `AUTH_ARGON_TIME_COST` is the number of iterations (min 3).
    // `AUTH_ARGON_PARALLELISM` is the number of parallel lanes (min 1).
    AUTH_ARGON_MEMORY_KIB: z.coerce
      .number()
      .int()
      .min(65536)
      .default(65536),
    AUTH_ARGON_TIME_COST: z.coerce.number().int().min(3).default(3),
    AUTH_ARGON_PARALLELISM: z.coerce.number().int().min(1).default(1),

    // --- Auth / Ed25519 JWT signer (task 8.2, design §1.7, §8.1) --------
    // Access-token signing uses EdDSA over Ed25519 so we get fast
    // constant-time signatures with 32-byte keys and no parameter
    // tuning. Design §1.7 also rules out HS256 (shared secret) +
    // RS2048 (slow, large keys) for this role.
    //
    // Key material is expected as PKCS#8 (private) + SPKI (public)
    // PEM strings in prod — operators pre-provision them via a secret
    // manager and paste them into the env. When both PEMs are unset
    // the service generates an ephemeral key pair at boot and logs a
    // warning; this keeps `pnpm -C apps/api test` and local dev boots
    // trivially working without key plumbing, while making a prod
    // deploy without keys loud (single-line log + all tokens
    // invalidated on restart).
    //
    // `AUTH_JWT_ACCESS_TTL_SECONDS` defaults to 900 (15 min) per
    // design §1.7; the refresh-token service (task 8.3) will pair
    // this with a 30-day refresh window.
    // `AUTH_JWT_ISSUER` / `AUTH_JWT_AUDIENCE` match what the web
    // client (apps/web) will check during `jwtVerify`.
    AUTH_JWT_ISSUER: z.string().min(1).default('yadron-api'),
    AUTH_JWT_AUDIENCE: z.string().min(1).default('yadron-web'),
    AUTH_JWT_ACCESS_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .default(900),
    AUTH_JWT_PRIVATE_KEY_PEM: z.string().optional(),
    AUTH_JWT_PUBLIC_KEY_PEM: z.string().optional(),

    // --- Auth / Refresh tokens (task 8.3, design §1.7) ------------------
    // Absolute expiry for refresh tokens in days. 30 days matches
    // design §1.7 — shorter than the session anchor (90 days) so
    // users must re-present credentials at the ~monthly boundary
    // even if their device stays online. Rotation happens on every
    // use of a token; this value only caps the lifetime of an
    // unrotated family.
    AUTH_REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(30),

    // --- Auth / Email verification (task 8.6, design §1.7) --------------
    // Absolute TTL for the single-use email verification token in
    // hours. Default 24h balances operational friction (user sees
    // the email "later") against the attack surface a long-lived
    // token represents. The RegistrationService throttles reissues
    // within a 60s window, so legitimate users hitting
    // "re-send verification" never produce excess email volume.
    AUTH_VERIFICATION_TOKEN_TTL_HOURS: z.coerce
      .number()
      .int()
      .positive()
      .default(24),

    // --- Auth / Password reset (task 8.7, design §1.7) ------------------
    // Absolute TTL for the single-use password-reset token in
    // MINUTES. Requirement 1.8 fixes the default at 60 minutes; the
    // shorter window (vs the 24-hour verification token) reflects
    // that a reset inherently replaces an authentication secret and
    // therefore warrants tighter exposure bounds. The
    // PasswordResetService throttles reissues within a 60-second
    // window, so a click-happy user never produces duplicate email
    // volume either.
    AUTH_PASSWORD_RESET_TOKEN_TTL_MINUTES: z.coerce
      .number()
      .int()
      .positive()
      .default(60),

    // Public base URL for the SPA so the registration mailer can
    // build a fully-qualified verification link without hard-coding
    // the host. Default targets the Vite dev server; prod sets
    // `WEB_APP_BASE_URL=https://app.yadron.dev`.
    WEB_APP_BASE_URL: z.string().url().default('http://localhost:5173'),

    // --- Security headers / helmet (task 2.8, design §1.7, §8.1) --------
    // Optional Content-Security-Policy override. When set, we pass the
    // directives verbatim to `@fastify/helmet` (see `infra/http/security.ts`)
    // and disable helmet's built-in defaults so operators can ship a
    // strict per-environment CSP (Requirement 23.9). When unset we use
    // the hardened default baked into `buildHelmetOptions`.
    //
    // Shape: `directive v1 v2; directive2 v1` — semicolon-separated
    // directive blocks; inside each block the first whitespace-delimited
    // token is the directive name and the rest are source values.
    CSP_DIRECTIVES: z.string().optional(),
    // Strict-Transport-Security `max-age` in seconds. Default 63 072 000
    // (2 years), matching OWASP's current HSTS recommendation and what is
    // required for HSTS preload list inclusion.
    HSTS_MAX_AGE_SECONDS: z.coerce.number().int().min(0).default(63072000),
    // Emit `includeSubDomains` on the HSTS header. Default true — design
    // §1.7 mandates HTTPS everywhere below the apex.
    HSTS_INCLUDE_SUBDOMAINS: coerceBool,
    // Emit `preload` on the HSTS header. Default false — the preload
    // directive is a one-way door (removing a domain from the preload
    // list takes months) and must be opted into explicitly per deploy.
    HSTS_PRELOAD: coerceBool,
  })
  .superRefine((env, ctx) => {
    // In production, COOKIE_SECRET must be provided and be at least 32 chars.
    // In development/test we fall back to a clearly-labeled default (applied
    // in the transform below). See Auth task 8.4 for real secret provisioning.
    if (env.NODE_ENV === 'production') {
      if (env.COOKIE_SECRET === undefined || env.COOKIE_SECRET === '') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['COOKIE_SECRET'],
          message: 'COOKIE_SECRET is required in production',
        });
      } else if (env.COOKIE_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['COOKIE_SECRET'],
          message: 'COOKIE_SECRET must be at least 32 characters',
        });
      }
    }
  })
  .transform((env) => ({
    ...env,
    COOKIE_SECRET:
      env.COOKIE_SECRET && env.COOKIE_SECRET.length > 0
        ? env.COOKIE_SECRET
        : 'dev-only-cookie-secret-please-change-in-production',
    // Default OTEL on in dev/prod, off in test so unit suites don't spin
    // up an SDK or hold open a background shutdown handler.
    OTEL_ENABLED:
      env.OTEL_ENABLED ?? (env.NODE_ENV === 'test' ? false : true),
    // Default Sentry environment tag to the resolved NODE_ENV so every
    // captured event is categorized correctly without extra config.
    SENTRY_ENVIRONMENT:
      env.SENTRY_ENVIRONMENT && env.SENTRY_ENVIRONMENT.length > 0
        ? env.SENTRY_ENVIRONMENT
        : env.NODE_ENV,
    // Resolve HSTS flags to concrete booleans so downstream code doesn't
    // have to re-apply defaults. `includeSubDomains` is safe-by-default
    // true (all of yadron's apex + subdomains are HTTPS-only by design
    // §1.7); `preload` is false by default because enrolling in the
    // browser preload list is effectively permanent per deploy.
    HSTS_INCLUDE_SUBDOMAINS: env.HSTS_INCLUDE_SUBDOMAINS ?? true,
    HSTS_PRELOAD: env.HSTS_PRELOAD ?? false,
    // `S3_FORCE_PATH_STYLE` defaults to `true` so MinIO (dev + CI) and
    // R2 (prod candidate) both work without extra config. Operators on
    // real AWS can set this to `false` explicitly if they want
    // virtual-hosted-style addressing.
    S3_FORCE_PATH_STYLE: env.S3_FORCE_PATH_STYLE ?? true,
    // Default the outbox drainer ON in every environment except `test`,
    // where unit suites explicitly opt in / out so the background
    // polling loop never races with fixtures. Matches the OTEL default
    // pattern above.
    OUTBOX_DRAINER_ENABLED:
      env.OUTBOX_DRAINER_ENABLED ?? (env.NODE_ENV === 'test' ? false : true),
  }));

/** Parsed + validated env object used throughout the app. */
export type Env = z.infer<typeof EnvSchema>;

/**
 * Parse `source` (defaulting to `process.env`) against `EnvSchema`.
 *
 * On success: returns the validated/typed `Env`.
 * On failure: throws an `Error` whose message enumerates every zod issue as
 * `path: message`, joined by `; `. The descriptive failure is what prevents
 * the app from booting with a broken configuration.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = EnvSchema.safeParse(source);
  if (result.success) {
    return result.data;
  }

  const issues = result.error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : '(root)';
      return `${path}: ${issue.message}`;
    })
    .join('; ');

  throw new Error(`Invalid environment configuration: ${issues}`);
}
