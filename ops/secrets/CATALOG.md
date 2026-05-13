# Secrets Catalog

Complete inventory of secrets managed by Doppler for the Yadron platform. The canonical validation schema lives in `apps/api/src/infra/config/env.ts` (zod-validated via `ConfigService`).

Design refs: §1.20 (secrets management), §8.1 (`security-baseline.md`)

## Classification

| Level | Meaning | Examples |
|-------|---------|---------|
| 🔴 Critical | Compromise = full system access or data breach | `DATABASE_URL`, `AUTH_JWT_PRIVATE_KEY_PEM`, `COOKIE_SECRET` |
| 🟠 High | Compromise = partial access to external services | `SENTRY_DSN`, `REDIS_URL`, `S3_SECRET_ACCESS_KEY` |
| 🟡 Medium | Compromise = limited exposure, easily rotatable | `OTEL_EXPORTER_OTLP_HEADERS`, `MAIL_POSTMARK_TOKEN` |
| 🟢 Low | Non-sensitive configuration (could be public) | `PORT`, `LOG_LEVEL`, `NODE_ENV` |

## Full Catalog

### 🔴 Critical Secrets

| Key | Purpose | Rotation |
|-----|---------|----------|
| `DATABASE_URL` | PostgreSQL connection string (includes credentials) | Rotate password in PG + Doppler, re-sync |
| `AUTH_JWT_PRIVATE_KEY_PEM` | Ed25519 private key for signing access tokens | Generate new key pair, deploy public key first, then swap private |
| `AUTH_JWT_PUBLIC_KEY_PEM` | Ed25519 public key for verifying access tokens | Deployed alongside private key |
| `COOKIE_SECRET` | Signs auth cookies (≥32 chars in production) | Rotate and redeploy; all sessions invalidated |

### 🟠 High Sensitivity

| Key | Purpose | Rotation |
|-----|---------|----------|
| `REDIS_URL` | Redis/Upstash connection (includes auth token) | Rotate in Upstash dashboard + Doppler, re-sync |
| `S3_ACCESS_KEY_ID` | Object storage access key (labels, CFDI PDFs) | Rotate in provider + Doppler |
| `S3_SECRET_ACCESS_KEY` | Object storage secret key | Rotate in provider + Doppler |
| `SENTRY_DSN` | Sentry project DSN (error reporting) | Regenerate in Sentry + Doppler |

### 🟡 Medium Sensitivity

| Key | Purpose | Rotation |
|-----|---------|----------|
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Grafana Cloud OTLP endpoint | Update in Grafana + Doppler |
| `OTEL_EXPORTER_OTLP_HEADERS` | Grafana Cloud auth (Basic auth token) | Regenerate token in Grafana + Doppler |
| `MAIL_POSTMARK_TOKEN` | Postmark transactional email API token | Regenerate in Postmark + Doppler |

### 🟢 Non-Sensitive Configuration

