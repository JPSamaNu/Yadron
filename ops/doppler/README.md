# Doppler Secrets Management

Yadron uses [Doppler](https://www.doppler.com/) as the secrets manager for all environments. Secrets never live in `.env` files committed to the repo — they flow from Doppler into the runtime via CLI injection (dev) or Fly.io secrets (staging/production).

Design refs: §1.20 (secrets management), §8.1 (`security-baseline.md`)

## Project Structure

| Doppler Project | Config       | Target                          |
|-----------------|--------------|---------------------------------|
| `yadron`        | `dev`        | Local development (`pnpm dev`)  |
| `yadron`        | `stg_api`    | Fly app `yadron-api-staging`    |
| `yadron`        | `stg_worker` | Fly app `yadron-worker-staging` |
| `yadron`        | `prd_api`    | Fly app `yadron-api`            |
| `yadron`        | `prd_worker` | Fly app `yadron-worker`         |

## Prerequisites

1. Install the Doppler CLI: https://docs.doppler.com/docs/install-cli
2. Authenticate: `doppler login`
3. Link the project (run from repo root): `doppler setup` → select project `yadron`

## Local Development

Once Doppler is set up, run the API with secrets injected automatically:

```bash
# Injects all secrets from the `dev` config as env vars
doppler run --config dev -- pnpm -C apps/api start:dev
```

Or add a convenience script to the root `package.json`:

```json
{
  "scripts": {
    "dev": "doppler run --config dev -- turbo run dev"
  }
}
```

This replaces the need for a local `.env` file. The `apps/api/.env` file is kept for fallback/CI scenarios only and should contain non-sensitive defaults.

## Syncing Secrets to Fly.io

For staging and production, secrets are stored in Fly.io (encrypted at rest). Use the sync script to push Doppler secrets to Fly:

```bash
# Sync production API secrets
./ops/fly/sync-secrets.sh yadron-api prd_api

# Sync production worker secrets
./ops/fly/sync-secrets.sh yadron-worker prd_worker

# Sync staging API secrets
./ops/fly/sync-secrets.sh yadron-api-staging stg_api

# Sync staging worker secrets
./ops/fly/sync-secrets.sh yadron-worker-staging stg_worker
```

The script infers the Doppler config from the app name if the second argument is omitted:

```bash
./ops/fly/sync-secrets.sh yadron-api  # infers prd_api
```

For CI/CD automation, set `SYNC_SECRETS_CONFIRM=yes` to skip the interactive prompt:

```bash
SYNC_SECRETS_CONFIRM=yes ./ops/fly/sync-secrets.sh yadron-api prd_api
```

## Secret Catalog

The full catalog of secrets is documented in [`doppler.yaml`](./doppler.yaml). The canonical schema (with validation, defaults, and coercion) lives in:

```
apps/api/src/infra/config/env.ts
```

### Sensitive Secrets (never log, never commit)

| Key | Purpose |
|-----|---------|
| `COOKIE_SECRET` | Cookie signing (≥32 chars in prod) |
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis/Upstash connection URL |
| `OTEL_EXPORTER_OTLP_HEADERS` | Grafana Cloud auth headers |
| `SENTRY_DSN` | Sentry project DSN |
| `AUTH_JWT_PRIVATE_KEY_PEM` | Ed25519 signing key |
| `AUTH_JWT_PUBLIC_KEY_PEM` | Ed25519 verification key |
| `MAIL_POSTMARK_TOKEN` | Postmark API token |
| `S3_ACCESS_KEY_ID` | Object storage access key |
| `S3_SECRET_ACCESS_KEY` | Object storage secret key |

### Adding a New Secret

1. Add the key to `apps/api/src/infra/config/env.ts` (zod schema)
2. Add it to `ops/doppler/doppler.yaml` (catalog reference)
3. Set the value in Doppler dashboard for each relevant config
4. Run `./ops/fly/sync-secrets.sh` for deployed environments
5. Update `.env.example` with a placeholder/default for documentation

## Security Notes

- The `no-direct-env` ESLint rule ensures only `env.ts` reads `process.env`. All other code uses the typed `ConfigService`.
- Secrets are never written to disk during sync (piped directly from Doppler to Fly).
- Doppler access is controlled via service tokens (CI) or user sessions (developer machines).
- Fly secrets are encrypted at rest and injected as env vars at container boot.
- Rotate secrets by updating them in Doppler and re-running the sync script.

## Troubleshooting

**"doppler: command not found"**
Install the CLI: `brew install dopplerhq/cli/doppler` (macOS) or see [install docs](https://docs.doppler.com/docs/install-cli).

**"fly: command not found"**
Install flyctl: `brew install flyctl` (macOS) or see [install docs](https://fly.io/docs/flyctl/install/).

**"Access denied" from Doppler**
Re-authenticate: `doppler login`. For CI, ensure the `DOPPLER_TOKEN` service token is set.

**App won't boot after sync**
Check `fly logs --app <app-name>` — the zod schema in `env.ts` will print exactly which keys are missing or invalid.
