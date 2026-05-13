# ops/fly

Fly.io deployment configuration for the Yadron platform (MVP target).

Design refs: §1.13 (Fly.io → AWS graduation plan), §4.1 (repository layout).

## Services

| Service | App name | Config file | Port | Scaling |
|---------|----------|-------------|------|---------|
| API (NestJS) | `yadron-api` | `api.fly.toml` | 3000 | 1–3 machines (auto) |
| Worker (BullMQ) | `yadron-worker` | `worker.fly.toml` | — | 1 machine (fixed) |
| PostgreSQL | `yadron-db` | Managed (Fly Postgres) | 5432 (internal) | HA optional |

## Initial Setup

```bash
# 1. Create apps
fly apps create yadron-api
fly apps create yadron-worker

# 2. Create managed Postgres (region qro, Mexico)
fly pg create --name yadron-db --region qro

# 3. Attach Postgres to both apps
fly pg attach yadron-db --app yadron-api
fly pg attach yadron-db --app yadron-worker

# 4. Set secrets (see catalog below)
fly secrets set --app yadron-api \
  JWT_PRIVATE_KEY="..." \
  JWT_PUBLIC_KEY="..." \
  REDIS_URL="..." \
  SENTRY_DSN="..." \
  OTEL_EXPORTER_OTLP_ENDPOINT="..."

fly secrets set --app yadron-worker \
  REDIS_URL="..." \
  SENTRY_DSN="..."
```

## Deploy

```bash
# Deploy everything (migrations + api + worker)
./ops/fly/deploy.sh all

# Deploy only the API
./ops/fly/deploy.sh api

# Deploy only the worker
./ops/fly/deploy.sh worker

# Run migrations only
./ops/fly/deploy.sh migrate
```

## Secrets Catalog

| Secret | Apps | Description |
|--------|------|-------------|
| `DATABASE_URL` | api, worker | Auto-set by `fly pg attach` |
| `REDIS_URL` | api, worker | Upstash Redis connection string (TLS) |
| `JWT_PRIVATE_KEY` | api | Ed25519 private key (PEM) |
| `JWT_PUBLIC_KEY` | api | Ed25519 public key (PEM) |
| `SENTRY_DSN` | api, worker | Sentry error tracking DSN |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | api | Grafana Cloud OTLP endpoint |
| `OTEL_EXPORTER_OTLP_HEADERS` | api | Grafana Cloud auth header |
| `MAILER_API_KEY` | api | Postmark/Resend API key |

## Region Strategy

- **Primary**: `qro` (Querétaro, Mexico)
- **Fallback**: `gdl` (Guadalajara) or `mia` (Miami) if `qro` is unavailable
- PII and fiscal data remain in Mexico-adjacent regions per security-baseline.md

## Graduation to AWS

When the platform outgrows Fly.io (Phase 3+), the migration path is:
1. Containerized workloads → AWS Fargate (same Docker images)
2. Fly Postgres → AWS RDS PostgreSQL with multi-AZ
3. Upstash Redis → ElastiCache
4. DNS cutover via Cloudflare

No application code changes required — only infrastructure configuration.