| Key | Default | Purpose |
|-----|---------|---------|
| `NODE_ENV` | `development` | Runtime environment |
| `PORT` | `3000` | HTTP listen port |
| `HOST` | `0.0.0.0` | HTTP bind address |
| `LOG_LEVEL` | `info` | Pino log level |
| `OTEL_ENABLED` | `true` | OTEL tracing kill-switch |
| `OTEL_SERVICE_NAME` | `yadron-api` | OTEL service name |
| `SENTRY_TRACES_SAMPLE_RATE` | `0.1` | Sentry sampling rate |
| `SENTRY_ENVIRONMENT` | (from NODE_ENV) | Sentry environment tag |
| `QUEUE_PREFIX` | `bull` | BullMQ Redis key namespace |
| `AUTH_ARGON_MEMORY_KIB` | `65536` | Argon2id memory cost |
| `AUTH_ARGON_TIME_COST` | `3` | Argon2id iterations |
| `AUTH_ARGON_PARALLELISM` | `1` | Argon2id parallelism |
| `AUTH_JWT_ISSUER` | `yadron-api` | JWT issuer claim |
| `AUTH_JWT_AUDIENCE` | `yadron-web` | JWT audience claim |
| `AUTH_JWT_ACCESS_TTL_SECONDS` | `900` | Access token TTL |
| `AUTH_REFRESH_TTL_DAYS` | `30` | Refresh token TTL |
| `AUTH_VERIFICATION_TOKEN_TTL_HOURS` | `24` | Email verification TTL |
| `AUTH_PASSWORD_RESET_TOKEN_TTL_MINUTES` | `60` | Password reset TTL |
| `WEB_APP_BASE_URL` | `http://localhost:5173` | SPA base URL for email links |
| `MAIL_DRIVER` | `log` | Mail adapter selection |
| `MAIL_FROM` | `no-reply@yadron.dev` | Default From address |
| `MAIL_HOST` | `mailhog` | SMTP host (mailhog driver) |
| `MAIL_PORT` | `1025` | SMTP port (mailhog driver) |
| `S3_ENDPOINT` | (unset) | S3-compatible endpoint |
| `S3_REGION` | (unset) | S3 bucket region |
| `S3_BUCKET` | (unset) | S3 bucket name |
| `S3_FORCE_PATH_STYLE` | `true` | S3 path-style addressing |
| `CSP_DIRECTIVES` | (unset) | Custom CSP override |
| `HSTS_MAX_AGE_SECONDS` | `63072000` | HSTS max-age |
| `OUTBOX_DRAINER_ENABLED` | `true` | Outbox drainer kill-switch |
| `OUTBOX_DRAINER_INTERVAL_MS` | `2000` | Drainer poll interval |
| `OUTBOX_DRAINER_BATCH_SIZE` | `100` | Drainer batch size |
| `OUTBOX_DRAINER_MAX_ATTEMPTS` | `10` | Poison-pill ceiling |
| `OUTBOUND_HTTP_DEFAULT_TIMEOUT_MS` | `10000` | Outbound HTTP timeout |
| `OUTBOUND_HTTP_MAX_RETRIES` | `3` | Outbound HTTP retries |

## Environment Matrix

Which secrets are required per environment:

| Key | Dev | Staging | Production |
|-----|:---:|:-------:|:----------:|
| `DATABASE_URL` | ✅ | ✅ | ✅ |
| `REDIS_URL` | ✅ | ✅ | ✅ |
| `COOKIE_SECRET` | ⚪ (default) | ✅ | ✅ |
| `AUTH_JWT_PRIVATE_KEY_PEM` | ⚪ (ephemeral) | ✅ | ✅ |
| `AUTH_JWT_PUBLIC_KEY_PEM` | ⚪ (ephemeral) | ✅ | ✅ |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | ⚪ | ✅ | ✅ |
| `OTEL_EXPORTER_OTLP_HEADERS` | ⚪ | ✅ | ✅ |
| `SENTRY_DSN` | ⚪ | ✅ | ✅ |
| `S3_*` (all 5 keys) | ⚪ (MinIO) | ✅ | ✅ |
| `MAIL_POSTMARK_TOKEN` | ⚪ | ⚪ | ✅ |
| `WEB_APP_BASE_URL` | ⚪ (default) | ✅ | ✅ |

Legend: ✅ = required, ⚪ = optional (has safe default or is auto-generated)

## Rotation Playbook

1. **Generate new secret value** in the provider (PG, Upstash, Sentry, etc.)
2. **Update in Doppler** dashboard for the affected config(s)
3. **Sync to Fly**: `./ops/fly/sync-secrets.sh <app> <config>`
4. **Verify**: `fly logs --app <app>` — confirm app boots cleanly
5. **Revoke old value** in the provider once the new one is confirmed working

For JWT key rotation specifically:
1. Generate new Ed25519 key pair
2. Add new public key to verification set (supports multiple active keys)
3. Deploy with new private key (new tokens signed with new key)
4. After 15 minutes (access token TTL), remove old public key
