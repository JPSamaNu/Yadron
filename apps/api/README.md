# apps/api

NestJS 10 backend (Fastify adapter) for the Yadron platform.

## Scripts

- `pnpm -C apps/api start:dev` — watch-mode dev server (port 3000).
- `pnpm -C apps/api build` — compile to `dist/` via `nest build`.
- `pnpm -C apps/api typecheck` — `tsc --noEmit`.
- `pnpm -C apps/api test` — Vitest (tests wired in later tasks).

## Health endpoint

`GET /healthz` → `{ "ok": true }` (200). Lives at the root, outside the
`/api/v1` prefix, so platform healthcheckers don't need to know about
API versioning.

## Status

Task 2.1 (bootstrap) is done. Feature modules — `ConfigModule` (2.2),
structured logging (2.4), OpenTelemetry (2.5), Sentry (2.6), error filter
(2.7), security headers (2.8), rate limiting (2.9), OpenAPI (2.10) —
land in subsequent tasks.

See design §1.3 (NestJS + Fastify), §1.21 (`/api/v1`), §4.2 (folder layout).
