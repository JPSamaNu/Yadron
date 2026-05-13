# Implementation Plan: Yadron Platform

## Overview

This implementation plan converts the architectural contract in `.kiro/specs/yadron-platform/design.md` and the 40 EARS-formatted requirements in `.kiro/specs/yadron-platform/requirements.md` into a phased, checkbox-driven coding roadmap. It is organized by the nine phases defined in design §7 and is intended to be executed by a solo developer working alongside a Kiro coding agent.

Convert the feature design into a series of prompts for a code-generation LLM that will implement each step with incremental progress. Make sure that each prompt builds on the previous prompts, and ends with wiring things together. There should be no hanging or orphaned code that isn't integrated into a previous step. Focus ONLY on tasks that involve writing, modifying, or testing code.

### Task template

Each leaf task is a checkbox with the following sub-bullets:

- **Description** — what is being built or modified.
- **Requirements** — EARS acceptance-criterion IDs from `requirements.md` (e.g. `1.4`, `5.3.2`).
- **Design refs** — section numbers from `design.md` (e.g. `§3.3`, `§6.7`).
- **Files/paths** — target files or folders under the monorepo.
- **Done when** — observable acceptance signal the agent can verify.
- **Complexity** — one of `S` (< 1 day), `M` (1–3 days), `L` (1 week), `XL` (multi-week).

### Optional-task convention

Sub-tasks postfixed with `*` are optional (typically unit, integration, or PBT test tasks). Core implementation tasks are never optional. The 13 correctness-property PBT tasks are optional but strongly recommended and carry the tag `Feature: yadron-platform, Property N` as required by `requirements.md` §Correctness Properties.

### Canonical Mexican-Spanish terminology

Where the domain term is canonical we use: **guía**, **paquetería**, **tarifa**, **sub-usuario**, **timbrado**, **CFDI**. English code identifiers remain per design (e.g. `Shipment`, `Carrier`, `CarrierRateCard`).

---

## Tasks

## Phase 0 — Foundation

> Goal (design §7 Phase 0): deployable hello-world with login, permission guard, observability, Steering/Hooks baseline. Requirements P0: 1, 5, 17, 23, 25, 26, 29, 30 (light), 31 (core), 33, 35 (core), 36 (baseline), 37, 38, 40.

### P0.1 Monorepo scaffold

- [x] 1.1 Initialize pnpm + Turborepo monorepo root
  - **Description**: Create the pnpm workspace with Turborepo caching, root `package.json`, `pnpm-workspace.yaml`, `turbo.json`, `.gitignore`, `.editorconfig`, `README.md`, `CONTRIBUTING.md`.
  - **Requirements**: 29.1
  - **Design refs**: §4.1
  - **Files/paths**: `/package.json`, `/pnpm-workspace.yaml`, `/turbo.json`, `/.gitignore`, `/README.md`, `/CONTRIBUTING.md`
  - **Done when**: `pnpm install` succeeds with zero packages and `turbo run build --dry-run` prints a valid task graph.
  - **Complexity**: S

- [x] 1.2 Create workspace folder skeleton
  - **Description**: Create the empty folder tree for `apps/api`, `apps/web`, `packages/contracts`, `packages/ui`, `packages/config`, `packages/testing`, `ops/docker`, `ops/fly`, `ops/migrations`, `.kiro/steering`, `.kiro/skills`, `.kiro/hooks`. Add a placeholder `README.md` in each.
  - **Requirements**: 29.1
  - **Design refs**: §4.1
  - **Files/paths**: `apps/api/README.md`, `apps/web/README.md`, `packages/contracts/README.md`, `packages/ui/README.md`, `packages/config/README.md`, `packages/testing/README.md`, `ops/docker/README.md`, `ops/fly/README.md`
  - **Done when**: Folder tree matches design §4.1 exactly.
  - **Complexity**: S

- [x] 1.3 Create shared `packages/config` with ESLint, Prettier and tsconfig bases
  - **Description**: Ship base `tsconfig.base.json` with the strict flags from requirement 29.4, a base ESLint config with `@typescript-eslint`, `eslint-plugin-boundaries`, `no-direct-env` custom rule placeholder, `no-hardcoded-strings` stub, `prefer-prisma-include` stub, and a Prettier config.
  - **Requirements**: 23.6, 27.2, 29.2, 29.3, 29.4, 29.5, 29.6
  - **Design refs**: §1.5, §1.8, §1.17, §5 (Code Conventions)
  - **Files/paths**: `packages/config/tsconfig.base.json`, `packages/config/eslint.base.cjs`, `packages/config/prettier.config.cjs`, `packages/config/package.json`
  - **Done when**: `pnpm -C packages/config build` completes and other packages can extend these configs.
  - **Complexity**: M

- [x]* 1.4 Unit tests for custom ESLint rules `no-direct-env` and `prefer-prisma-include`
  - **Description**: Wire rule-tester tests that verify each custom rule reports expected violations.
  - **Requirements**: 23.6, 29.2
  - **Design refs**: §5
  - **Files/paths**: `packages/config/tests/no-direct-env.spec.ts`, `packages/config/tests/prefer-prisma-include.spec.ts`
  - **Done when**: `pnpm -C packages/config test` is green.
  - **Complexity**: S

- [x] 1.5 Set up Conventional Commits tooling
  - **Description**: Install and configure `commitlint`, `@commitlint/config-conventional`, `husky`, and a `commit-msg` hook at repo root.
  - **Requirements**: 29.7
  - **Design refs**: §1.20, §8.1 (`git-and-commit-flow.md`)
  - **Files/paths**: `commitlint.config.cjs`, `.husky/commit-msg`, `package.json` scripts
  - **Done when**: A commit with a non-conforming message is rejected locally.
  - **Complexity**: S

### P0.2 NestJS backend bootstrap

- [x] 2.1 Bootstrap `apps/api` with NestJS + Fastify adapter
  - **Description**: Install `@nestjs/core`, `@nestjs/common`, `@nestjs/platform-fastify`, `@nestjs/swagger`, `fastify`, `pino`, `@fastify/helmet`, `@fastify/cookie`. Create `src/main.ts`, `src/app.module.ts`, and `src/app.controller.ts` returning `{ok:true}` at `GET /healthz`.
  - **Requirements**: 25.3
  - **Design refs**: §1.3, §4.2
  - **Files/paths**: `apps/api/src/main.ts`, `apps/api/src/app.module.ts`, `apps/api/package.json`, `apps/api/tsconfig.json`, `apps/api/nest-cli.json`
  - **Done when**: `pnpm -C apps/api start:dev` serves `GET /healthz` returning 200.
  - **Complexity**: M

- [x] 2.2 Create `ConfigModule` with zod env validation and `no-direct-env` enforcement
  - **Description**: Implement `apps/api/src/infra/config/env.ts` as the single place that reads `process.env`. Validate via `zod`. Expose typed `ConfigService`. All other modules read from `ConfigService`.
  - **Requirements**: 23.6, 1.20 (design)
  - **Design refs**: §1.20, §4.2
  - **Files/paths**: `apps/api/src/infra/config/env.ts`, `apps/api/src/infra/config/config.module.ts`, `apps/api/src/infra/config/config.service.ts`
  - **Done when**: Starting the app with an invalid env fails with a descriptive zod error; ESLint fails on `process.env.X` outside this file.
  - **Complexity**: M

- [x]* 2.3 Unit tests for `ConfigService` and env schema
  - **Description**: Validate required, optional, default, and coercion branches of the zod env schema.
  - **Requirements**: 23.6
  - **Design refs**: §1.20
  - **Files/paths**: `apps/api/src/infra/config/tests/env.spec.ts`
  - **Done when**: Jest suite green with ≥ 90% coverage on env schema.
  - **Complexity**: S

- [x] 2.4 Set up Pino structured logging with request context
  - **Description**: Install `nestjs-pino`. Configure JSON output with fields `traceId`, `spanId`, `userId`, `accountId`, `method`, `path`, `statusCode`, `durationMs`. Inject request id as `traceId`.
  - **Requirements**: 25.1
  - **Design refs**: §1.16, §4.2 (`infra/logger`)
  - **Files/paths**: `apps/api/src/infra/logger/logger.module.ts`, `apps/api/src/infra/logger/logger.config.ts`
  - **Done when**: A request produces a JSON log line containing all required fields.
  - **Complexity**: S

- [x] 2.5 Set up OpenTelemetry tracing exporter
  - **Description**: Install `@opentelemetry/sdk-node`, `@opentelemetry/exporter-trace-otlp-http`. Auto-instrument HTTP, Fastify, Prisma, Redis. Export to Grafana Cloud via env-driven OTLP endpoint.
  - **Requirements**: 25.2
  - **Design refs**: §1.16, §4.2 (`infra/otel`)
  - **Files/paths**: `apps/api/src/infra/otel/tracing.ts`, `apps/api/src/main.ts` (init before Nest)
  - **Done when**: Traces for `GET /healthz` appear in the configured OTLP endpoint.
  - **Complexity**: M

- [x] 2.6 Wire Sentry error capture
  - **Description**: Install `@sentry/node`. Capture uncaught exceptions and unhandled rejections. Attach `userId` and `accountId` as tags when request-scoped.
  - **Requirements**: 25.4
  - **Design refs**: §1.16
  - **Files/paths**: `apps/api/src/infra/sentry/sentry.module.ts`, `apps/api/src/infra/sentry/sentry.interceptor.ts`
  - **Done when**: A thrown exception in a test route is visible in Sentry with both tags.
  - **Complexity**: S

- [x] 2.7 Create global HTTP exception filter with `ApiError` envelope
  - **Description**: Implement `HttpExceptionFilter` that maps `DomainError`, `NestHttpException`, and unknown exceptions into `{ ok: false, error: { code, message, context? } }`. Log stack with `traceId` for 5xx only.
  - **Requirements**: 25.1, 27.3, 39.1
  - **Design refs**: §4.2 (`errors/http-exception.filter.ts`), §1.17
  - **Files/paths**: `apps/api/src/errors/http-exception.filter.ts`, `apps/api/src/errors/domain-error.ts`, `apps/api/src/errors/error-codes.ts`
  - **Done when**: A thrown `DomainError` produces the envelope body with HTTP status mapped from the error class.
  - **Complexity**: M

- [x] 2.8 Add OWASP security headers and helmet
  - **Description**: Enable `@fastify/helmet` with HSTS, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and a CSP safe default. Make CSP values configurable.
  - **Requirements**: 23.9
  - **Design refs**: §1.7, §8.1 (`security-baseline.md`)
  - **Files/paths**: `apps/api/src/main.ts`, `apps/api/src/infra/http/security.ts`
  - **Done when**: `curl -I` against `/healthz` returns all required headers.
  - **Complexity**: S

- [x] 2.9 Add per-IP and per-user rate limiter
  - **Description**: Install `@fastify/rate-limit`. Configure buckets: global default; stricter for `/auth/login`, `/auth/forgot-password`, and webhook routes. Use Redis as the store so it works across pods.
  - **Requirements**: 23.2
  - **Design refs**: §1.15, §8.1 (`security-baseline.md`)
  - **Files/paths**: `apps/api/src/infra/http/rate-limit.ts`
  - **Done when**: Exceeding the bucket returns HTTP 429 with `Retry-After`.
  - **Complexity**: M

- [x] 2.10 OpenAPI generation wired to `/api/v1/openapi.json`
  - **Description**: Enable `@nestjs/swagger` with `DocumentBuilder`. Expose JSON at `/api/v1/openapi.json`. Prefix all routes with `/api/v1`.
  - **Requirements**: 29.1
  - **Design refs**: §1.21
  - **Files/paths**: `apps/api/src/main.ts`, `apps/api/src/infra/http/openapi.ts`
  - **Done when**: Fetching the endpoint returns a valid OpenAPI 3.1 document listing `GET /healthz`.
  - **Complexity**: S

### P0.3 Prisma and database

- [x] 3.1 Install Prisma and create baseline `schema.prisma`
  - **Description**: Install `prisma`, `@prisma/client`. Configure datasource for PostgreSQL 16 and generator for `prisma-client-js`. Add `Unsupported("ltree")` stubs. Generate a clean client.
  - **Requirements**: 2.1, 29.4
  - **Design refs**: §1.4, §1.5, §2.2
  - **Files/paths**: `apps/api/prisma/schema.prisma`, `apps/api/src/infra/prisma/prisma.module.ts`, `apps/api/src/infra/prisma/prisma.service.ts`
  - **Done when**: `pnpm prisma generate` succeeds and `PrismaService` is injectable in Nest.
  - **Complexity**: S

- [x] 3.2 Model `Country`, `Currency`, `Locale` tables
  - **Description**: Prisma models for internationalization catalogs with `taxProfileSchema JSONB` on `Country`. Generate initial migration.
  - **Requirements**: 27.4, 27.5
  - **Design refs**: §2.1, §1.17
  - **Files/paths**: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/*_i18n_catalog/`
  - **Done when**: Migration applies against a fresh PG and Prisma can query the empty tables.
  - **Complexity**: S

- [x] 3.3 Model `Account` with ltree `path` and `tenantRootId`
  - **Description**: Prisma model for `Account` with native `ltree` path via `Unsupported("ltree")`, `parent_account_id`, `tenant_root_id`, `tax_data_sharing_policy`, `billing_modality`, `credit_limit`, `default_currency_code`, `country_code`, `invoice_frequency`. Add migration that creates the `ltree` extension, the check constraint that `path` starts with `tenant_root_id`, and a GiST index on `path`.
  - **Requirements**: 2.1, 2.2, 2.10, 2.11
  - **Design refs**: §2.1, §1.4
  - **Files/paths**: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/*_account_ltree/`
  - **Done when**: Migration applies cleanly and a root account can be inserted via raw SQL.
  - **Complexity**: M

- [x] 3.4 Model `User`, `RefreshToken`, `Session` tables
  - **Description**: Prisma models for `User` (email, passwordHash, displayName, mfaSecret, permVersion, disabledAt, accountId), `RefreshToken` (tokenHash, familyId, usedAt, expiresAt, userId) with composite index on `familyId`.
  - **Requirements**: 1.1, 1.4, 1.5, 1.6, 1.7, 4.5, 5.6
  - **Design refs**: §2.1, §1.7
  - **Files/paths**: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/*_users_auth/`
  - **Done when**: Migration applies; schema exposes unique constraint on `(tenantRootId, email)`.
  - **Complexity**: M

- [x] 3.5 Model `Permission`, `Role`, `RolePermission`, `UserRole`, `UserPermission`
  - **Description**: Prisma models matching §2.4. `Permission.code` unique, `Permission.category`, `Permission.isDangerous`, `Permission.dataScopePolicy`. `UserPermission` with `effect`, `scope`, `expiresAt`. `permVersion` trigger function to bump on mutation.
  - **Requirements**: 5.1, 5.2, 5.5, 5.6, 20.4, 17.1
  - **Design refs**: §1.9, §2.4, §3.2
  - **Files/paths**: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/*_permissions/`
  - **Done when**: Migration applies and a seed can insert the baseline permission catalog.
  - **Complexity**: L

- [x] 3.6 Model `AuditLog` as append-only
  - **Description**: Table `audit_log` with `accountId`, `actorUserId`, `action`, `targetType`, `targetId`, `before`, `after`, `ipAddress`, `userAgent`, `traceId`, `occurredAt`. Migration also revokes `UPDATE` and `DELETE` privileges on the application DB role.
  - **Requirements**: 17.2, 17.3
  - **Design refs**: §4.2 (`src/audit`)
  - **Files/paths**: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/*_audit_log/`
  - **Done when**: Attempting an UPDATE on `audit_log` as app role fails with a permission error.
  - **Complexity**: M

- [x] 3.7 Model `OutboxEvent`
  - **Description**: `outbox_event` table with `id`, `topic`, `payload JSONB`, `accountId`, `createdAt`, `publishedAt NULL`, `attempts`. Index on `(publishedAt IS NULL)`.
  - **Requirements**: 10.2, 10.5, 13.4, 24.3
  - **Design refs**: §3.5, §4.2 (`src/outbox`)
  - **Files/paths**: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/*_outbox/`
  - **Done when**: Drainer can read unpublished events by index.
  - **Complexity**: S

- [x] 3.8 Seed script for MX country, MXN currency, baseline permissions and roles
  - **Description**: `prisma/seed.ts` inserts `country.MX` with tax profile JSON Schema, `currency.MXN`, `locale.es-MX`, the permission catalog enumerated in `permission-catalog.ts`, and system roles (`owner`, `admin`, `operator`, `read_only`).
  - **Requirements**: 27.4, 5.1, 5.2, 1.2
  - **Design refs**: §1.9, §1.17, §2.4
  - **Files/paths**: `apps/api/prisma/seed.ts`, `apps/api/src/modules/permissions/domain/permission-catalog.ts`
  - **Done when**: `pnpm prisma db seed` creates all rows idempotently.
  - **Complexity**: M

- [ ]* 3.9 Integration test: migrations apply on a fresh Testcontainers Postgres
  - **Description**: Spin up a fresh PG 16 container, run every migration, run seed, assert row counts.
  - **Requirements**: 29.1
  - **Design refs**: §1.19
  - **Files/paths**: `apps/api/test/integration/migrations.e2e-spec.ts`
  - **Done when**: Test green in CI.
  - **Complexity**: M

### P0.4 Core kernel

- [x] 4.1 Implement `Money` value object with bigint minor units
  - **Description**: Pure TS class/record `{ amount: bigint, currency: string }`. Methods `add`, `sub`, `mul`, `negate`, `isNegative`, `isZero`, `compare`, `toJSON` (decimal string), `fromJSON`. Throw on mixed-currency ops unless an explicit FX record is provided.
  - **Requirements**: 9.8, 27.6, 27.7, 27.8
  - **Design refs**: §1.18, §4.2 (`src/core/money`)
  - **Files/paths**: `apps/api/src/core/money/money.ts`, `apps/api/src/core/money/money.serializer.ts`
  - **Done when**: TypeScript unit tests pass for all documented methods.
  - **Complexity**: M

- [ ]* 4.2 PBT for Money arithmetic associativity (Property 6) and non-negativity (Property 7)
  - **Description**: `fast-check` property tests. Tag each with `Feature: yadron-platform, Property 6` and `Property 7`. ≥ 100 iterations each.
  - **Requirements**: 9.3, 9.5, 27.6
  - **Design refs**: §1.19, §1.18
  - **Files/paths**: `apps/api/src/core/money/tests/property/money.prop.spec.ts`, `packages/testing/src/generators/money.arb.ts`
  - **Done when**: Property tests pass with 100 runs; shrink strategy documented.
  - **Complexity**: M

- [x] 4.3 Implement `Result<T, E>` helper
  - **Description**: Discriminated union with `ok` / `err` tag, `map`, `mapErr`, `flatMap`, `unwrap`, `unwrapOr`.
  - **Requirements**: 29.4
  - **Design refs**: §4.2 (`src/core/result`)
  - **Files/paths**: `apps/api/src/core/result/result.ts`
  - **Done when**: Unit tests green; type inference preserves narrow `E`.
  - **Complexity**: S

- [x] 4.4 Implement `Clock` abstraction
  - **Description**: `interface Clock { now(): Date }`; `SystemClock` and `FixedClock` implementations; Nest provider with DI token `CLOCK`.
  - **Requirements**: 29.1
  - **Design refs**: §4.2 (`src/core/clock`)
  - **Files/paths**: `apps/api/src/core/clock/clock.ts`, `apps/api/src/core/clock/clock.module.ts`
  - **Done when**: Services can inject `Clock` in tests as `FixedClock`.
  - **Complexity**: S

- [x] 4.5 Implement `Uuid` generator
  - **Description**: UUIDv7 (time-ordered) generator with `newUuid()` and `isUuid()` helpers.
  - **Requirements**: 29.1
  - **Design refs**: §4.2 (`src/core/uuid`)
  - **Files/paths**: `apps/api/src/core/uuid/uuid.ts`
  - **Done when**: Unit tests ensure monotonic ordering within 1ms window.
  - **Complexity**: S

- [x] 4.6 Implement `DomainError` base and error code enum
  - **Description**: Base class `DomainError extends Error` with `code`, `context`, `cause`. Enum `ErrorCode` seeded with the codes named in `requirements.md`: `AUTH_EMAIL_ALREADY_REGISTERED`, `AUTH_CSRF_MISMATCH`, `HIERARCHY_SOFT_DEPTH_WARNING`, `HIERARCHY_CYCLE_FORBIDDEN`, `HIERARCHY_CROSS_TENANT_MOVE_FORBIDDEN`, `TAX_PROFILE_UNAVAILABLE`, `QUOTE_EXPIRED`, `BALANCE_DUPLICATE_IDEMPOTENCY_KEY`, `BALANCE_INSUFFICIENT_PREPAID`, `BALANCE_CREDIT_LIMIT_EXCEEDED`, `AUDIT_WRITE_FAILED`, `USER_DISABLED`, `NO_GRANT`, `USER_OVERRIDE`, `ROLE`.
  - **Requirements**: 1.3, 1.11, 2.4, 2.6, 2.7, 3.4, 8.7, 12.2, 12.3, 12.4, 17.4
  - **Design refs**: §4.2 (`src/errors`)
  - **Files/paths**: `apps/api/src/errors/domain-error.ts`, `apps/api/src/errors/error-codes.ts`
  - **Done when**: Every documented code is present with a short comment.
  - **Complexity**: S

### P0.5 Infrastructure wiring

- [x] 5.1 Redis module with Upstash-compatible client
  - **Description**: Install `ioredis`. Create `RedisModule` with typed service. Support TLS, SNI, and auth for Upstash.
  - **Requirements**: 23.1 (generic), 28.1
  - **Design refs**: §1.14, §1.15, §4.2 (`infra/redis`)
  - **Files/paths**: `apps/api/src/infra/redis/redis.module.ts`, `apps/api/src/infra/redis/redis.service.ts`
  - **Done when**: Injectable `RedisService` connects on boot and exposes `get`, `set`, `del`, `expire`.
  - **Complexity**: S

- [x] 5.2 BullMQ queue infrastructure
  - **Description**: Install `@nestjs/bullmq`, `bullmq`. Register queues: `outbox`, `carrier`, `cfdi`, `notifications`, `tracking`, `shopify`. Create a `QueueNames` constant.
  - **Requirements**: 10.4, 11.3, 14.2, 24.3
  - **Design refs**: §1.14, §4.2 (`infra/queue`)
  - **Files/paths**: `apps/api/src/infra/queue/queue.module.ts`, `apps/api/src/infra/queue/queue-names.ts`
  - **Done when**: `QueueModule` boots and queues are visible in Redis.
  - **Complexity**: S

- [x] 5.3 Object storage module (S3/R2)
  - **Description**: Install `@aws-sdk/client-s3`. Implement `StorageService` with `putObject`, `getSignedUrl`. Config-driven bucket + region.
  - **Requirements**: 14.6, 23.7
  - **Design refs**: §4.2 (`infra/storage`)
  - **Files/paths**: `apps/api/src/infra/storage/storage.module.ts`, `apps/api/src/infra/storage/storage.service.ts`
  - **Done when**: Integration test uploads and signs a URL against MinIO.
  - **Complexity**: M

- [x] 5.4 Outbound HTTP client with retries and circuit breaker
  - **Description**: Wrapper around `undici` with configurable retry/backoff, per-host circuit breaker, and request logging including `traceId`.
  - **Requirements**: 24.1, 25.2
  - **Design refs**: §4.2 (`infra/http`)
  - **Files/paths**: `apps/api/src/infra/http/http-client.service.ts`
  - **Done when**: Unit tests verify retry count, backoff, and breaker state transitions.
  - **Complexity**: M

- [x] 5.5 Transactional email sender stub
  - **Description**: `MailerModule` with a Postmark/Resend adapter interface, `MailerService.send({ to, template, data })`. Local dev uses `MailhogAdapter`.
  - **Requirements**: 1.1, 1.8, 4.1
  - **Design refs**: §4.2 (`infra/mailer`)
  - **Files/paths**: `apps/api/src/infra/mailer/mailer.module.ts`, `apps/api/src/infra/mailer/mailer.service.ts`
  - **Done when**: Dev sends an email visible in Mailhog UI.
  - **Complexity**: S

### P0.6 Audit module

- [x] 6.1 `AuditLogger` service with insert-only semantics
  - **Description**: `AuditLoggerService.log({ action, targetType, targetId, before, after, actorUserId, accountId, ipAddress, userAgent, traceId })`. Fails the caller with `AUDIT_WRITE_FAILED` if insert fails.
  - **Requirements**: 17.1, 17.2, 17.4
  - **Design refs**: §3.5, §4.2 (`src/audit`)
  - **Files/paths**: `apps/api/src/audit/audit.module.ts`, `apps/api/src/audit/audit-logger.service.ts`, `apps/api/src/audit/README.md`, `apps/api/src/audit/CONTRACT.md`, `apps/api/src/audit/index.ts`
  - **Done when**: A test call inserts a row and rollback leaves no ghost entries.
  - **Complexity**: M

- [ ]* 6.2 Integration tests for `AuditLogger`
  - **Description**: Verify DB role cannot UPDATE/DELETE; verify all fields are captured; verify failure path surfaces `AUDIT_WRITE_FAILED`.
  - **Requirements**: 17.2, 17.3, 17.4
  - **Design refs**: §4.2
  - **Files/paths**: `apps/api/src/audit/tests/integration/audit-logger.int-spec.ts`
  - **Done when**: Jest + Testcontainers suite green.
  - **Complexity**: S

### P0.7 Outbox module

- [x] 7.1 `OutboxPublisher` service
  - **Description**: `insert(tx, { topic, payload, accountId })` writes an `OutboxEvent` inside a Prisma transaction.
  - **Requirements**: 10.2, 24.3
  - **Design refs**: §3.5, §4.2 (`src/outbox`)
  - **Files/paths**: `apps/api/src/outbox/outbox-publisher.service.ts`, `apps/api/src/outbox/outbox.module.ts`, `apps/api/src/outbox/index.ts`, `apps/api/src/outbox/CONTRACT.md`, `apps/api/src/outbox/README.md`
  - **Done when**: A transactional write produces exactly one outbox row atomically with the domain change.
  - **Complexity**: M

- [x] 7.2 `OutboxDrainer` BullMQ processor
  - **Description**: Cron-worker that polls unpublished `outbox_event` rows, dispatches to topic-specific BullMQ queues, marks `publishedAt`. Idempotent.
  - **Requirements**: 10.4, 11.4, 13.4, 24.3
  - **Design refs**: §3.5
  - **Files/paths**: `apps/api/src/outbox/outbox-drainer.processor.ts`
  - **Done when**: Integration test shows at-least-once delivery and no double-publish under crash.
  - **Complexity**: L

- [ ]* 7.3 PBT: outbox at-least-once without duplicated effect (Property 11)
  - **Description**: `fast-check` test that simulates duplicate drainer picks; asserts subscribing worker idempotency on business key. Tag `Feature: yadron-platform, Property 11`. ≥ 100 iterations.
  - **Requirements**: 10.2, 10.5, 13.4, 24.3
  - **Design refs**: §1.19, §3.5
  - **Files/paths**: `apps/api/src/outbox/tests/property/outbox.prop.spec.ts`
  - **Done when**: Property test passes with 100 runs.
  - **Complexity**: M

### P0.8 Authentication module (Requirement 1)

- [x] 8.1 Argon2id password hashing service
  - **Description**: Wrap `argon2` library with OWASP 2023 recommended parameters (memoryCost ≥ 64 MiB, timeCost ≥ 3, parallelism ≥ 1). Expose `hash(password)` and `verify(hash, password)`.
  - **Requirements**: 1.5, 23.4
  - **Design refs**: §1.7, §8.1 (`security-baseline.md`)
  - **Files/paths**: `apps/api/src/modules/auth/services/password-hasher.service.ts`
  - **Done when**: Hash/verify round-trip passes; params are configurable via env.
  - **Complexity**: S

- [x] 8.2 Ed25519 JWT signer/verifier
  - **Description**: Generate a persistent Ed25519 key pair via `@noble/ed25519` or `jose`. Provide `signAccessToken({ userId, accountId, permVersion, scope })` → 15 min JWT; `verifyAccessToken(token)`.
  - **Requirements**: 1.4, 23.5
  - **Design refs**: §1.7
  - **Files/paths**: `apps/api/src/modules/auth/services/token-signer.service.ts`
  - **Done when**: Tokens signed with Ed25519, verified by public key; wrong-algorithm tokens rejected.
  - **Complexity**: M

- [x] 8.3 Refresh token service with rotation and family invalidation
  - **Description**: Opaque 256-bit random token stored hashed. On refresh: mark presented token `usedAt`, issue new one in same family. If a `usedAt`-already token is presented, revoke the whole family and raise `AUTH_REFRESH_THEFT_DETECTED`.
  - **Requirements**: 1.4, 1.6, 1.7
  - **Design refs**: §1.7
  - **Files/paths**: `apps/api/src/modules/auth/services/refresh-token.service.ts`, `apps/api/src/modules/auth/repositories/refresh-token.repository.ts`
  - **Done when**: Integration test demonstrates theft detection path.
  - **Complexity**: L

- [x] 8.4 Cookie-based auth: HttpOnly, Secure, SameSite=Lax, Path=/api
  - **Description**: Set access + refresh cookies with the documented attributes. Implement `AuthController.login`, `logout`, `refresh`.
  - **Requirements**: 1.4
  - **Design refs**: §1.7
  - **Files/paths**: `apps/api/src/modules/auth/controllers/auth.controller.ts`, `apps/api/src/modules/auth/dto/login.dto.ts`
  - **Done when**: Response `Set-Cookie` headers match spec exactly.
  - **Complexity**: M

- [x] 8.5 CSRF double-submit guard
  - **Description**: `CsrfGuard` verifying `X-CSRF-Token` header matches `csrf` cookie on any non-GET request. Reject with `AUTH_CSRF_MISMATCH`.
  - **Requirements**: 1.11, 23.3
  - **Design refs**: §1.7, §4.2 (`modules/auth/guards`)
  - **Files/paths**: `apps/api/src/modules/auth/guards/csrf.guard.ts`
  - **Done when**: POST without CSRF header returns 403 with the named error.
  - **Complexity**: S

- [x] 8.6 Registration endpoint with email verification
  - **Description**: `POST /auth/register` creates root `Account` + `User`, sends verification email, idempotent on `AUTH_EMAIL_ALREADY_REGISTERED`. Verification endpoint marks user verified and grants default `owner` role.
  - **Requirements**: 1.1, 1.2, 1.3
  - **Design refs**: §1.7, §3.2
  - **Files/paths**: `apps/api/src/modules/auth/controllers/auth.controller.ts`, `apps/api/src/modules/auth/services/registration.service.ts`, `apps/api/src/modules/auth/dto/register.dto.ts`
  - **Done when**: E2E test creates, verifies, logs in.
  - **Complexity**: L

- [x] 8.7 Password reset flow (60-min single-use token)
  - **Description**: `POST /auth/forgot-password` issues token, `POST /auth/reset-password` consumes it, revokes all refresh tokens for the user.
  - **Requirements**: 1.8, 1.9
  - **Design refs**: §1.7
  - **Files/paths**: `apps/api/src/modules/auth/services/password-reset.service.ts`, `apps/api/src/modules/auth/controllers/password-reset.controller.ts`
  - **Done when**: After reset, old refresh tokens fail with `AUTH_REFRESH_REVOKED`.
  - **Complexity**: M

- [x] 8.8 MFA TOTP scaffold (deferred delivery)
  - **Description**: Data model for `mfaSecret`, `mfaEnabledAt`. Boolean branch in login flow: `WHERE mfa is enabled, require valid TOTP`. TOTP verification library wired; actual enrollment UI deferred to P2.
  - **Requirements**: 1.10
  - **Design refs**: §1.7
  - **Files/paths**: `apps/api/src/modules/auth/services/mfa.service.ts`
  - **Done when**: Unit tests confirm branch is traversed when `mfaSecret IS NOT NULL`.
  - **Complexity**: M

- [x] 8.9 Auth module `CONTRACT.md`, `README.md`, `index.ts` public exports
  - **Description**: Public surface: `AuthModule`, `JwtGuard`, `CsrfGuard`, `@CurrentUser()`, `UserContext`. Document in `CONTRACT.md`.
  - **Requirements**: 29.2, 29.8, 29.9
  - **Design refs**: §4.2 (module layout)
  - **Files/paths**: `apps/api/src/modules/auth/index.ts`, `apps/api/src/modules/auth/CONTRACT.md`, `apps/api/src/modules/auth/README.md`
  - **Done when**: Import-from-internal paths ESLint rule passes.
  - **Complexity**: S

- [ ]* 8.10 Unit tests for auth services (hasher, signer, refresh, reset)
  - **Description**: Jest unit tests across all four services, including refresh theft detection edge case.
  - **Requirements**: 1.4, 1.5, 1.6, 1.7, 1.8, 1.9
  - **Design refs**: §1.19
  - **Files/paths**: `apps/api/src/modules/auth/tests/unit/*.spec.ts`
  - **Done when**: Coverage ≥ 85% on service files.
  - **Complexity**: M

- [ ]* 8.11 Integration tests: register → verify → login → refresh → logout
  - **Description**: Testcontainers PG + Redis, exercise full flow via supertest.
  - **Requirements**: 1.1, 1.2, 1.4, 1.6
  - **Design refs**: §1.19
  - **Files/paths**: `apps/api/src/modules/auth/tests/integration/auth-flow.int-spec.ts`
  - **Done when**: Suite green in CI.
  - **Complexity**: M

### P0.9 Permissions module (Requirement 5)

- [x] 9.1 Permission catalog constant
  - **Description**: Enumerate every permission code as a TypeScript union with `category`, `isDangerous`, `dataScopePolicy`. Includes: `shipment.quote.create`, `shipment.label.purchase`, `shipment.label.cancel`, `backoffice.rates.edit`, `audit.log.read`, `account.hierarchy.manage`, `permission.override.edit`, etc.
  - **Requirements**: 5.1, 5.2, 17.1, 20.4
  - **Design refs**: §1.9, §2.4
  - **Files/paths**: `apps/api/src/modules/permissions/domain/permission-catalog.ts`
  - **Done when**: `PermissionCode` type compiles; seed uses the same list.
  - **Complexity**: M

- [x] 9.2 `PermissionResolver` pure function
  - **Description**: Implement resolution order exactly per Requirement 5.3: (1) user disabled → DENY USER_DISABLED, (2) user DENY override, (3) user ALLOW override, (4) union of role permissions, (5) default DENY. Return `{ effect, reason, scope }`.
  - **Requirements**: 5.3, 5.3.1, 5.3.2, 5.3.3, 5.3.4, 5.3.5, 5.4, 5.5
  - **Design refs**: §1.9, §2.4, §3.4
  - **Files/paths**: `apps/api/src/modules/permissions/domain/permission-resolver.ts`
  - **Done when**: Unit tests cover all five branches.
  - **Complexity**: L

- [ ]* 9.3 PBT: permission-resolver determinism and totality (Property 1)
  - **Description**: `fast-check` test that calls `resolve` twice against frozen DB state and asserts equal outputs; inputs are arbitraries of users, codes, role stacks, overrides. Tag `Feature: yadron-platform, Property 1`. ≥ 100 iterations.
  - **Requirements**: 5.3, 5.4
  - **Design refs**: §1.19, §3.4
  - **Files/paths**: `apps/api/src/modules/permissions/tests/property/resolver-determinism.prop.spec.ts`
  - **Done when**: Green with 100 runs.
  - **Complexity**: M

- [ ]* 9.4 PBT: permission resolver DENY dominance (Property 2)
  - **Description**: Generate an arbitrary role-permission stack plus a `UserPermission` with `effect=DENY` and assert the decision is always `{ DENY, USER_OVERRIDE }`. Tag `Feature: yadron-platform, Property 2`. ≥ 100 iterations.
  - **Requirements**: 5.3, 5.3.2
  - **Design refs**: §1.19, §3.4
  - **Files/paths**: `apps/api/src/modules/permissions/tests/property/resolver-deny-dominance.prop.spec.ts`
  - **Done when**: Green with 100 runs.
  - **Complexity**: M

- [x] 9.5 Redis cache layer for resolved permissions
  - **Description**: Cache key `perm:<userId>:v<permVersion>:<code>` with TTL ≤ 1h. Invalidate by bumping `permVersion`, not by evicting keys.
  - **Requirements**: 5.11, 5.6
  - **Design refs**: §1.15, §3.4
  - **Files/paths**: `apps/api/src/modules/permissions/services/permission-cache.service.ts`
  - **Done when**: Cache miss → DB read → cache set; cache hit bypasses DB.
  - **Complexity**: M

- [x] 9.6 `@RequirePermission(code)` decorator + `PermissionGuard`
  - **Description**: Global Nest guard reads decorator metadata, resolves permission via resolver, enforces `dataScope` attachment in `UserContext`. Boot-time check fails app start when any `@Controller` handler lacks `@RequirePermission`.
  - **Requirements**: 5.7, 5.8
  - **Design refs**: §3.4
  - **Files/paths**: `apps/api/src/modules/permissions/decorators/require-permission.decorator.ts`, `apps/api/src/modules/permissions/guards/permission.guard.ts`, `apps/api/src/modules/permissions/guards/boot-time-check.ts`
  - **Done when**: Removing a decorator in a test controller fails `pnpm start:dev`.
  - **Complexity**: L

- [x] 9.7 `TenantScopedRepository` base class with `DataScope` filter
  - **Description**: Abstract repository base. `scopedFindMany(scope, filters)` injects `accountId IN (...)` based on `OWN | ACCOUNT | SUBTREE | GLOBAL`. ESLint rule `prefer-tenant-scoped-repository` fails direct Prisma reads on tenant-scoped tables.
  - **Requirements**: 5.9, 5.10, 23.10
  - **Design refs**: §1.8, §3.4
  - **Files/paths**: `apps/api/src/modules/permissions/domain/tenant-scoped.repository.ts`, `packages/config/eslint-rules/prefer-tenant-scoped-repository.js`
  - **Done when**: Unit tests confirm each scope case; ESLint rule tests pass.
  - **Complexity**: L

- [ ]* 9.8 PBT: cross-tenant isolation (Property 9)
  - **Description**: Generate two tenants, a user authenticated as T1; assert no `TenantScopedRepository` query returns T2 rows for arbitrary filters. Tag `Feature: yadron-platform, Property 9`. ≥ 100 iterations, Testcontainers-backed.
  - **Requirements**: 5.9, 5.10, 23.10
  - **Design refs**: §1.19, §3.4
  - **Files/paths**: `apps/api/src/modules/permissions/tests/property/cross-tenant.prop.spec.ts`
  - **Done when**: Green with 100 runs.
  - **Complexity**: L

- [x] 9.9 `/me/permissions` endpoint and permVersion check on requests
  - **Description**: `GET /me/permissions` returns the user's resolved permission map for the FE Pinia store. Middleware compares JWT `permVersion` vs current user `permVersion`; on mismatch, return HTTP 401 with `code: 'AUTH_PERM_VERSION_STALE'`.
  - **Requirements**: 5.6, 5.7
  - **Design refs**: §3.4
  - **Files/paths**: `apps/api/src/modules/permissions/controllers/me-permissions.controller.ts`
  - **Done when**: Bumping `permVersion` server-side invalidates next request.
  - **Complexity**: M

- [x] 9.10 Permissions module `CONTRACT.md`, `README.md`, `index.ts`
  - **Description**: Public surface: `PermissionGuard`, `@RequirePermission`, `PermissionResolverService`, `DataScope`, `TenantScopedRepository`.
  - **Requirements**: 29.2, 29.8, 29.9
  - **Design refs**: §3.2
  - **Files/paths**: `apps/api/src/modules/permissions/{index.ts,CONTRACT.md,README.md}`
  - **Done when**: External imports only pull from `index.ts`.
  - **Complexity**: S

### P0.10 Vue 3 frontend bootstrap

- [x] 10.1 `apps/web` Vue 3 + Vite + TypeScript bootstrap
  - **Description**: Install `vue@3`, `vite`, `@vitejs/plugin-vue`, `typescript`, `vue-tsc`. Create `index.html`, `main.ts`, `App.vue`. Configure Vite for path alias `@ -> src`.
  - **Requirements**: 29.1
  - **Design refs**: §1.1, §1.2, §4.3
  - **Files/paths**: `apps/web/package.json`, `apps/web/vite.config.ts`, `apps/web/tsconfig.json`, `apps/web/src/main.ts`, `apps/web/src/App.vue`
  - **Done when**: `pnpm -C apps/web dev` serves the index page.
  - **Complexity**: M

- [x] 10.2 Router with route-level permission meta
  - **Description**: Install `vue-router@4`. Create `router/index.ts`, `router/guards.ts` with `beforeEach` checking `meta.permission` against the Pinia permissions store.
  - **Requirements**: 5.7, 32.x, 39.1
  - **Design refs**: §3.4
  - **Files/paths**: `apps/web/src/router/index.ts`, `apps/web/src/router/guards.ts`
  - **Done when**: Navigating to a permission-gated route without grant redirects to `/403`.
  - **Complexity**: M

- [x] 10.3 Pinia store setup with `useAuthStore` and `usePermissionsStore`
  - **Description**: Install `pinia`. Stores: auth (current user context), permissions (map + `permVersion`). Auto-refetch `/me/permissions` on 401-perm-version-stale.
  - **Requirements**: 5.6, 5.7
  - **Design refs**: §3.4, §4.3
  - **Files/paths**: `apps/web/src/stores/auth.ts`, `apps/web/src/stores/permissions.ts`
  - **Done when**: E2E smoke test logs in and stores are populated.
  - **Complexity**: M

- [x] 10.4 `vue-i18n` setup with ICU messages and `es-MX` locale
  - **Description**: Install `vue-i18n@9`. Load `src/locales/es-MX.json`. Expose `$t`. Configure ICU plurals.
  - **Requirements**: 27.1, 27.4
  - **Design refs**: §1.17, §8.1 (`i18n-and-money.md`)
  - **Files/paths**: `apps/web/src/i18n/index.ts`, `apps/web/src/locales/es-MX.json`
  - **Done when**: `{{ $t('common.save') }}` renders "Guardar".
  - **Complexity**: S

- [x] 10.5 `useCan(code)` composable and `v-can` directive
  - **Description**: Composable returns `ComputedRef<boolean>` derived from permissions store. Directive hides or removes the element.
  - **Requirements**: 5.7, 39.1
  - **Design refs**: §3.4
  - **Files/paths**: `apps/web/src/composables/useCan.ts`, `apps/web/src/directives/v-can.ts`
  - **Done when**: Unit test renders a button and asserts hide/show behaviour.
  - **Complexity**: S

- [x] 10.6 OpenAPI client generation via `openapi-typescript-codegen`
  - **Description**: Script that fetches `/api/v1/openapi.json` and writes typed fetch client into `packages/contracts`. Wire as pnpm script.
  - **Requirements**: 29.1, 29.2
  - **Design refs**: §1.21, §8.3 (`openapi-client-regenerator` Power)
  - **Files/paths**: `packages/contracts/scripts/generate.ts`, `packages/contracts/src/client/*`, `packages/contracts/package.json`
  - **Done when**: `pnpm generate:contracts` produces a compilable client.
  - **Complexity**: M

- [x] 10.7 AuthLayout and AppLayout shells
  - **Description**: Two layout components. `AuthLayout` is centered card on neutral-50. `AppLayout` has header + left sidebar + main slot.
  - **Requirements**: 32.1, 26.2
  - **Design refs**: §6.10
  - **Files/paths**: `apps/web/src/layouts/AuthLayout.vue`, `apps/web/src/layouts/AppLayout.vue`
  - **Done when**: Login and Dashboard routes use the correct layout.
  - **Complexity**: M

- [x] 10.8 Login and Register views
  - **Description**: Screens bound to auth endpoints. Use `FormField`, `Input`, `Button`. Map `ApiError.code` to localized messages. Redirect to onboarding on success.
  - **Requirements**: 1.1, 1.2, 1.4, 39.1
  - **Design refs**: §6.10
  - **Files/paths**: `apps/web/src/features/auth/views/LoginView.vue`, `apps/web/src/features/auth/views/RegisterView.vue`
  - **Done when**: Happy-path E2E from register to dashboard passes.
  - **Complexity**: L

### P0.11 Design system — token foundation and core components

- [x] 11.1 Token layer: global + alias + component in `packages/ui/tokens/`
  - **Description**: Implement the three-layer token system per design §6.2 / §6.8. Global tokens for colors (`primary.*`, `neutral.*`, `success/warning/error/info`), type scale, spacing, radius, elevation, motion. Alias tokens for semantic roles. Component tokens scaffolded. Emit CSS custom properties into `:root` and `[data-theme="dark"]`.
  - **Requirements**: 30.1, 30.2, 30.4, 30.5
  - **Design refs**: §6.2, §6.3, §6.4, §6.5, §6.8
  - **Files/paths**: `packages/ui/src/tokens/color.ts`, `packages/ui/src/tokens/typography.ts`, `packages/ui/src/tokens/spacing.ts`, `packages/ui/src/tokens/radius.ts`, `packages/ui/src/tokens/elevation.ts`, `packages/ui/src/tokens/motion.ts`, `packages/ui/src/tokens/index.css`
  - **Done when**: CSS vars resolve in-browser; Persimmon `#F25A1C` is `--color-primary-500`.
  - **Complexity**: M

- [x] 11.2 `pnpm lint:tokens` script forbidding raw hex / raw px in component styles
  - **Description**: Stylelint rule or custom script scanning `*.vue`, `*.css`, `packages/ui/**`. Allowlist raw values only inside `packages/ui/src/tokens/**`.
  - **Requirements**: 30.2, 30.3
  - **Design refs**: §6.2, §8.4 (`design-token-compliance` hook)
  - **Files/paths**: `packages/config/stylelint.config.cjs`, `scripts/lint-tokens.mjs`
  - **Done when**: Running lint against a fixture with `#123456` fails.
  - **Complexity**: M

- [x] 11.3 Storybook setup for `packages/ui`
  - **Description**: Install `@storybook/vue3-vite`. Configure per-component stories folder. Add accessibility addon (`@storybook/addon-a11y`).
  - **Requirements**: 31.1, 26.1
  - **Design refs**: §6, §8.4
  - **Files/paths**: `packages/ui/.storybook/main.ts`, `packages/ui/.storybook/preview.ts`, `packages/ui/package.json`
  - **Done when**: `pnpm -C packages/ui storybook` serves.
  - **Complexity**: M

- [x] 11.4 Vitest setup for `packages/ui` component specs
  - **Description**: Configure Vitest with `@vue/test-utils`, jsdom. Snapshot and prop-matrix patterns.
  - **Requirements**: 29.1, 31.1
  - **Design refs**: §1.19
  - **Files/paths**: `packages/ui/vitest.config.ts`
  - **Done when**: `pnpm -C packages/ui test` runs.
  - **Complexity**: S

- [x] 11.5 Icon wrapper `Icon.vue` over `lucide-vue-next`
  - **Description**: Wrapper accepting `name: LucideIconName`, `size: 'sm' | 'md' | 'lg'`. ESLint rule forbidding direct `lucide-vue-next` imports outside the wrapper.
  - **Requirements**: 31.5
  - **Design refs**: §6.6
  - **Files/paths**: `packages/ui/src/components/Icon/Icon.vue`, `packages/ui/src/components/Icon/Icon.stories.ts`, `packages/ui/src/components/Icon/Icon.spec.ts`
  - **Done when**: Storybook renders a curated grid of icons; spec verifies size mapping.
  - **Complexity**: S

- [x] 11.6 Self-host Inter and JetBrains Mono via Fontsource
  - **Description**: Install `@fontsource-variable/inter` and `@fontsource/jetbrains-mono`. Import in `packages/ui/src/tokens/fonts.css`.
  - **Requirements**: 30.6, 23.7, 23.8
  - **Design refs**: §6.3
  - **Files/paths**: `packages/ui/src/tokens/fonts.css`, `packages/ui/package.json`
  - **Done when**: Network tab shows no Google Fonts requests.
  - **Complexity**: S

Each of the following MVP components in §6.7 follows the same pattern: component `.vue`, Storybook story, Vitest spec. Tasks 11.7–11.34 create all 28 components.

- [x] 11.7 `Button` component + story + spec
  - **Description**: Variants `primary|secondary|tertiary|ghost|destructive`, sizes `sm|md|lg`, `loading`, `iconLeft`, `iconRight`, `disabled`. Native `<button>`. Focus ring via `outline`.
  - **Requirements**: 31.1, 26.2, 26.4
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Button/{Button.vue,Button.stories.ts,Button.spec.ts,index.ts}`
  - **Done when**: All variants render in Storybook and pass axe-core.
  - **Complexity**: M

- [x] 11.8 `Input` component + story + spec
  - **Description**: `type`, `modelValue`, `error`, `placeholder`, `prefix`, `suffix`. Sets `aria-invalid` when `error` is truthy.
  - **Requirements**: 31.1, 26.7
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Input/*`
  - **Done when**: Storybook + Vitest green.
  - **Complexity**: M

- [x] 11.9 `Select` component + story + spec (Reka-UI)
  - **Description**: Wraps Reka-UI Select primitive. `options`, `modelValue`. Keyboard nav + typeahead.
  - **Requirements**: 31.1, 31.4, 26.6
  - **Design refs**: §6.7, §6.9
  - **Files/paths**: `packages/ui/src/components/Select/*`
  - **Done when**: Keyboard-only navigation works.
  - **Complexity**: M

- [x] 11.10 `Checkbox` component + story + spec
  - **Requirements**: 31.1, 26.2
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Checkbox/*`
  - **Done when**: Controlled + uncontrolled modes tested.
  - **Complexity**: S

- [x] 11.11 `Radio` component + story + spec
  - **Requirements**: 31.1, 26.2
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Radio/*`
  - **Done when**: Radio group selection is exclusive.
  - **Complexity**: S

- [x] 11.12 `Switch` component + story + spec
  - **Requirements**: 31.1, 26.2
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Switch/*`
  - **Done when**: On/off transition respects reduced-motion.
  - **Complexity**: S

- [x] 11.13 `Table` component + story + spec
  - **Requirements**: 31.1
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Table/*`
  - **Done when**: Up to 50 rows render with sticky header.
  - **Complexity**: M

- [x] 11.14 `DataGrid` component + story + spec (virtualized)
  - **Description**: `columns`, `rows`, `rowKey`, `onSort`, `onFilter`, `selection`, `stickyFirstColumn`, `renderCell`, `editableCells`. Virtualization via `@tanstack/vue-virtual`. Inline edit (double-click → input, ESC cancel, Enter save).
  - **Requirements**: 31.1, 22.4, 15.4
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/DataGrid/*`
  - **Done when**: 10k-row fixture scrolls smoothly at 60fps.
  - **Complexity**: XL

- [x] 11.15 `Badge` component + story + spec
  - **Description**: Variants `neutral|success|warning|error|info|brand`, sizes `sm|md`. Used for quote winners ("Más económico", "Más rápido") and status chips.
  - **Requirements**: 31.1, 32.3
  - **Design refs**: §6.7, §6.10
  - **Files/paths**: `packages/ui/src/components/Badge/*`
  - **Done when**: Storybook shows every variant.
  - **Complexity**: S

- [x] 11.16 `Chip` component + story + spec
  - **Requirements**: 31.1
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Chip/*`
  - **Done when**: Remove action fires event; keyboard-dismissible.
  - **Complexity**: S

- [x] 11.17 `Tag` component + story + spec
  - **Requirements**: 31.1
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Tag/*`
  - **Done when**: Neutral-only styling verified.
  - **Complexity**: S

- [x] 11.18 `Alert` component + story + spec
  - **Requirements**: 31.1, 39.2
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Alert/*`
  - **Done when**: Dismissible and persistent variants tested.
  - **Complexity**: S

- [x] 11.19 `Toast` component + story + spec
  - **Description**: Top-right. Auto-dismiss 4s, errors 8s. `action?` button slot. Service `useToast()`.
  - **Requirements**: 31.1
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Toast/*`, `packages/ui/src/composables/useToast.ts`
  - **Done when**: Timer pauses on hover; multiple stack properly.
  - **Complexity**: M

- [x] 11.20 `Modal` component + story + spec
  - **Description**: Focus trap, ESC closes (unless `unclosable`), max 560px, one open at a time.
  - **Requirements**: 31.1, 26.2, 26.6
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Modal/*`
  - **Done when**: Axe passes; focus returns to trigger on close.
  - **Complexity**: M

- [x] 11.21 `Drawer` component + story + spec
  - **Description**: Right-side slide-over. Used for shipment detail, user detail.
  - **Requirements**: 31.1
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Drawer/*`
  - **Done when**: ESC + backdrop-click close behaviour configurable.
  - **Complexity**: M

- [x] 11.22 `Tabs` component + story + spec
  - **Description**: Underline (page tabs) and pill (inline filter) styles. Keyboard nav.
  - **Requirements**: 31.1, 26.6
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Tabs/*`
  - **Done when**: ArrowLeft/ArrowRight move focus.
  - **Complexity**: M

- [x] 11.23 `Breadcrumb` component + story + spec
  - **Description**: Truncates middle when > 4 levels with popover to expand.
  - **Requirements**: 31.1
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Breadcrumb/*`
  - **Done when**: 6-level fixture truncates correctly.
  - **Complexity**: S

- [x] 11.24 `Pagination` component + story + spec
  - **Requirements**: 31.1
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Pagination/*`
  - **Done when**: Page-size selector and jump-to-page work.
  - **Complexity**: S

- [x] 11.25 `Tooltip` component + story + spec
  - **Requirements**: 31.1
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Tooltip/*`
  - **Done when**: 400ms open delay, 0ms close.
  - **Complexity**: S

- [x] 11.26 `Popover` component + story + spec
  - **Requirements**: 31.1
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Popover/*`
  - **Done when**: Click-outside dismisses; focus trap for interactive content.
  - **Complexity**: M

- [x] 11.27 `Card` component + story + spec
  - **Description**: `padding: none|sm|md|lg`, header and footer slots. No nested Cards allowed (lint warning).
  - **Requirements**: 31.1
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Card/*`
  - **Done when**: Storybook shows all padding variants.
  - **Complexity**: S

- [x] 11.28 `Skeleton` component + story + spec
  - **Description**: Primitives `Skeleton.Text`, `Skeleton.Rect`, `Skeleton.Circle`.
  - **Requirements**: 31.1
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Skeleton/*`
  - **Done when**: Reduced-motion disables shimmer.
  - **Complexity**: S

- [x] 11.29 `Progress` component + story + spec
  - **Description**: Linear + circular; deterministic + indeterminate.
  - **Requirements**: 31.1
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Progress/*`
  - **Done when**: Indeterminate animation disabled under reduced-motion.
  - **Complexity**: S

- [x] 11.30 `Avatar` component + story + spec
  - **Requirements**: 31.1
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/Avatar/*`
  - **Done when**: Initial fallback rendered when image fails.
  - **Complexity**: S

- [x] 11.31 `EmptyState` component + story + spec
  - **Description**: Icon + title + description + optional action. Mandatory on every list screen.
  - **Requirements**: 31.1, 39.2
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/EmptyState/*`
  - **Done when**: Story shows "Sin guías" example.
  - **Complexity**: S

- [x] 11.32 `Stepper` component + story + spec
  - **Description**: Horizontal / vertical. `items: {label, status}[]`. Non-interactive indicator for onboarding.
  - **Requirements**: 31.1, 21.4, 32.1
  - **Design refs**: §6.7, §6.10
  - **Files/paths**: `packages/ui/src/components/Stepper/*`
  - **Done when**: Active/done/pending/error states visually distinct.
  - **Complexity**: M

- [x] 11.33 `FormField` component + story + spec
  - **Description**: Wraps Label + Input/Select/... + HelperText + ErrorText + RequiredIndicator. All forms in app must use `FormField`.
  - **Requirements**: 31.1, 26.3, 26.7
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/FormField/*`
  - **Done when**: Label `for` associated to inner input id.
  - **Complexity**: M

- [x] 11.34 `DatePicker` component + story + spec
  - **Description**: Single date + range. Locale-aware. Keyboard navigation.
  - **Requirements**: 31.1, 26.6
  - **Design refs**: §6.7
  - **Files/paths**: `packages/ui/src/components/DatePicker/*`
  - **Done when**: Keyboard-only user can pick a date.
  - **Complexity**: L

### P0.12 CI/CD pipeline (P0 baseline)

- [x] 12.1 GitHub Actions CI workflow
  - **Description**: Jobs: `lint`, `typecheck`, `test`, `build`. Matrix across Node 20. Cache pnpm store and Turborepo remote cache.
  - **Requirements**: 29.1, 29.4, 29.7
  - **Design refs**: §1.13, §8.1 (`git-and-commit-flow.md`)
  - **Files/paths**: `.github/workflows/ci.yml`
  - **Done when**: PR triggers all jobs green.
  - **Complexity**: M

- [x] 12.2 Dockerfiles for API and web
  - **Description**: Multi-stage Dockerfiles. API base `node:20-alpine` with Prisma binaries; web base nginx-alpine serving built SPA.
  - **Requirements**: 28.5
  - **Design refs**: §1.13
  - **Files/paths**: `ops/docker/api.Dockerfile`, `ops/docker/web.Dockerfile`, `ops/docker/.dockerignore`
  - **Done when**: `docker build` succeeds for both.
  - **Complexity**: M

- [x] 12.3 Fly.io configuration (`fly.toml`) for API, worker, and PG
  - **Description**: `fly.toml` for the API in region `qro` with `gdl`/`mia` fallback. Separate `fly.worker.toml` for BullMQ workers. PG launched via `fly pg create` in the same region. Internal networking only for PG.
  - **Requirements**: 23.7, 28.5, 1.13 (design)
  - **Design refs**: §1.13
  - **Files/paths**: `ops/fly/fly.toml`, `ops/fly/fly.worker.toml`, `ops/fly/README.md`
  - **Done when**: `fly deploy` works against a staging app.
  - **Complexity**: L

- [x] 12.4 Cloudflare Pages config for `apps/web`
  - **Description**: Project configuration, build command (`pnpm -C apps/web build`), SPA fallback (`/* → /index.html`).
  - **Requirements**: 28.5
  - **Design refs**: §1.13
  - **Files/paths**: `ops/cloudflare-pages/wrangler.toml`, `ops/cloudflare-pages/README.md`
  - **Done when**: Pushing to `main` deploys to Cloudflare Pages.
  - **Complexity**: M

- [x] 12.5 Doppler / Fly secrets integration
  - **Description**: Script that fetches secrets from Doppler (dev) and Fly Secrets (prod) into the env. Document the catalog of secrets.
  - **Requirements**: 23.6, 23.7, 23.8
  - **Design refs**: §1.20, §8.1 (`security-baseline.md`)
  - **Files/paths**: `ops/scripts/load-secrets.sh`, `ops/secrets/CATALOG.md`
  - **Done when**: `pnpm dev` injects secrets from Doppler without manual `.env`.
  - **Complexity**: M

- [x] 12.6 PgBouncer sidecar in transaction mode
  - **Description**: Add PgBouncer as a Fly machine sidecar. Configure `pool_mode=transaction`, `max_client_conn`, `default_pool_size`. Update `DATABASE_URL` to route through it.
  - **Requirements**: 28.1, 28.2
  - **Design refs**: §1.5, §1.13
  - **Files/paths**: `ops/fly/pgbouncer.toml`, `ops/docker/pgbouncer.Dockerfile`
  - **Done when**: API connects through PgBouncer and Prisma pool no longer warns about connection exhaustion.
  - **Complexity**: M

- [x] 12.7 Upstash Redis provisioning
  - **Description**: Create Upstash Redis for dev + staging + prod; set env vars; document TLS requirements.
  - **Requirements**: 28.1
  - **Design refs**: §1.14, §1.15
  - **Files/paths**: `ops/upstash/README.md`
  - **Done when**: BullMQ and permission cache operate against Upstash.
  - **Complexity**: S

### P0.13 Baseline Kiro artifacts (Steering × 10, Powers × 3, Hooks × 6)

- [x] 13.1 Create Steering `project-overview.md`
  - **Description**: One-page mental model — product, users, scope, deployment, MVP. Pointers to design.md and requirements.md.
  - **Requirements**: 33.1
  - **Design refs**: §8.1
  - **Files/paths**: `.kiro/steering/project-overview.md`
  - **Done when**: File ≤ 300 lines and references design/requirements paths.
  - **Complexity**: S

- [x] 13.2 Create Steering `code-conventions.md`
  - **Requirements**: 33.1, 29.3, 29.4, 29.5, 29.6
  - **Design refs**: §5
  - **Files/paths**: `.kiro/steering/code-conventions.md`
  - **Done when**: TS strict flags, naming, file layout documented.
  - **Complexity**: S

- [x] 13.3 Create Steering `nestjs-standards.md`
  - **Requirements**: 33.1, 29.1
  - **Design refs**: §4.2, §5, §8.1
  - **Files/paths**: `.kiro/steering/nestjs-standards.md`
  - **Done when**: Module layout, guards, DTOs, Prisma patterns documented.
  - **Complexity**: S

- [x] 13.4 Create Steering `frontend-conventions.md`
  - **Requirements**: 33.1, 29.1
  - **Design refs**: §4.3, §6, §8.1
  - **Files/paths**: `.kiro/steering/frontend-conventions.md`
  - **Done when**: SFC ordering, composables, store scope documented.
  - **Complexity**: S

- [x] 13.5 Create Steering `permission-system-primer.md`
  - **Requirements**: 33.1, 5.3, 38.3
  - **Design refs**: §1.9, §2.4, §3.4, §8.1
  - **Files/paths**: `.kiro/steering/permission-system-primer.md`
  - **Done when**: Resolution order documented with worked examples.
  - **Complexity**: M

- [x] 13.6 Create Steering `domain-glossary.md`
  - **Description**: Mexican-Spanish canonical terms (guía, paquetería, tarifa, sub-usuario, timbrado, CFDI, PAC, RFC, remitente, destinatario, acuse, zona, cobertura) + English code equivalents.
  - **Requirements**: 33.1, 33.3
  - **Design refs**: §8.1, requirements Glossary
  - **Files/paths**: `.kiro/steering/domain-glossary.md`
  - **Done when**: Every term in requirements Glossary is present.
  - **Complexity**: S

- [x] 13.7 Create Steering `security-baseline.md`
  - **Requirements**: 33.1, 33.4, 23.*
  - **Design refs**: §1.7, §8.1
  - **Files/paths**: `.kiro/steering/security-baseline.md`
  - **Done when**: OWASP Top 10, PII residency, token lifecycle, Argon2id, Ed25519, rate limiting, audit-worthy catalog all documented.
  - **Complexity**: M

- [x] 13.8 Create Steering `testing-standards.md`
  - **Requirements**: 33.1, 29.1
  - **Design refs**: §1.19, §8.1
  - **Files/paths**: `.kiro/steering/testing-standards.md`
  - **Done when**: Pyramid, coverage targets, PBT policy, naming documented.
  - **Complexity**: S

- [x] 13.9 Create Steering `i18n-and-money.md`
  - **Requirements**: 33.1, 27.*
  - **Design refs**: §1.17, §1.18, §8.1
  - **Files/paths**: `.kiro/steering/i18n-and-money.md`
  - **Done when**: Money bigint rules, FX events, ICU usage documented.
  - **Complexity**: S

- [x] 13.10 Create Steering `git-and-commit-flow.md`
  - **Requirements**: 33.1, 29.7
  - **Design refs**: §8.1
  - **Files/paths**: `.kiro/steering/git-and-commit-flow.md`
  - **Done when**: Conventional Commits, branching, PR template documented.
  - **Complexity**: S

- [x] 13.11 Create Power `database-schema-inspector` config
  - **Description**: Documented MCP server wiring for read-only schema introspection and `EXPLAIN`.
  - **Requirements**: 35.1
  - **Design refs**: §8.3
  - **Files/paths**: `.kiro/powers/database-schema-inspector/POWER.md`, `.kiro/powers/database-schema-inspector/mcp.json`
  - **Done when**: Agent can list tables in dev DB via the power.
  - **Complexity**: M

- [x] 13.12 Create Power `postman-or-api-client` config
  - **Requirements**: 35.1
  - **Design refs**: §8.3
  - **Files/paths**: `.kiro/powers/postman-or-api-client/POWER.md`, `.kiro/powers/postman-or-api-client/mcp.json`
  - **Done when**: Agent can call `GET /healthz` through the power.
  - **Complexity**: S

- [x] 13.13 Create Power `openapi-client-regenerator` config
  - **Requirements**: 35.1
  - **Design refs**: §8.3
  - **Files/paths**: `.kiro/powers/openapi-client-regenerator/POWER.md`, `.kiro/powers/openapi-client-regenerator/mcp.json`
  - **Done when**: Power regenerates `packages/contracts/src/client/`.
  - **Complexity**: S

- [x] 13.14 Create Hook `enforce-module-structure`
  - **Description**: fileCreated under `apps/api/src/modules/**` and `apps/web/src/features/**` → askAgent to verify layout matches nestjs/frontend standards.
  - **Requirements**: 36.1, 36.4, 36.5
  - **Design refs**: §8.4
  - **Files/paths**: `.kiro/hooks/enforce-module-structure.kiro.hook`
  - **Done when**: Hook fires on a test file creation.
  - **Complexity**: S

- [x] 13.15 Create Hook `permission-guard-check`
  - **Description**: fileEdited under `apps/api/src/modules/**/controllers/*.ts` → askAgent to verify `@RequirePermission` on every handler.
  - **Requirements**: 36.1, 5.8
  - **Design refs**: §8.4
  - **Files/paths**: `.kiro/hooks/permission-guard-check.kiro.hook`
  - **Done when**: Editing a controller without decorator triggers askAgent.
  - **Complexity**: S

- [x] 13.16 Create Hook `design-token-compliance`
  - **Description**: fileEdited under `**/*.vue`, `**/*.css`, `apps/web/**`, `packages/ui/**` → runCommand `pnpm lint:tokens`.
  - **Requirements**: 36.1, 30.3
  - **Design refs**: §8.4
  - **Files/paths**: `.kiro/hooks/design-token-compliance.kiro.hook`
  - **Done when**: Editing a component with raw hex fails the run.
  - **Complexity**: S

- [x] 13.17 Create Hook `migration-model-sync`
  - **Description**: fileEdited on `apps/api/prisma/schema.prisma` → runCommand `pnpm prisma migrate diff … --exit-code`.
  - **Requirements**: 36.1
  - **Design refs**: §8.4
  - **Files/paths**: `.kiro/hooks/migration-model-sync.kiro.hook`
  - **Done when**: Editing schema without migration triggers warning.
  - **Complexity**: S

- [x] 13.18 Create Hook `forbidden-import-check`
  - **Description**: fileEdited under `apps/api/src/**` → runCommand ESLint with `eslint-plugin-boundaries`.
  - **Requirements**: 36.1, 29.2
  - **Design refs**: §8.4
  - **Files/paths**: `.kiro/hooks/forbidden-import-check.kiro.hook`
  - **Done when**: Crossing module internals fires the hook.
  - **Complexity**: S

- [x] 13.19 Create Hook `dto-validation-presence-check`
  - **Description**: fileEdited on `*.dto.ts` → askAgent to verify `class-validator` decorators on every field.
  - **Requirements**: 36.1, 23.1
  - **Design refs**: §8.4
  - **Files/paths**: `.kiro/hooks/dto-validation-presence-check.kiro.hook`
  - **Done when**: Adding an undecorated field triggers the askAgent prompt.
  - **Complexity**: S

### P0.14 Checkpoint

- [x] 14.1 Phase 0 checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise. Verify the acceptance gate from design §7 Phase 0: "a user can register, receive verification, log in, see an empty dashboard page that is behind a permission guard, and the whole thing deploys on every green CI run."
  - **Complexity**: S

---

## Phase 1 — MVP: hierarchy + multi-carrier quoting + rate admin

> Goal (design §7 Phase 1): sub-accounts, multi-carrier quoting (manual carriers), backoffice rate admin, dashboard. Requirements P1: 2, 4, 6, 7, 8, 9, 10 (scaffold), 15, 18, 20, 21, 22, 27 (infra), 31 (expanded), 32 (MVP screens), 34 (core Skills), 36 (expanded Hooks), 39.

### P1.1 Accounts module — hierarchy (Requirement 2)

- [x] 15.1 `AccountService.create` for root and child accounts
  - **Description**: Create root (during registration) and child (sub-cuenta) accounts. Set `path` as `ltree`, compute from parent's path. Validate `nlevel(path) = depth`.
  - **Requirements**: 2.1, 2.2, 2.11
  - **Design refs**: §2.1, §3.2
  - **Files/paths**: `apps/api/src/modules/accounts/services/account.service.ts`, `apps/api/src/modules/accounts/repositories/account.repository.ts`
  - **Done when**: Creating parent, then child, results in child.path == parent.path ⋅ child.id segment.
  - **Complexity**: L

- [x] 15.2 `AccountService.ancestorsOf(id)` and `subtreeOf(id)`
  - **Description**: SQL-backed helpers using `ltree @>` and `subpath`. Ancestor order self→root.
  - **Requirements**: 2.8, 2.9
  - **Design refs**: §2.1, §3.2
  - **Files/paths**: `apps/api/src/modules/accounts/services/account.service.ts`
  - **Done when**: Unit tests confirm ordering and subtree inclusion.
  - **Complexity**: M

- [ ]* 15.3 PBT: account hierarchy ancestor-prefix invariant (Property 8)
  - **Description**: `fast-check` builds arbitrary hierarchy trees, asserts `ancestorsOf(n)` paths are a prefix chain of `n.path` with the final ancestor equal to the tenant root. Tag `Feature: yadron-platform, Property 8`. ≥ 100 iterations.
  - **Requirements**: 2.2, 2.8
  - **Design refs**: §1.19, §2.3
  - **Files/paths**: `apps/api/src/modules/accounts/tests/property/ancestors-prefix.prop.spec.ts`
  - **Done when**: Green with 100 runs.
  - **Complexity**: M

- [x] 15.4 Move subtree with `subpath` recompute
  - **Description**: Single-transaction move that rewrites `path` of the moved node and all descendants. Reject cycles with `HIERARCHY_CYCLE_FORBIDDEN` and cross-tenant moves with `HIERARCHY_CROSS_TENANT_MOVE_FORBIDDEN`.
  - **Requirements**: 2.5, 2.6, 2.7
  - **Design refs**: §2.1, §3.2
  - **Files/paths**: `apps/api/src/modules/accounts/services/account-move.service.ts`
  - **Done when**: Integration test moves a 3-level subtree and verifies every descendant's path.
  - **Complexity**: L

- [x] 15.5 Soft depth warning
  - **Description**: Return `HIERARCHY_SOFT_DEPTH_WARNING` when creating an account exceeds configured soft limit (default 6). Still creates unless converted to hard.
  - **Requirements**: 2.3, 2.4, 38.1
  - **Design refs**: §0.1 Q1, §2.1
  - **Files/paths**: `apps/api/src/modules/accounts/services/account-depth-policy.service.ts`
  - **Done when**: Integration test asserts warning in response body.
  - **Complexity**: S

- [x] 15.6 Per-account settings (sharing, modality, invoice frequency)
  - **Description**: CRUD endpoints for `taxDataSharingPolicy`, `billingModality`, `creditLimit`, `defaultCurrencyCode`, `countryCode`, `invoiceFrequency`.
  - **Requirements**: 2.10, 12.3, 12.4, 14.1
  - **Design refs**: §2.1
  - **Files/paths**: `apps/api/src/modules/accounts/controllers/account-settings.controller.ts`
  - **Done when**: Updating a setting triggers an audit entry and a `permVersion` bump when affecting permissions.
  - **Complexity**: M

- [x] 15.7 Accounts module `CONTRACT.md`, `README.md`, `index.ts`
  - **Requirements**: 29.2, 29.8, 29.9
  - **Design refs**: §3.2
  - **Files/paths**: `apps/api/src/modules/accounts/{index.ts,CONTRACT.md,README.md}`
  - **Done when**: Public surface includes `AccountService.findAncestors`, `subtreeOf`, events `AccountCreatedEvent`, `AccountMovedEvent`.
  - **Complexity**: S

- [ ]* 15.8 Integration tests: hierarchy moves, cycle rejection, cross-tenant rejection
  - **Requirements**: 2.5, 2.6, 2.7
  - **Design refs**: §1.19
  - **Files/paths**: `apps/api/src/modules/accounts/tests/integration/hierarchy.int-spec.ts`
  - **Done when**: Testcontainers suite green.
  - **Complexity**: M

### P1.2 Users module (Requirement 4)

- [x] 16.1 User invitation flow
  - **Description**: `POST /users/invite` creates pending invitation + single-use token email. Invitation accept creates `User`.
  - **Requirements**: 4.1, 4.2, 4.5
  - **Design refs**: §3.2
  - **Files/paths**: `apps/api/src/modules/users/controllers/invitations.controller.ts`, `apps/api/src/modules/users/services/invitation.service.ts`
  - **Done when**: E2E invite → accept → login works.
  - **Complexity**: L

- [x] 16.2 Disable / re-enable user with permVersion bump + refresh revocation
  - **Requirements**: 4.3, 4.4, 5.6, 5.3.1
  - **Design refs**: §3.2, §3.4
  - **Files/paths**: `apps/api/src/modules/users/services/user-lifecycle.service.ts`
  - **Done when**: A re-enabled user's old refresh tokens are invalid.
  - **Complexity**: M

- [x] 16.3 `UserGroup` CRUD scoped to account
  - **Description**: Used as rate-override target and bulk-permission grouping.
  - **Requirements**: 4.6
  - **Design refs**: §3.2
  - **Files/paths**: `apps/api/src/modules/users/services/user-group.service.ts`, `apps/api/src/modules/users/controllers/user-groups.controller.ts`
  - **Done when**: Unit + integration tests green.
  - **Complexity**: M

- [x] 16.4 Users module `CONTRACT.md`, `README.md`, `index.ts`
  - **Requirements**: 29.2, 29.8, 29.9
  - **Files/paths**: `apps/api/src/modules/users/{index.ts,CONTRACT.md,README.md}`
  - **Done when**: Module exports only public surface.
  - **Complexity**: S

- [ ]* 16.5 Integration tests for invitation, disable, re-enable, groups
  - **Requirements**: 4.1, 4.3, 4.4, 4.6
  - **Files/paths**: `apps/api/src/modules/users/tests/integration/*.int-spec.ts`
  - **Done when**: Suite green.
  - **Complexity**: M

### P1.3 Addresses module (Requirement 6)

- [x] 17.1 Address CRUD
  - **Description**: Per-account address book. Named addresses.
  - **Requirements**: 6.1, 6.4
  - **Design refs**: §3.2, §3.3
  - **Files/paths**: `apps/api/src/modules/addresses/*`, `apps/api/src/modules/addresses/{CONTRACT.md,README.md,index.ts}`
  - **Done when**: Tenant-scoped repository reads only own accounts.
  - **Complexity**: M

- [x] 17.2 MX postal-code → city/state expansion
  - **Description**: Import `sepomex` dataset. Auto-populate when zip matches; flag `needsManualReview` when not.
  - **Requirements**: 6.2, 6.3
  - **Design refs**: §3.2
  - **Files/paths**: `apps/api/src/modules/addresses/services/postal-code.service.ts`, `apps/api/prisma/migrations/*_sepomex/`
  - **Done when**: `01000` resolves to `Ciudad de México, CDMX`.
  - **Complexity**: L

- [x] 17.3 Geocoding stub port
  - **Description**: `IGeocoder` port with `StubGeocoder` returning null lat/lng in P1. Real provider in P3.
  - **Requirements**: 6.5
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/addresses/domain/geocoder.port.ts`, `apps/api/src/modules/addresses/adapters/stub-geocoder.ts`
  - **Done when**: Injectable and swappable at composition root.
  - **Complexity**: S

- [ ]* 17.4 Integration tests for address CRUD + postal-code expansion
  - **Requirements**: 6.1, 6.2, 6.3, 6.4
  - **Files/paths**: `apps/api/src/modules/addresses/tests/integration/*.int-spec.ts`
  - **Done when**: Suite green.
  - **Complexity**: S

### P1.4 Carriers module — abstraction + manual adapter (Requirement 7)

- [x] 18.1 `ICarrierAdapter` interface + supporting types
  - **Description**: Exactly per design §3.3: `quote`, `purchaseLabel`, `cancelLabel`, `fetchTracking`, `parseWebhook`, plus `carrierCode` and `capabilities`. Types `QuoteInput`, `CarrierQuote`, `CarrierLabel`, `CarrierCapability`, `TrackingEvent`.
  - **Requirements**: 7.1, 7.6, 7.7, 7.8
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/carriers/domain/carrier-adapter.ts`, `apps/api/src/modules/carriers/domain/types.ts`
  - **Done when**: Compiles; types exported via module index.
  - **Complexity**: M

- [x] 18.2 `CarrierRegistry` with duplicate-registration rejection
  - **Requirements**: 7.2
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/carriers/registry/carrier.registry.ts`
  - **Done when**: Registering two adapters with the same `carrierCode` throws a fatal error.
  - **Complexity**: S

- [x] 18.3 `CarrierError` taxonomy + error normalization helper
  - **Requirements**: 7.5
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/carriers/domain/carrier-error.ts`
  - **Done when**: All enum members present; wrapping helper hides raw SDK errors.
  - **Complexity**: S

- [x] 18.4 `ApiCarrierAdapter` base class
  - **Description**: Common concerns: HTTP client, retry policy, circuit breaker, OAuth refresh, request logging. Subclasses implement `carrierCode`, `capabilities`, and concrete methods.
  - **Requirements**: 7.3, 7.5, 24.1
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/carriers/domain/api-carrier-adapter.base.ts`
  - **Done when**: A dummy subclass can be written in ≤ 100 lines.
  - **Complexity**: M

- [x] 18.5 `ManualRateCarrierAdapter` base class + `IManualLabelQueue` port
  - **Description**: Implements `quote` via rate-card lookup; `purchaseLabel` enqueues intent and returns placeholder label `MANUAL-<shipmentId>`.
  - **Requirements**: 7.3, 7.4
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/carriers/domain/manual-rate-carrier-adapter.base.ts`, `apps/api/src/modules/carriers/domain/manual-label-queue.port.ts`
  - **Done when**: Unit tests exercise both methods.
  - **Complexity**: M

- [x] 18.6 Carrier catalog tables and `CarrierCatalogService`
  - **Description**: Prisma models `Carrier` and `CarrierService`. Service `findEligible(fromCountry, toCountry)` used by quoting.
  - **Requirements**: 8.1, 15.1
  - **Design refs**: §2.1, §3.2, §3.3
  - **Files/paths**: `apps/api/prisma/migrations/*_carriers/`, `apps/api/src/modules/carriers/services/carrier-catalog.service.ts`, `apps/api/src/modules/carriers/repositories/carrier.repository.ts`
  - **Done when**: Seeding `yadron-internal` carrier works and `findEligible('MX','MX')` returns it.
  - **Complexity**: M

- [x] 18.7 Rate-card tables and repositories (`CarrierRateCard`, `CarrierRateRow`)
  - **Description**: Tables with `validityRange tstzrange`, `currencyCode`, `isActive`. Repository supports overlap detection and point-in-time lookup.
  - **Requirements**: 15.1, 15.2, 15.3, 9.1.4
  - **Design refs**: §2.1, §3.3
  - **Files/paths**: `apps/api/prisma/migrations/*_carrier_rate_cards/`, `apps/api/src/modules/carriers/repositories/carrier-rate-card.repository.ts`
  - **Done when**: Overlapping validity ranges are detectable programmatically.
  - **Complexity**: L

- [x] 18.8 Seed a `yadron-internal` manual carrier for MVP testing
  - **Description**: Register an example manual adapter with one `CarrierService` and one `CarrierRateCard` populated for `MX-N` ↔ `MX-C` at 0–5 kg.
  - **Requirements**: 7.4, 15.1, 15.2
  - **Design refs**: §7 Phase 1
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/yadron-internal/*`, `apps/api/prisma/seed.ts`
  - **Done when**: Seed inserts rows; adapter registers on boot.
  - **Complexity**: M

- [x] 18.9 Carriers module `CONTRACT.md`, `README.md`, `index.ts`
  - **Requirements**: 29.2, 29.8, 29.9
  - **Design refs**: §3.2
  - **Files/paths**: `apps/api/src/modules/carriers/{index.ts,CONTRACT.md,README.md}`
  - **Done when**: Public surface documented.
  - **Complexity**: S

- [ ]* 18.10 Unit tests for `CarrierRegistry` and base adapters
  - **Requirements**: 7.1, 7.2, 7.5, 7.6, 7.8
  - **Files/paths**: `apps/api/src/modules/carriers/tests/unit/*.spec.ts`
  - **Done when**: Coverage ≥ 85%.
  - **Complexity**: M

### P1.5 Rates module (Requirement 9)

- [x] 19.1 Margin policy model (`PERCENT`, `FLAT`, `TIERED`)
  - **Description**: Model + JSON Schema validation for tiered policies.
  - **Requirements**: 15.6
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/rates/domain/margin-policy.ts`, `apps/api/prisma/migrations/*_margin_policies/`
  - **Done when**: Invalid tier JSON is rejected at boundary.
  - **Complexity**: M

- [x] 19.2 `RateResolverService.resolveEffectiveRate`
  - **Description**: Implement exactly per design §3.3 pseudocode: user override → group → ancestor walk (nlevel descending) → default margin.
  - **Requirements**: 9.1, 9.1.1, 9.1.2, 9.1.3, 9.1.4, 9.2, 9.6
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/rates/domain/rate-resolver.ts`, `apps/api/src/modules/rates/services/rate-resolver.service.ts`
  - **Done when**: Unit tests cover every basis branch.
  - **Complexity**: L

- [x] 19.3 Money-aware effective-rate arithmetic
  - **Description**: `applyMargin(baseRate, marginPolicy)` uses `Money` exclusively; rejects mixed currencies.
  - **Requirements**: 9.3, 9.4, 9.5, 9.8
  - **Design refs**: §1.18, §3.3
  - **Files/paths**: `apps/api/src/modules/rates/domain/apply-margin.ts`
  - **Done when**: Unit tests confirm invariants.
  - **Complexity**: M

- [x] 19.4 Cache invalidation on rate-card / policy / override edits
  - **Description**: Bump a per-user cache version when overrides change. Invalidate per tenant for card/policy edits.
  - **Requirements**: 9.7
  - **Design refs**: §1.15, §3.3
  - **Files/paths**: `apps/api/src/modules/rates/services/rate-cache.service.ts`
  - **Done when**: Integration test shows stale cache is purged within one request.
  - **Complexity**: M

- [x] 19.5 `UserRateOverride`, `GroupRateOverride`, `AccountRateOverride` models + CRUD
  - **Requirements**: 9.1, 15.7
  - **Design refs**: §2.1, §3.3
  - **Files/paths**: `apps/api/prisma/migrations/*_rate_overrides/`, `apps/api/src/modules/rates/repositories/rate-override.repository.ts`
  - **Done when**: All three tables exist with validity-range columns.
  - **Complexity**: M

- [ ]* 19.6 PBT: rate-resolver determinism (Property 3)
  - **Description**: `fast-check` — same inputs + same DB state → same `EffectiveRate`. Tag `Feature: yadron-platform, Property 3`. ≥ 100 iterations.
  - **Requirements**: 9.1, 9.2
  - **Design refs**: §1.19
  - **Files/paths**: `apps/api/src/modules/rates/tests/property/resolver-determinism.prop.spec.ts`
  - **Done when**: Green with 100 runs.
  - **Complexity**: M

- [ ]* 19.7 PBT: rate-resolver user-override dominance (Property 4)
  - **Description**: `fast-check` — when an active `UserRateOverride` exists, result `basis = 'USER_OVERRIDE'`. Tag `Feature: yadron-platform, Property 4`. ≥ 100 iterations.
  - **Requirements**: 9.1.1, 9.1
  - **Files/paths**: `apps/api/src/modules/rates/tests/property/user-override-dominance.prop.spec.ts`
  - **Done when**: Green with 100 runs.
  - **Complexity**: M

- [ ]* 19.8 PBT: non-negative margin ⇒ non-decreasing price (Property 5)
  - **Description**: `fast-check` — arbitrary margin policies with `percent ≥ 0` ∧ `flatAmount ≥ 0` produce `finalPrice ≥ baseRate`. Tag `Feature: yadron-platform, Property 5`. ≥ 100 iterations.
  - **Requirements**: 9.5
  - **Files/paths**: `apps/api/src/modules/rates/tests/property/margin-non-negative.prop.spec.ts`
  - **Done when**: Green with 100 runs.
  - **Complexity**: M

- [x] 19.9 Backoffice rate endpoints: cards, rows, policies, overrides
  - **Description**: REST CRUD guarded by `backoffice.rates.edit`. Every edit emits audit entry.
  - **Requirements**: 15.1, 15.2, 15.3, 15.5, 15.6, 15.7, 17.1
  - **Design refs**: §6.10 (Backoffice rate management)
  - **Files/paths**: `apps/api/src/modules/rates/controllers/rate-cards.controller.ts`, `apps/api/src/modules/rates/controllers/rate-overrides.controller.ts`
  - **Done when**: Integration tests green; overlapping validity warning surfaces.
  - **Complexity**: L

- [x] 19.10 Rates module `CONTRACT.md`, `README.md`, `index.ts`
  - **Requirements**: 29.2, 29.8, 29.9
  - **Files/paths**: `apps/api/src/modules/rates/{index.ts,CONTRACT.md,README.md}`
  - **Done when**: Exports `RateResolverService` and port.
  - **Complexity**: S
### P1.6 Quoting module (Requirement 8)

- [x] 20.1 `QuoteInput` DTO and eligibility lookup
  - **Description**: DTO validated via `class-validator`: `from`, `to`, `packages[]`, `declaredValue: Money`. Service method `findEligibleCarriers(from.country, to.country)` reads `carrier_service` + `carrier` rows filtered by coverage, returning the set invoked in fanout.
  - **Requirements**: 8.1, 7.1, 23.1
  - **Design refs**: §3.3 (`Quoting_Service`), §2.1 (`carrier_service`)
  - **Files/paths**: `apps/api/src/modules/quoting/dto/quote-input.dto.ts`, `apps/api/src/modules/quoting/services/eligibility.service.ts`
  - **Done when**: Invalid lane returns an empty eligible set; invalid DTO returns 400.
  - **Complexity**: M

- [x] 20.2 `QuotingService.quote` multi-carrier fanout with 5-second timeout
  - **Description**: Fan out to every eligible `ICarrierAdapter.quote` in parallel using `Promise.allSettled`. Enforce a 5-second hard timeout per carrier via `AbortController`. Failed or timed-out carriers are logged and excluded from the response without failing the overall request.
  - **Requirements**: 8.2, 8.3, 8.4, 8.8, 22.1, 24.1
  - **Design refs**: §3.3 (`Quoting_Service`)
  - **Files/paths**: `apps/api/src/modules/quoting/services/quoting.service.ts`, `apps/api/src/modules/quoting/domain/quote-fanout.ts`
  - **Done when**: Load test shows p95 ≤ 5s with 6 eligible carriers; a deliberately hung carrier is excluded without affecting siblings.
  - **Complexity**: L

- [x] 20.3 Effective-rate application on every carrier quote
  - **Description**: For every returned `CarrierQuote`, invoke `RateResolverService.resolveEffectiveRate` to produce `priceCharged = baseRate + margin`. Aggregate into `QuoteOption` rows tied to a parent `Quote`.
  - **Requirements**: 8.5, 9.1
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/quoting/services/quoting.service.ts`, `apps/api/src/modules/quoting/domain/quote-aggregator.ts`
  - **Done when**: Integration test asserts `QuoteOption.priceCharged > carrierQuote.cost` whenever margin > 0.
  - **Complexity**: M

- [x] 20.4 `Quote` + `QuoteOption` persistence with 15-minute expiry
  - **Description**: Prisma models `Quote { id, accountId, userId, createdAt, expiresAt, inputSnapshot jsonb }` and `QuoteOption { id, quoteId, carrierServiceId, priceCharged, estimatedTransitDays, materializedShipmentId? }`. `UNIQUE(materializedShipmentId)` to support Property 13. `expiresAt = createdAt + 15 min` set server-side.
  - **Requirements**: 8.5, 8.6, 8.7, 10.2
  - **Design refs**: §2.1, §3.3
  - **Files/paths**: `apps/api/prisma/migrations/*_quote/`, `apps/api/src/modules/quoting/repositories/quote.repository.ts`
  - **Done when**: Migration applies; querying an expired quote surfaces `expiresAt < now()`.
  - **Complexity**: M

- [x] 20.5 `GET /quotes/:id` and `POST /quotes` controllers
  - **Description**: REST surface gated by `shipment.quote.create`. Response body maps domain to wire with `Money` as decimal strings (Requirement 27.8).
  - **Requirements**: 8.1, 8.5, 5.7, 27.8
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/quoting/controllers/quotes.controller.ts`, `apps/api/src/modules/quoting/dto/quote.response.ts`
  - **Done when**: E2E test hits the endpoints through CSRF guard and permission guard.
  - **Complexity**: M

- [x] 20.6 Quote expiry enforcement helper
  - **Description**: Domain helper `assertNotExpired(quote, now)` throws `QUOTE_EXPIRED` (named error code). Used by the Shipment module at purchase time.
  - **Requirements**: 8.7, 10.2
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/quoting/domain/quote-expiry.ts`
  - **Done when**: Unit test with `FixedClock` exercises both branches.
  - **Complexity**: S

- [ ]* 20.7 Unit tests for `QuotingService` fanout and aggregator
  - **Description**: Mock adapters to simulate success, timeout, error, and empty-result paths. Assert exclusion without overall failure.
  - **Requirements**: 8.2, 8.3, 8.4, 8.6
  - **Design refs**: §1.19, §3.3
  - **Files/paths**: `apps/api/src/modules/quoting/tests/unit/quoting.service.spec.ts`
  - **Done when**: Coverage ≥ 85% on `quoting.service.ts`.
  - **Complexity**: M

- [ ]* 20.8 PBT: quoting determinism for identical inputs + adapter responses
  - **Description**: `fast-check` — freeze adapter responses behind fakes, assert two consecutive `quote(input)` calls on identical DB state and identical fakes produce identical `QuoteOption` sets (modulo created-timestamps). This is a supporting determinism check for Property 3 at the quoting layer. Tag `Feature: yadron-platform, Property 3 (quoting layer)`. ≥ 100 iterations.
  - **Requirements**: 8.5, 9.2
  - **Design refs**: §1.19
  - **Files/paths**: `apps/api/src/modules/quoting/tests/property/quote-determinism.prop.spec.ts`
  - **Done when**: Green with 100 runs.
  - **Complexity**: M

- [ ]* 20.9 Integration tests: real fanout against `yadron-internal` + fake second adapter
  - **Description**: Testcontainers. Two carriers, one throws, one returns 2 options. Response must contain only the successful carrier's options. Verify `expiresAt` is exactly 15 min after `createdAt`.
  - **Requirements**: 8.3, 8.4, 8.6
  - **Design refs**: §1.19
  - **Files/paths**: `apps/api/src/modules/quoting/tests/integration/quoting.int-spec.ts`
  - **Done when**: Suite green.
  - **Complexity**: M

- [x] 20.10 Quoting module `CONTRACT.md`, `README.md`, `index.ts`
  - **Description**: Public surface: `QuotingService`, `Quote`, `QuoteOption`, error codes `QUOTE_EXPIRED`.
  - **Requirements**: 29.2, 29.8, 29.9
  - **Design refs**: §3.2
  - **Files/paths**: `apps/api/src/modules/quoting/{index.ts,CONTRACT.md,README.md}`
  - **Done when**: Public imports succeed only through `index.ts`.
  - **Complexity**: S

### P1.7 Shipments module scaffold (Requirement 10, P1 parts)

> Note: P1 delivers the shipment FSM, the transactional purchase flow with outbox, and compensation against the manual `yadron-internal` carrier. Real FedEx wiring lands in P2.2; real-money enforcement lands in P3.5.

- [x] 21.1 `Shipment` model + FSM definition
  - **Description**: Prisma model `Shipment { id, accountId, quoteOptionId (unique), fromAddress, toAddress, status, carrierCode, carrierServiceId, trackingNumber?, carrierReference?, labelStorageKey?, createdAt, updatedAt }`. Enum `ShipmentStatus { DRAFT, QUOTED, PURCHASED, IN_TRANSIT, DELIVERED, EXCEPTION, CANCELLED }`. FSM helper `assertTransition(from, to)` rejects invalid transitions.
  - **Requirements**: 10.1, 10.2
  - **Design refs**: §2.1, §3.3
  - **Files/paths**: `apps/api/prisma/migrations/*_shipment/`, `apps/api/src/modules/shipments/domain/shipment-fsm.ts`, `apps/api/src/modules/shipments/domain/shipment.ts`
  - **Done when**: `assertTransition(PURCHASED, DRAFT)` throws; `UNIQUE(quoteOptionId)` migration applies.
  - **Complexity**: L

- [x] 21.2 `Label` model
  - **Description**: Prisma model `Label { id, shipmentId (unique), carrierReference, trackingNumber, storageKey?, createdAt }`.
  - **Requirements**: 10.4, 14.6 (baseline)
  - **Design refs**: §2.1
  - **Files/paths**: `apps/api/prisma/migrations/*_label/`, `apps/api/src/modules/shipments/repositories/label.repository.ts`
  - **Done when**: Migration applies; relation wired.
  - **Complexity**: S

- [x] 21.3 `ShipmentService.purchaseLabel` — transactional flow with outbox
  - **Description**: Inside a single Prisma `$transaction`: (a) lock `QuoteOption` FOR UPDATE, assert not expired (call `assertNotExpired`) and not materialized; (b) call `BalanceService.debitInTx(tx, { idempotencyKey: 'label-<quoteOptionId>', ... })` (P1 uses a stub that always succeeds while P3 replaces it with the real balance); (c) insert `Shipment` in status `PURCHASED` (from `QUOTED`); (d) set `QuoteOption.materializedShipmentId = shipment.id`; (e) `OutboxPublisher.insert(tx, { topic: 'shipment.requested_label', payload: { shipmentId }, accountId })`; (f) audit entry `shipment.label.purchase`.
  - **Requirements**: 10.2, 10.3, 10.7, 22.2, 17.1
  - **Design refs**: §3.3, §3.5
  - **Files/paths**: `apps/api/src/modules/shipments/services/shipment.service.ts`, `apps/api/src/modules/shipments/services/purchase-label.usecase.ts`
  - **Done when**: Integration test shows the transaction either fully commits or fully rolls back; double-purchase against same `QuoteOption` fails with a deterministic error.
  - **Complexity**: XL

- [x] 21.4 `BalanceService` P1 stub
  - **Description**: Thin stub implementing `debitInTx(tx, { accountId, amount, idempotencyKey, relatedId })` returning success without persisting movements. Replaced in P3.1 by the full implementation. Kept behind the same interface so P1 shipment purchase works end-to-end against the manual carrier.
  - **Requirements**: 10.2 (scaffold), 29.2 (interface stability)
  - **Design refs**: §3.3, §7 Phase 1
  - **Files/paths**: `apps/api/src/modules/balance/services/balance.service.stub.ts`, `apps/api/src/modules/balance/domain/balance.port.ts`
  - **Done when**: API boots with stub in P1; swapping to real service in P3 requires no caller changes.
  - **Complexity**: S

- [x] 21.5 Outbox handler for `shipment.requested_label` (manual carrier path)
  - **Description**: BullMQ consumer drained from the `outbox` queue. Resolves the carrier via `CarrierRegistry`, calls `adapter.purchaseLabel(input)`. For `yadron-internal` (manual carrier), the adapter enqueues into `IManualLabelQueue` and returns a placeholder label. Persist `Shipment.trackingNumber`, `carrierReference`, `labelStorageKey`, transition `PURCHASED → IN_TRANSIT` when the adapter reports success.
  - **Requirements**: 10.4, 7.4
  - **Design refs**: §3.3, §3.5
  - **Files/paths**: `apps/api/src/modules/shipments/workers/purchase-label.processor.ts`
  - **Done when**: Integration test with manual carrier produces a `Shipment` with tracking `MANUAL-<id>`.
  - **Complexity**: L

- [x] 21.6 Compensation path on permanent carrier failure
  - **Description**: When `adapter.purchaseLabel` raises a permanent `CarrierError`, run the compensating transaction: `BalanceService.credit` with idempotency key `label-<quoteOptionId>:compensate`, transition shipment to `EXCEPTION`, set failure context, emit `shipment.exception` outbox event for notification.
  - **Requirements**: 10.5, 10.4, 24.3
  - **Design refs**: §3.3, §3.5
  - **Files/paths**: `apps/api/src/modules/shipments/services/purchase-label-compensation.ts`
  - **Done when**: Integration test with a deliberately failing adapter leaves the shipment in `EXCEPTION` and balance untouched end-to-end.
  - **Complexity**: L

- [x] 21.7 `ShipmentService.cancel`
  - **Description**: `cancel(shipmentId)` invokes `adapter.cancelLabel` when supported (`capabilities.cancelLabel === true`) and transitions shipment to `CANCELLED`. Audit entry `shipment.label.cancel`.
  - **Requirements**: 10.6, 17.1
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/shipments/services/cancel-label.usecase.ts`, `apps/api/src/modules/shipments/controllers/shipments.controller.ts`
  - **Done when**: Integration test cancels a manual shipment and transitions status.
  - **Complexity**: M

- [x] 21.8 Shipments controllers (`POST /shipments`, `GET /shipments/:id`, `POST /shipments/:id/cancel`)
  - **Description**: REST surface, each handler decorated with `@RequirePermission('shipment.label.purchase' | 'shipment.label.read' | 'shipment.label.cancel')`. `TenantScopedRepository`-backed reads.
  - **Requirements**: 10.2, 10.6, 5.7, 5.9
  - **Design refs**: §3.3, §3.4
  - **Files/paths**: `apps/api/src/modules/shipments/controllers/shipments.controller.ts`, `apps/api/src/modules/shipments/dto/*.ts`
  - **Done when**: E2E purchase against `yadron-internal` end-to-end from quote to `IN_TRANSIT`.
  - **Complexity**: L

- [ ]* 21.9 PBT: quote option single materialization (Property 13)
  - **Description**: `fast-check` — for any `QuoteOption`, concurrent `purchaseLabel` invocations MUST produce at most one `Shipment` with that `quoteOptionId` (the unique index in 20.4 enforces this). Generate two concurrent transactions against the same option; assert exactly one commits and the other fails deterministically. Tag `Feature: yadron-platform, Property 13`. ≥ 100 iterations, Testcontainers-backed.
  - **Requirements**: 8.7, 10.2
  - **Design refs**: §1.19
  - **Files/paths**: `apps/api/src/modules/shipments/tests/property/quote-option-single-materialization.prop.spec.ts`
  - **Done when**: Green with 100 runs.
  - **Complexity**: L

- [ ]* 21.10 Integration tests: purchase rollback, compensation, cancellation
  - **Requirements**: 10.2, 10.3, 10.5, 10.6
  - **Design refs**: §1.19
  - **Files/paths**: `apps/api/src/modules/shipments/tests/integration/shipment-flow.int-spec.ts`
  - **Done when**: Suite green.
  - **Complexity**: M

- [x] 21.11 Shipments module `CONTRACT.md`, `README.md`, `index.ts`
  - **Requirements**: 29.2, 29.8, 29.9
  - **Files/paths**: `apps/api/src/modules/shipments/{index.ts,CONTRACT.md,README.md}`
  - **Done when**: Public surface exports `ShipmentService`, FSM, events.
  - **Complexity**: S

### P1.8 Permissions module — full implementation (Requirement 5 expanded)

> Note: Section P0.9 delivered the resolver skeleton, catalog, Redis cache, `PermissionGuard`, and `TenantScopedRepository`. This section delivers the admin-facing endpoints, role management, per-user overrides, and the remaining PBTs.

- [x] 22.1 Role CRUD endpoints
  - **Description**: `POST /admin/roles`, `GET /admin/roles`, `GET /admin/roles/:id`, `PATCH /admin/roles/:id`, `DELETE /admin/roles/:id`. Guarded by `backoffice.roles.edit`. Audit every change. Delete blocked when role is still referenced by users (return 409).
  - **Requirements**: 5.1, 5.2, 20.1, 17.1
  - **Design refs**: §3.4, §6.10 (Admin Roles UI)
  - **Files/paths**: `apps/api/src/modules/permissions/controllers/roles.controller.ts`, `apps/api/src/modules/permissions/services/role.service.ts`
  - **Done when**: E2E CRUD green; unauthorized caller receives 403.
  - **Complexity**: L

- [x] 22.2 Role-permission assignment endpoints
  - **Description**: `PUT /admin/roles/:id/permissions` accepts a permission-code array. Server validates every code is in the catalog, otherwise rejects with 400. Bumps `permVersion` for every user carrying the role in the same transaction.
  - **Requirements**: 5.6, 20.1, 17.1
  - **Design refs**: §3.4
  - **Files/paths**: `apps/api/src/modules/permissions/controllers/role-permissions.controller.ts`, `apps/api/src/modules/permissions/services/role-permissions.service.ts`
  - **Done when**: Integration test confirms `permVersion` bump in a single transaction.
  - **Complexity**: L

- [x] 22.3 User-role assignment endpoints
  - **Description**: `POST /admin/users/:id/roles`, `DELETE /admin/users/:id/roles/:roleId`. Guarded by `backoffice.roles.edit`. Bumps user's `permVersion` in the same transaction and invalidates Redis cache keys by version bump.
  - **Requirements**: 5.6, 20.1
  - **Design refs**: §3.4
  - **Files/paths**: `apps/api/src/modules/permissions/controllers/user-roles.controller.ts`
  - **Done when**: Revoking a role takes effect on next request.
  - **Complexity**: M

- [x] 22.4 Per-user permission override endpoints (`UserPermission`)
  - **Description**: `PUT /admin/users/:id/permissions/:code` with body `{ effect, scope?, expiresAt? }`; `DELETE` removes the override. Guarded by `permission.override.edit` (a dangerous permission marked `isDangerous`). Audits before/after.
  - **Requirements**: 5.3.2, 5.3.3, 20.2, 20.4, 17.1
  - **Design refs**: §2.4, §3.4, §6.10
  - **Files/paths**: `apps/api/src/modules/permissions/controllers/user-permissions.controller.ts`, `apps/api/src/modules/permissions/services/user-permissions.service.ts`
  - **Done when**: Creating a DENY override makes the next request fail authorization.
  - **Complexity**: L

- [x] 22.5 Effective-permission preview endpoint
  - **Description**: `GET /admin/users/:id/effective-permissions` returns the full resolved map (code → decision) for the user. Used by the Admin Roles UI to preview role edits.
  - **Requirements**: 20.3, 5.3, 5.4
  - **Design refs**: §3.4, §6.10
  - **Files/paths**: `apps/api/src/modules/permissions/controllers/effective-permissions.controller.ts`
  - **Done when**: Response matches resolver output for every catalog code.
  - **Complexity**: M

- [ ]* 22.6 Additional PBTs — cache hit/miss invariance (supporting Property 1)
  - **Description**: `fast-check` — for the same inputs, the resolver returns the same decision whether the Redis cache is warm or cold. Tag `Feature: yadron-platform, Property 1 (cache invariance)`. ≥ 100 iterations.
  - **Requirements**: 5.3, 5.4, 5.11
  - **Design refs**: §1.19
  - **Files/paths**: `apps/api/src/modules/permissions/tests/property/cache-invariance.prop.spec.ts`
  - **Done when**: Green with 100 runs.
  - **Complexity**: M

- [ ]* 22.7 Integration tests for admin roles CRUD + per-user overrides
  - **Requirements**: 5.1, 5.2, 5.3.2, 5.3.3, 20.1, 20.2, 20.4
  - **Files/paths**: `apps/api/src/modules/permissions/tests/integration/roles.int-spec.ts`, `apps/api/src/modules/permissions/tests/integration/user-overrides.int-spec.ts`
  - **Done when**: Suites green.
  - **Complexity**: M

### P1.9 Frontend bootstrap (apps/web) — Phase 1 expansion

- [x] 23.1 Global error handler for `ApiError` envelope
  - **Description**: App-level fetch wrapper maps `{ok:false, error:{code, message}}` to a typed `ApiClientError`. Surface a toast with a localized message and at least one next-action affordance (Requirement 39.1).
  - **Requirements**: 39.1, 27.3
  - **Design refs**: §1.17, §4.3
  - **Files/paths**: `apps/web/src/lib/api-client/error-handler.ts`, `apps/web/src/lib/api-client/client.ts`
  - **Done when**: Unit test maps every documented `ErrorCode` to a localized message.
  - **Complexity**: M

- [x] 23.2 Session store integration with `permVersion` refresh
  - **Description**: Interceptor that, on HTTP 401 with `code: AUTH_PERM_VERSION_STALE`, transparently calls `/auth/refresh` then replays the original request. Drops to login if refresh also fails.
  - **Requirements**: 1.6, 5.6, 5.7
  - **Design refs**: §1.7, §3.4
  - **Files/paths**: `apps/web/src/lib/api-client/perm-version-interceptor.ts`
  - **Done when**: Manual `permVersion` bump in DB forces one refresh cycle then continues.
  - **Complexity**: M

- [x] 23.3 Permission-aware route guard (`beforeEach`)
  - **Description**: Global navigation guard reads `to.meta.permission?: PermissionCode`. If set and permissions store says `!can(code)`, redirect to `/403`.
  - **Requirements**: 5.7, 39.1
  - **Design refs**: §3.4
  - **Files/paths**: `apps/web/src/router/guards.ts`
  - **Done when**: Visiting a gated route without permission redirects to `/403`.
  - **Complexity**: S

- [x] 23.4 `403`, `404`, `500` views
  - **Description**: Full-page error states reusing `EmptyState`. Each offers a next action.
  - **Requirements**: 39.1, 39.2
  - **Design refs**: §6.10
  - **Files/paths**: `apps/web/src/features/errors/views/{Forbidden,NotFound,ServerError}.vue`
  - **Done when**: Each page passes axe and offers a primary button.
  - **Complexity**: S

### P1.10 Design system — token tasks broken out and component wiring

> Note: P0.11 created the initial token bundle (task 11.1) plus the 28 MVP components (11.7–11.34). This section splits the tokens into per-file tasks for fine-grained ownership, adds the Reka-UI primitive wrappers referenced by the P0 components, and ensures Storybook remains green after all components are wired.

- [x] 24.1 Token file: `packages/ui/src/tokens/color.ts`
  - **Description**: Primitive color ramps (`primary.50` → `primary.900`, `neutral.0` → `neutral.1000`, `success|warning|error|info.*`). Persimmon `#F25A1C` = `primary-500`. Emit CSS custom properties for both `:root` and `[data-theme="dark"]`.
  - **Requirements**: 30.1, 30.4, 30.5
  - **Design refs**: §6.2, §6.3
  - **Files/paths**: `packages/ui/src/tokens/color.ts`
  - **Done when**: Vitest snapshot lists every ramp; contrast tests assert AA on text/background pairs.
  - **Complexity**: M

- [x] 24.2 Token file: `packages/ui/src/tokens/typography.ts`
  - **Description**: Modular scale at 1.25 ratio. Inter as display/UI; JetBrains Mono as data/tracking-number font. Line-height table. Emit CSS vars.
  - **Requirements**: 30.1, 30.6
  - **Design refs**: §6.3
  - **Files/paths**: `packages/ui/src/tokens/typography.ts`
  - **Done when**: Storybook typography story renders every size.
  - **Complexity**: S

- [x] 24.3 Token file: `packages/ui/src/tokens/spacing.ts`
  - **Description**: 4px baseline grid (`space-0` = 0, `space-1` = 4px, …, `space-24` = 96px). Exported as `--space-<n>` CSS vars.
  - **Requirements**: 30.1, 30.2
  - **Design refs**: §6.4
  - **Files/paths**: `packages/ui/src/tokens/spacing.ts`
  - **Done when**: Test renders each step.
  - **Complexity**: S

- [x] 24.4 Token file: `packages/ui/src/tokens/radius.ts`
  - **Description**: `radius-none|sm|md|lg|xl|pill`. Default for buttons `radius-md` = 8px.
  - **Requirements**: 30.1
  - **Design refs**: §6.5
  - **Files/paths**: `packages/ui/src/tokens/radius.ts`
  - **Done when**: Storybook story covers each token.
  - **Complexity**: S

- [x] 24.5 Token file: `packages/ui/src/tokens/shadow.ts`
  - **Description**: Elevation tokens `elevation-0` through `elevation-4`. Layered `box-shadow` composition.
  - **Requirements**: 30.1, 30.4
  - **Design refs**: §6.5
  - **Files/paths**: `packages/ui/src/tokens/shadow.ts`
  - **Done when**: Dark-mode equivalents emitted under `[data-theme="dark"]`.
  - **Complexity**: S

- [x] 24.6 Token file: `packages/ui/src/tokens/motion.ts`
  - **Description**: Duration and easing tokens (`motion-duration-fast|base|slow`, `motion-ease-standard|emphasized`). Honor `prefers-reduced-motion: reduce`.
  - **Requirements**: 30.1, 26.5
  - **Design refs**: §6.5
  - **Files/paths**: `packages/ui/src/tokens/motion.ts`
  - **Done when**: Unit test verifies tokens collapse to 0ms under reduced-motion.
  - **Complexity**: S

- [x] 24.7 Token barrel: `packages/ui/src/tokens/index.ts`
  - **Description**: Re-exports all token layers and provides a `getToken(name)` helper for runtime inspection.
  - **Requirements**: 30.1, 29.2
  - **Design refs**: §6.2
  - **Files/paths**: `packages/ui/src/tokens/index.ts`
  - **Done when**: `import { tokens } from '@yadron/ui/tokens'` resolves.
  - **Complexity**: S

- [x] 24.8 Reka-UI primitive wrappers for Select, Dialog, Popover, Tabs, Tooltip, Switch, Checkbox, Radio, DropdownMenu
  - **Description**: Thin wrappers under `packages/ui/src/primitives/<name>.ts` that re-export Reka-UI parts and pin a Yadron-controlled API surface. The MVP components from P0.11 consume these wrappers rather than Reka-UI directly, so a future replacement is a refactor of `primitives/*` only.
  - **Requirements**: 31.4
  - **Design refs**: §6.9
  - **Files/paths**: `packages/ui/src/primitives/select.ts`, `dialog.ts`, `popover.ts`, `tabs.ts`, `tooltip.ts`, `switch.ts`, `checkbox.ts`, `radio.ts`, `dropdown-menu.ts`
  - **Done when**: Storybook stories of matching components still render after the switch.
  - **Complexity**: M

- [x] 24.9 Storybook-aggregator task: run `axe-core` across every story
  - **Description**: Playwright or Storybook's test-runner sweeping every MVP component story and asserting no axe-core violations of Impact = serious/critical.
  - **Requirements**: 26.1, 26.2, 26.4, 26.7, 31.1
  - **Design refs**: §6.7, §8.1 (`testing-standards.md`)
  - **Files/paths**: `packages/ui/tests/a11y/storybook-sweep.spec.ts`
  - **Done when**: CI job green.
  - **Complexity**: M

### P1.11 Frontend feature slices for MVP screens

- [~] 25.1 Onboarding feature slice (5-step stepper)
  - **Description**: Feature slice under `apps/web/src/features/onboarding/`. Steps: (1) datos de la empresa, (2) país y moneda por defecto, (3) zona horaria (prefilled from `Intl.DateTimeFormat().resolvedOptions().timeZone`), (4) primera dirección (remitente), (5) "Primera cotización en 2 minutos" landing. Non-interactive `Stepper`. 560px centered card on `AuthLayout`.
  - **Requirements**: 21.1, 21.2, 21.3, 21.4, 32.1
  - **Design refs**: §6.10 (Onboarding)
  - **Files/paths**: `apps/web/src/features/onboarding/views/OnboardingView.vue`, `apps/web/src/features/onboarding/steps/{Step1,Step2,Step3,Step4,Step5}.vue`, `apps/web/src/features/onboarding/stores/onboarding.ts`
  - **Done when**: Playwright walks through five steps and lands on the demo quote form.
  - **Complexity**: L

- [~] 25.2 Quoting feature slice (form + results)
  - **Description**: Feature slice under `apps/web/src/features/quoting/`. Persistent form at the top. Results below as `QuoteCard` items, one per carrier. "Más económico" green badge on cheapest, "Más rápido" green badge on fastest (transit-day tiebreak). Skeleton rows during fanout (5s cap). Empty result ships a next-action CTA (Requirement 39.3).
  - **Requirements**: 8.1, 8.5, 8.8, 22.1, 32.2, 32.3, 39.3
  - **Design refs**: §6.10 (Quoting)
  - **Files/paths**: `apps/web/src/features/quoting/views/QuotingView.vue`, `apps/web/src/features/quoting/components/{QuoteCard,QuoteForm,QuoteEmptyState}.vue`, `apps/web/src/features/quoting/stores/quoting.ts`
  - **Done when**: E2E quote-and-select ≤ 3 clicks to reach the purchase confirmation view.
  - **Complexity**: XL

- [~] 25.3 Label Purchase Confirmation view
  - **Description**: Full-page two-column layout under `apps/web/src/features/shipments/views/PurchaseConfirmationView.vue`. Left column: shipment summary (remitente, destinatario, paquete). Right column: cost breakdown (`CarrierRateCard`, margen, total) + "Confirmar y contratar" CTA. When total > MXN 5,000, require typed acknowledgement ("Confirmo el monto") to enable the button.
  - **Requirements**: 32.5, 32.6, 10.7
  - **Design refs**: §6.10 (Label Purchase Confirmation)
  - **Files/paths**: `apps/web/src/features/shipments/views/PurchaseConfirmationView.vue`, `apps/web/src/features/shipments/components/{ShipmentSummary,CostBreakdown}.vue`
  - **Done when**: E2E blocks submit with disabled button until typed acknowledgement.
  - **Complexity**: L

- [~] 25.4 Dashboard dual-mode feature slice
  - **Description**: Feature slice at `apps/web/src/features/dashboard/`. Reads `shipmentCountLast30d`. If < threshold (default 10), render `LowVolumeDashboard.vue` with "Bienvenido" empty-state + top-5 recent shipments. If ≥ threshold, render `HighVolumeDashboard.vue` with 4 KPI cards (`shipmentsTotal`, `inTransit`, `delivered`, `monthlyCost`) above a virtualized `DataGrid` (uses 11.14). Threshold is server-configurable.
  - **Requirements**: 18.1, 18.2, 18.3, 22.3, 22.4
  - **Design refs**: §6.10 (Dashboard)
  - **Files/paths**: `apps/web/src/features/dashboard/views/DashboardView.vue`, `apps/web/src/features/dashboard/components/{LowVolumeDashboard,HighVolumeDashboard,KpiCard,ShipmentsGrid}.vue`, `apps/web/src/features/dashboard/stores/dashboard.ts`
  - **Done when**: Storybook shows both modes; E2E with seeded counts confirms the switch.
  - **Complexity**: XL

- [~] 25.5 Backoffice rate management feature slice
  - **Description**: Two-pane layout under `apps/web/src/features/backoffice-rates/`. Left pane: hierarchy tree of rate cards grouped by carrier → service. Right pane: `DataGrid` of `CarrierRateRow` with inline editing (double-click to edit). Three override tabs above: "Tarifa base", "Overrides por cuenta", "Overrides por usuario/grupo". Overlapping validity warning surfaced inline.
  - **Requirements**: 15.1, 15.2, 15.3, 15.4, 15.7, 32.8
  - **Design refs**: §6.10 (Backoffice Rate Management)
  - **Files/paths**: `apps/web/src/features/backoffice-rates/views/RatesView.vue`, `apps/web/src/features/backoffice-rates/components/{RateCardTree,RateRowGrid,OverrideTabs}.vue`, `apps/web/src/features/backoffice-rates/stores/rates.ts`
  - **Done when**: Playwright edits a rate inline and sees the audit entry in the viewer.
  - **Complexity**: XL

- [~] 25.6 Admin Roles UI feature slice
  - **Description**: Feature slice at `apps/web/src/features/admin-roles/`. Primary affordance: Roles CRUD with permission checklist grouped by `Permission.category`. Advanced panel (separate tab): per-user override matrix keyed by user. Dangerous-permission confirmation dialog (`AlertDialog`) when granting `permission.isDangerous = true`.
  - **Requirements**: 20.1, 20.2, 20.3, 20.4
  - **Design refs**: §6.10 (Admin Roles UI)
  - **Files/paths**: `apps/web/src/features/admin-roles/views/RolesView.vue`, `apps/web/src/features/admin-roles/components/{RoleList,RoleEditor,AdvancedOverridesPanel,DangerousPermissionDialog}.vue`
  - **Done when**: Granting a dangerous permission requires an explicit confirmation click.
  - **Complexity**: L

- [~] 25.7 Account hierarchy management UI
  - **Description**: Feature slice at `apps/web/src/features/accounts-hierarchy/`. Tree view with actions to create child, move subtree, rename, configure settings. Breadcrumb account switcher in `AppLayout` header that honors `HIERARCHY_SOFT_DEPTH_WARNING` with an inline, non-blocking warning banner.
  - **Requirements**: 2.3, 2.4, 2.5, 2.10, 38.1
  - **Design refs**: §6.10
  - **Files/paths**: `apps/web/src/features/accounts-hierarchy/views/HierarchyView.vue`, `apps/web/src/features/accounts-hierarchy/components/{TreeNode,AccountSwitcher,MoveAccountDialog,SettingsForm}.vue`
  - **Done when**: E2E creates a child account at depth 7 and sees the soft warning but still completes creation.
  - **Complexity**: L

### P1.12 Phase 1 E2E tests (Playwright smoke)

- [~] 26.1 Playwright project scaffold
  - **Description**: `apps/web/playwright.config.ts` with `webServer` starting the API + web dev servers against a Testcontainers-backed PG + Redis. CI job runs headless.
  - **Requirements**: 29.1
  - **Design refs**: §1.19
  - **Files/paths**: `apps/web/playwright.config.ts`, `apps/web/tests/e2e/fixtures/app.ts`, `.github/workflows/e2e.yml`
  - **Done when**: A trivial smoke test launches and passes in CI.
  - **Complexity**: M

- [~] 26.2 Smoke: login
  - **Requirements**: 1.1, 1.4
  - **Files/paths**: `apps/web/tests/e2e/login.spec.ts`
  - **Done when**: Test registers, verifies via email-capture fake, logs in, lands on onboarding.
  - **Complexity**: S

- [~] 26.3 Smoke: quote
  - **Requirements**: 8.1, 8.5, 8.8, 32.2, 32.3
  - **Files/paths**: `apps/web/tests/e2e/quote.spec.ts`
  - **Done when**: Test submits a valid quote form and sees ≥ 1 `QuoteCard` within 5s.
  - **Complexity**: M

- [~] 26.4 Smoke: create sub-account
  - **Requirements**: 2.1, 2.2, 4.6
  - **Files/paths**: `apps/web/tests/e2e/create-sub-account.spec.ts`
  - **Done when**: Sub-account appears in the tree and in the account switcher.
  - **Complexity**: M

- [~] 26.5 Smoke: edit rate card
  - **Requirements**: 15.1, 15.4, 15.5
  - **Files/paths**: `apps/web/tests/e2e/edit-rate-card.spec.ts`
  - **Done when**: Inline edit persists and an audit entry is queryable via the test API.
  - **Complexity**: M

- [~] 26.6 Smoke: admin role edit
  - **Requirements**: 20.1, 20.3
  - **Files/paths**: `apps/web/tests/e2e/admin-role-edit.spec.ts`
  - **Done when**: Editing a role's permissions updates the effective-permission preview.
  - **Complexity**: M

### P1.13 Phase-1 Kiro artifacts

- [x] 27.1 Steering `observability-standards.md`
  - **Description**: Logging keys, trace propagation via W3C traceparent, error-capture pattern, dashboards to look at.
  - **Requirements**: 33.1, 25.*
  - **Design refs**: §1.16, §8.1
  - **Files/paths**: `.kiro/steering/observability-standards.md`
  - **Done when**: Referenced by `error-handling-playbook.md`.
  - **Complexity**: S

- [x] 27.2 Steering `error-handling-playbook.md`
  - **Description**: Taxonomy: `DomainError`, `CarrierError`, infrastructure errors. Mapping to `ApiError.code`. Compensation-pattern rules for outbox side-effects.
  - **Requirements**: 33.1, 39.1, 27.3
  - **Design refs**: §1.17, §3.5
  - **Files/paths**: `.kiro/steering/error-handling-playbook.md`
  - **Done when**: Includes a code-example per error class.
  - **Complexity**: M

- [x] 27.3 Skill `permission-system-implementation.md`
  - **Requirements**: 34.1, 34.2
  - **Design refs**: §1.9, §2.4, §3.4, §8.2
  - **Files/paths**: `.kiro/skills/permission-system-implementation.md`
  - **Done when**: Declares trigger keywords `permission`, `role`, `dataScope`, `@RequirePermission`, `permVersion`.
  - **Complexity**: M

- [x] 27.4 Skill `account-hierarchy-logic.md`
  - **Requirements**: 34.1, 34.2
  - **Design refs**: §2.1, §3.2, §8.2
  - **Files/paths**: `.kiro/skills/account-hierarchy-logic.md`
  - **Done when**: Trigger keywords: `ltree`, `ancestor`, `subtree`, `path`, `sub-cuenta`.
  - **Complexity**: S

- [x] 27.5 Skill `carrier-rate-calculation.md`
  - **Requirements**: 34.1, 34.2
  - **Design refs**: §3.3, §8.2
  - **Files/paths**: `.kiro/skills/carrier-rate-calculation.md`
  - **Done when**: Documents resolver order, margin policies, cache invalidation.
  - **Complexity**: M

- [x] 27.6 Skill `onboarding-and-auth-flows.md`
  - **Requirements**: 34.1, 34.2
  - **Design refs**: §1.7, §6.10
  - **Files/paths**: `.kiro/skills/onboarding-and-auth-flows.md`
  - **Done when**: Trigger keywords: `login`, `register`, `onboarding`, `MFA`, `refresh`.
  - **Complexity**: S

- [x] 27.7 Skill `design-system-usage.md`
  - **Requirements**: 34.1, 34.2
  - **Design refs**: §6, §8.2
  - **Files/paths**: `.kiro/skills/design-system-usage.md`
  - **Done when**: Lists every MVP component with prop highlights.
  - **Complexity**: S

- [x] 27.8 Skill `db-migration-workflow.md`
  - **Requirements**: 34.1, 34.2
  - **Design refs**: §1.4, §8.2
  - **Files/paths**: `.kiro/skills/db-migration-workflow.md`
  - **Done when**: Trigger keywords: `migration`, `prisma`, `schema`, `ltree`.
  - **Complexity**: S

- [x] 27.9 Skill `pbt-testing-patterns.md`
  - **Requirements**: 34.1, 34.2
  - **Design refs**: §1.19, §8.2
  - **Files/paths**: `.kiro/skills/pbt-testing-patterns.md`
  - **Done when**: Demonstrates `fast-check` arbitraries and tagging convention.
  - **Complexity**: S

- [x] 27.10 Power `openapi-client-regenerator` (full)
  - **Description**: Upgrade P0.13's scaffold to a functional MCP tool that regenerates `packages/contracts/src/client/*` from a live `/api/v1/openapi.json`.
  - **Requirements**: 35.1, 29.1
  - **Design refs**: §8.3
  - **Files/paths**: `.kiro/powers/openapi-client-regenerator/POWER.md`, `.kiro/powers/openapi-client-regenerator/mcp.json`
  - **Done when**: Power invoked from the agent regenerates the client and CI remains green.
  - **Complexity**: M

- [x] 27.11 Power scaffold `postgres-performance-advisor`
  - **Description**: Scaffold only. Future MCP server that runs `EXPLAIN (ANALYZE, BUFFERS)` and surfaces suggestions.
  - **Requirements**: 35.1
  - **Design refs**: §8.3
  - **Files/paths**: `.kiro/powers/postgres-performance-advisor/POWER.md`, `.kiro/powers/postgres-performance-advisor/mcp.json`
  - **Done when**: POWER.md present and registered.
  - **Complexity**: S

- [x] 27.12 Hook `missing-index-on-foreign-key`
  - **Description**: fileEdited on `apps/api/prisma/schema.prisma` → askAgent to verify that every `@relation` FK has a matching `@@index`.
  - **Requirements**: 36.2
  - **Design refs**: §8.4
  - **Files/paths**: `.kiro/hooks/missing-index-on-foreign-key.kiro.hook`
  - **Done when**: Adding an FK without index triggers askAgent.
  - **Complexity**: S

- [x] 27.13 Hook `openapi-contract-sync`
  - **Description**: fileEdited on `apps/api/src/**/controllers/*.ts` or DTOs → runCommand `pnpm generate:contracts --check`. Fails when drift detected.
  - **Requirements**: 36.2, 29.1
  - **Design refs**: §8.4
  - **Files/paths**: `.kiro/hooks/openapi-contract-sync.kiro.hook`
  - **Done when**: Editing a DTO without regenerating fails the hook.
  - **Complexity**: S

- [x] 27.14 Hook `i18n-key-extraction`
  - **Description**: fileEdited on `apps/web/**/*.vue` → runCommand `pnpm -C apps/web i18n:extract --check`. Fails on new untranslated keys.
  - **Requirements**: 36.2, 27.2
  - **Design refs**: §8.4
  - **Files/paths**: `.kiro/hooks/i18n-key-extraction.kiro.hook`
  - **Done when**: Adding a hardcoded string fires the hook.
  - **Complexity**: S

- [x] 27.15 Hook `test-coverage-reminder`
  - **Description**: fileEdited on `apps/**/*.ts|*.vue` not matching `**/tests/**` → askAgent to ask whether a matching test file was added or updated.
  - **Requirements**: 36.2
  - **Design refs**: §8.4
  - **Files/paths**: `.kiro/hooks/test-coverage-reminder.kiro.hook`
  - **Done when**: Editing a service without a corresponding test triggers askAgent.
  - **Complexity**: S

- [x] 27.16 Hook `commit-message-lint`
  - **Description**: preToolUse on `write` tools for `.git/COMMIT_EDITMSG` → runCommand `pnpm exec commitlint --edit`.
  - **Requirements**: 36.2, 29.7
  - **Design refs**: §8.4
  - **Files/paths**: `.kiro/hooks/commit-message-lint.kiro.hook`
  - **Done when**: Non-conforming commit fails locally.
  - **Complexity**: S

### P1.14 Phase 1 checkpoint

- [~] 28.1 Phase 1 checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise. Verify the acceptance gate from design §7 Phase 1: a solo user can register, onboard, create sub-accounts, run a multi-carrier quote (manual-only adapters) in under 5 seconds, purchase a label in ≤ 3 clicks against the `yadron-internal` carrier, see a dashboard that correctly switches modes across the threshold, and the backoffice operator can edit rates inline with audit traceability.
  - **Complexity**: S

---

## Phase 2 — First real carrier + tracking

> Goal (design §7 Phase 2): FedEx adapter live end-to-end, live tracking via webhook/polling, WebSocket push, graceful carrier degradation in quoting. Requirements P2: 10 (live FedEx), 11, 24. New Skill, Powers, and Hook per requirement 34.3, 35.2, 36.3.

### P2.1 FedEx adapter

- [~] 29.1 FedEx adapter scaffold under `modules/carriers/adapters/fedex/`
  - **Description**: Directory layout with `index.ts`, `fedex.adapter.ts`, `fedex.mapper.ts`, `fedex.client.ts`, `errors.ts`, `fixtures/` and `tests/`. Adapter extends `ApiCarrierAdapter`. Registers on boot with `carrierCode = 'fedex'`.
  - **Requirements**: 7.1, 7.2, 7.3, 29.1
  - **Design refs**: §3.3, §4.2
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/fedex/index.ts`, `apps/api/src/modules/carriers/adapters/fedex/fedex.adapter.ts`, `apps/api/src/modules/carriers/adapters/fedex/CONTRACT.md`, `apps/api/src/modules/carriers/adapters/fedex/README.md`
  - **Done when**: Skeleton compiles; `CarrierRegistry` rejects a second registration of `fedex`.
  - **Complexity**: M

- [~] 29.2 FedEx sandbox OAuth credentials and HTTP client
  - **Description**: Load `FEDEX_CLIENT_ID`, `FEDEX_CLIENT_SECRET`, `FEDEX_ACCOUNT_NUMBER`, `FEDEX_BASE_URL` via `ConfigService`. Implement OAuth-2 `client_credentials` token fetch with refresh and cache. Wrap `undici` (5.4) for HTTP. Circuit breaker per host.
  - **Requirements**: 23.6, 24.1
  - **Design refs**: §1.20, §3.3
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/fedex/fedex.client.ts`, `apps/api/src/modules/carriers/adapters/fedex/auth.ts`
  - **Done when**: Sandbox returns `access_token`; cache prevents double-fetch.
  - **Complexity**: L

- [~] 29.3 FedEx `quote` implementation
  - **Description**: Implement `quote(input)` returning an array of `CarrierQuote`. Enforce `estimatedTransitDays.min ≤ max`. Map empty → `[]` (not error). Respect the 5s hard timeout from `QuotingService`.
  - **Requirements**: 7.6, 7.8, 8.2, 8.3
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/fedex/fedex.adapter.ts`, `apps/api/src/modules/carriers/adapters/fedex/operations/quote.ts`
  - **Done when**: Integration test against FedEx sandbox returns a quote.
  - **Complexity**: L

- [~] 29.4 FedEx `purchaseLabel` implementation
  - **Description**: Call FedEx Ship API. Persist returned `carrierReference`, `trackingNumber`, label PDF (bytes). Return `CarrierLabel`.
  - **Requirements**: 10.4
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/fedex/operations/purchase-label.ts`
  - **Done when**: Integration test purchases a label against sandbox and retrieves the PDF.
  - **Complexity**: L

- [~] 29.5 FedEx `cancelLabel` implementation
  - **Requirements**: 10.6
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/fedex/operations/cancel-label.ts`
  - **Done when**: Integration test cancels a sandbox label and verifies status via FedEx.
  - **Complexity**: M

- [~] 29.6 FedEx `fetchTracking` implementation
  - **Requirements**: 11.1, 11.3, 11.6
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/fedex/operations/fetch-tracking.ts`
  - **Done when**: Sandbox tracking returns at least one event and the canonical mapper normalizes the status.
  - **Complexity**: M

- [~] 29.7 FedEx `parseWebhook` implementation
  - **Description**: Validate HMAC signature from FedEx webhook header. Parse payload into `TrackingEvent[]`. Reject unsigned/invalid payloads.
  - **Requirements**: 11.2, 23.1
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/fedex/operations/parse-webhook.ts`
  - **Done when**: Unit test with a recorded payload produces matching `TrackingEvent` objects.
  - **Complexity**: M

- [~] 29.8 FedEx ↔ domain mapper
  - **Description**: DTOs from FedEx SDK mapped to `QuoteInput/QuoteOutput`, `CarrierLabel`, `TrackingEvent`. Mapper is pure and tested in isolation.
  - **Requirements**: 7.1, 7.7
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/fedex/fedex.mapper.ts`
  - **Done when**: Unit tests exercise every field.
  - **Complexity**: M

- [~] 29.9 FedEx error normalization
  - **Description**: Map FedEx error codes to `CarrierErrorCode` (e.g., `LANE_NOT_SUPPORTED`, `RATE_LIMIT`, `AUTH`, `TEMPORARY`, `PERMANENT`). Never leak raw SDK exceptions.
  - **Requirements**: 7.5
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/fedex/errors.ts`
  - **Done when**: Each category has a mapped fixture test.
  - **Complexity**: M

- [~] 29.10 FedEx fixtures directory
  - **Description**: Recorded JSON responses covering success, rate-limit, auth-failure, lane-not-covered, label-generation-error. Used for deterministic unit tests.
  - **Requirements**: 29.1
  - **Design refs**: §1.19
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/fedex/fixtures/*.json`
  - **Done when**: Fixtures checked in with license notes.
  - **Complexity**: S

- [ ]* 29.11 Integration tests against FedEx sandbox
  - **Description**: End-to-end tests that run against the sandbox on a dedicated CI lane (env-gated). Covers quote, purchase, cancel, tracking fetch.
  - **Requirements**: 10.4, 11.1, 7.1, 7.5
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/fedex/tests/integration/fedex.int-spec.ts`
  - **Done when**: Suite green when `FEDEX_SANDBOX=1`.
  - **Complexity**: L

### P2.2 Shipment lifecycle live with FedEx

- [~] 30.1 Connect outbox drainer topic `shipment.requested_label` to `CarrierRegistry.purchaseLabel`
  - **Description**: Replace the manual-only handler with dispatch by `shipment.carrierCode`: for `yadron-internal` keep the manual path; for `fedex` call the FedEx adapter's `purchaseLabel`.
  - **Requirements**: 10.4
  - **Design refs**: §3.3, §3.5
  - **Files/paths**: `apps/api/src/modules/shipments/workers/purchase-label.processor.ts`
  - **Done when**: Integration test with a seeded FedEx `CarrierRateCard` completes the full flow.
  - **Complexity**: M

- [~] 30.2 Persist label PDF to object storage
  - **Description**: On successful `purchaseLabel`, persist the label PDF bytes to S3/R2 (5.3) and save the `labelStorageKey` on `Label`.
  - **Requirements**: 10.4, 14.6
  - **Design refs**: §4.2 (`infra/storage`)
  - **Files/paths**: `apps/api/src/modules/shipments/services/label-storage.service.ts`
  - **Done when**: Downloaded PDF matches byte-for-byte.
  - **Complexity**: M

- [~] 30.3 Compensation on permanent FedEx failure
  - **Description**: Reuse the compensation path from 21.6, triggered by FedEx permanent errors (mapped in 29.9).
  - **Requirements**: 10.5, 24.3
  - **Design refs**: §3.3, §3.5
  - **Files/paths**: `apps/api/src/modules/shipments/services/purchase-label-compensation.ts`
  - **Done when**: Integration test injects a permanent error and leaves shipment in `EXCEPTION` with the balance untouched (still a stub in P2; full in P3).
  - **Complexity**: M

### P2.3 Tracking module (Requirement 11)

- [~] 31.1 `TrackingEvent` model
  - **Description**: Prisma model `TrackingEvent { id, shipmentId, occurredAt, receivedAt, status: TrackingStatus, carrierRawStatus, location?, payload jsonb }`. Canonical enum `TrackingStatus { CREATED, IN_TRANSIT, OUT_FOR_DELIVERY, DELIVERED, EXCEPTION, RETURNED }`.
  - **Requirements**: 11.1, 11.6
  - **Design refs**: §2.1, §3.3
  - **Files/paths**: `apps/api/prisma/migrations/*_tracking_event/`, `apps/api/src/modules/tracking/domain/tracking-event.ts`
  - **Done when**: Migration applies; `carrierRawStatus` retained alongside canonical status.
  - **Complexity**: M

- [~] 31.2 Tracking ingestion service
  - **Description**: `TrackingService.ingest(shipmentId, events)` deduplicates by `(carrierRawStatus, occurredAt)`, persists new events, emits `tracking.updated` via `OutboxPublisher`.
  - **Requirements**: 11.1, 11.4
  - **Design refs**: §3.3, §3.5
  - **Files/paths**: `apps/api/src/modules/tracking/services/tracking.service.ts`
  - **Done when**: Replaying the same payload twice inserts events only once.
  - **Complexity**: M

- [~] 31.3 Webhook handler controller for carriers that push
  - **Description**: `POST /webhooks/carriers/:carrierCode`. Resolves adapter, validates via `adapter.parseWebhook`, then calls `TrackingService.ingest`.
  - **Requirements**: 11.2, 23.1, 23.2
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/tracking/controllers/carrier-webhooks.controller.ts`
  - **Done when**: FedEx sandbox payload is accepted; mis-signed payload returns 400.
  - **Complexity**: M

- [~] 31.4 Polling job for carriers without webhooks
  - **Description**: BullMQ repeatable job `tracking-poll` that iterates `Shipment` rows in non-terminal status whose carrier's `capabilities.trackingPush === false`, calls `adapter.fetchTracking`, and ingests.
  - **Requirements**: 11.3
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/tracking/workers/tracking-poll.processor.ts`
  - **Done when**: A carrier fixture without webhook still gets its status updated.
  - **Complexity**: L

- [ ]* 31.5 Unit + integration tests for tracking
  - **Requirements**: 11.1, 11.2, 11.3, 11.4, 11.6
  - **Files/paths**: `apps/api/src/modules/tracking/tests/*/tracking.*spec.ts`
  - **Done when**: Suite green.
  - **Complexity**: M

- [~] 31.6 Tracking module `CONTRACT.md`, `README.md`, `index.ts`
  - **Requirements**: 29.2, 29.8, 29.9
  - **Files/paths**: `apps/api/src/modules/tracking/{index.ts,CONTRACT.md,README.md}`
  - **Done when**: Public surface documented.
  - **Complexity**: S

### P2.4 WebSocket gateway for live updates

- [~] 32.1 `TrackingGateway` (NestJS WebSocket + Fastify adapter)
  - **Description**: Authenticated WS endpoint at `/ws`. Clients subscribe to their own account's tracking stream. Server uses Redis pub/sub to fan out messages across pods.
  - **Requirements**: 11.4, 28.1, 28.2
  - **Design refs**: §1.14, §3.3
  - **Files/paths**: `apps/api/src/modules/tracking/gateways/tracking.gateway.ts`, `apps/api/src/modules/tracking/gateways/ws-auth.ts`
  - **Done when**: Two pods publishing events each fan out to both subscribers.
  - **Complexity**: L

- [~] 32.2 Outbox consumer that bridges `tracking.updated` to the WS gateway
  - **Description**: BullMQ consumer on the `tracking.updated` topic calls `TrackingGateway.publish(accountId, event)`.
  - **Requirements**: 11.4, 10.2, 24.3
  - **Design refs**: §3.5
  - **Files/paths**: `apps/api/src/modules/tracking/workers/tracking-broadcast.processor.ts`
  - **Done when**: Integration test simulates ingestion and observes the event at a WS client.
  - **Complexity**: M

- [~] 32.3 Frontend WS client with 30-second polling fallback
  - **Description**: Composable `useTrackingStream(shipmentId)`. Opens a WS when available; when `WebSocket` is unavailable or the connection drops for > 30s, falls back to polling `/shipments/:id/tracking` every 30 seconds.
  - **Requirements**: 11.5
  - **Design refs**: §3.3, §6.10 (Tracking)
  - **Files/paths**: `apps/web/src/features/tracking/composables/useTrackingStream.ts`
  - **Done when**: Cypress-style test simulating WS disconnect still surfaces updates.
  - **Complexity**: L

### P2.5 Label storage + signed-URL download

- [~] 33.1 Signed-URL download endpoint
  - **Description**: `GET /shipments/:id/label` issues a short-lived signed URL (5.3). Guarded by `shipment.label.read` and `TenantScopedRepository`.
  - **Requirements**: 14.6, 5.7, 5.9, 23.7
  - **Design refs**: §4.2 (`infra/storage`)
  - **Files/paths**: `apps/api/src/modules/shipments/controllers/label-download.controller.ts`
  - **Done when**: Response returns a 15-minute signed URL that the FE opens.
  - **Complexity**: M

### P2.6 Tracking screen

- [~] 34.1 Tracking feature slice: timeline + map
  - **Description**: Feature slice at `apps/web/src/features/tracking/`. Left column: vertical `ShipmentStatusTimeline` reading `TrackingEvent[]`. Right column: MapTiler (or Mapbox) map pinning latest location. Real-time updates via `useTrackingStream`. Fallback polling at 30s when WS is unavailable (uses 32.3).
  - **Requirements**: 11.4, 11.5, 32.7
  - **Design refs**: §6.10 (Tracking)
  - **Files/paths**: `apps/web/src/features/tracking/views/TrackingView.vue`, `apps/web/src/features/tracking/components/{ShipmentStatusTimeline,TrackingMap}.vue`
  - **Done when**: Live sandbox event appears in the UI without refresh.
  - **Complexity**: L

### P2.7 Cross-tenant isolation contract tests — expanded scope

- [~] 35.1 Cross-tenant isolation contract tests covering shipments + tracking
  - **Description**: Re-run the cross-tenant property (Property 9) through the new shipment and tracking repositories. Add deterministic integration tests exercising list/read endpoints that must not leak across tenants.
  - **Requirements**: 5.9, 5.10, 23.10
  - **Design refs**: §1.19, §3.4
  - **Files/paths**: `apps/api/src/modules/shipments/tests/integration/cross-tenant.int-spec.ts`, `apps/api/src/modules/tracking/tests/integration/cross-tenant.int-spec.ts`
  - **Done when**: Suites green.
  - **Complexity**: M

### P2.8 Phase-2 Kiro artifacts

- [~] 36.1 Skill `carrier-integration-pattern.md`
  - **Description**: Walkthrough of the adapter folder layout, the ten sub-tasks (auth, quote, label, cancel, tracking, webhook, mapper, errors, fixtures, integration tests), and the `carrier-interface-compliance` hook invariant.
  - **Requirements**: 34.3
  - **Design refs**: §3.3, §8.2
  - **Files/paths**: `.kiro/skills/carrier-integration-pattern.md`
  - **Done when**: Trigger keywords: `carrier`, `adapter`, `FedEx`, `Estafeta`, `DHL`, `Redpack`.
  - **Complexity**: M

- [~] 36.2 Power `carrier-api-sandbox` for FedEx
  - **Description**: MCP-backed wrapper that calls FedEx sandbox with canned credentials for developer experimentation.
  - **Requirements**: 35.2
  - **Design refs**: §8.3
  - **Files/paths**: `.kiro/powers/carrier-api-sandbox/POWER.md`, `.kiro/powers/carrier-api-sandbox/mcp.json`
  - **Done when**: Agent can list sandbox rates through the power.
  - **Complexity**: M

- [~] 36.3 Power `sentry-error-explorer`
  - **Requirements**: 35.2, 25.4
  - **Design refs**: §8.3
  - **Files/paths**: `.kiro/powers/sentry-error-explorer/POWER.md`, `.kiro/powers/sentry-error-explorer/mcp.json`
  - **Done when**: Agent can list recent issues through the power.
  - **Complexity**: S

- [~] 36.4 Power `grafana-dashboard-reader`
  - **Requirements**: 35.2, 25.1, 25.2
  - **Design refs**: §8.3
  - **Files/paths**: `.kiro/powers/grafana-dashboard-reader/POWER.md`, `.kiro/powers/grafana-dashboard-reader/mcp.json`
  - **Done when**: Agent can read p95 carrier-latency from the dashboard.
  - **Complexity**: S

- [~] 36.5 Hook `carrier-interface-compliance`
  - **Description**: fileCreated under `apps/api/src/modules/carriers/adapters/**` → askAgent to verify that only files within `adapters/<code>/` are touched and that the two catalog rows (`carrier`, `carrier_service`) are inserted in the same PR.
  - **Requirements**: 36.3, 7.9
  - **Design refs**: §8.4
  - **Files/paths**: `.kiro/hooks/carrier-interface-compliance.kiro.hook`
  - **Done when**: Creating a new adapter file triggers askAgent.
  - **Complexity**: S

- [~] 36.6 Hook `audit-log-on-sensitive-actions`
  - **Description**: fileEdited on `apps/api/src/modules/**/*.service.ts` containing `@RequirePermission` with an `isDangerous` code → askAgent to verify an `AuditLogger.log` call exists in the same method.
  - **Requirements**: 36.3, 17.1
  - **Design refs**: §8.4
  - **Files/paths**: `.kiro/hooks/audit-log-on-sensitive-actions.kiro.hook`
  - **Done when**: Dangerous action without audit triggers askAgent.
  - **Complexity**: S

### P2.9 Availability

- [~] 37.1 Graceful carrier exclusion in quoting fanout
  - **Description**: Already partially implemented in 20.2; this task completes the requirement by adding carrier-level circuit-breaker state checks so that a carrier with an open breaker is skipped before the fanout even starts, and metrics (per-carrier error rate) drive breaker transitions.
  - **Requirements**: 24.1, 25.5
  - **Design refs**: §1.15, §3.3
  - **Files/paths**: `apps/api/src/modules/quoting/services/carrier-availability.service.ts`
  - **Done when**: With a carrier breaker open, fanout skips that carrier without a latency penalty.
  - **Complexity**: M

- [~] 37.2 RTO/RPO restore runbook and automated restore script
  - **Description**: Script `ops/scripts/restore-from-backup.sh` that restores a daily logical backup into an empty PG and runs a smoke query. Document RTO < 4h, RPO ≤ 15 min (24.4).
  - **Requirements**: 24.4
  - **Design refs**: §1.13, §8.1 (`security-baseline.md`)
  - **Files/paths**: `ops/scripts/restore-from-backup.sh`, `ops/runbooks/restore-from-backup.md`
  - **Done when**: A dry-run restore against staging completes in under 4 hours.
  - **Complexity**: M

### P2.10 Phase 2 checkpoint

- [~] 38.1 Phase 2 checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise. Verify design §7 Phase 2 gate: user purchases a FedEx label end-to-end, sees live tracking via WebSocket, and a carrier failure degrades gracefully.
  - **Complexity**: S

---

## Phase 3 — Payments + prepaid balance + real-money label purchase + dark mode

> Goal (design §7 Phase 3): real-money path — Stripe + Mercado Pago top-up, prepaid enforcement, credit-limit enforcement, label purchase against real balance, dark-mode activation. Requirements P3: 10 (real-money path), 12, 13, 30 (dark-mode), 34 (Skill: payment-gateway-integration), 35 (Powers: payment-gateway-sandbox, stripe-event-replayer).

### P3.1 Balance module (Requirement 12)

- [~] 39.1 `Balance` model (one row per account, versioned)
  - **Description**: Prisma model `Balance { accountId (PK), amount: bigint, currency, version: int, updatedAt }`. Single-row invariant via PK. Optimistic concurrency via `version`.
  - **Requirements**: 12.1
  - **Design refs**: §2.1, §3.3
  - **Files/paths**: `apps/api/prisma/migrations/*_balance/`, `apps/api/src/modules/balance/repositories/balance.repository.ts`
  - **Done when**: Migration applies; duplicate insert rejected by PK.
  - **Complexity**: M

- [~] 39.2 `BalanceMovement` model with idempotency key + `balanceAfter`
  - **Description**: Model `BalanceMovement { id, accountId, kind: ENUM('DEBIT_LABEL','CREDIT_COMPENSATE','TOP_UP','ADJUSTMENT'), amount, currency, idempotencyKey (unique per account), relatedType, relatedId, balanceAfter, createdAt }`. Composite unique `(accountId, idempotencyKey)`.
  - **Requirements**: 12.2, 12.5
  - **Design refs**: §2.1, §3.3
  - **Files/paths**: `apps/api/prisma/migrations/*_balance_movement/`, `apps/api/src/modules/balance/repositories/balance-movement.repository.ts`
  - **Done when**: Duplicate idempotency key is rejected at the DB level.
  - **Complexity**: M

- [~] 39.3 `BalanceService.debitInTx` + `creditInTx` with idempotency + named errors
  - **Description**: Replace the P1.7 stub. Inside a provided Prisma tx: lock `Balance` row `FOR UPDATE`, check idempotency by unique key, enforce `PREPAID` hard stop (reject with `BALANCE_INSUFFICIENT_PREPAID`) or `CREDIT` limit (`BALANCE_CREDIT_LIMIT_EXCEEDED`), insert `BalanceMovement` with `balanceAfter`, update `Balance.amount` and `version`, write audit entry `balance.<kind>`.
  - **Requirements**: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 17.1
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/balance/services/balance.service.ts`
  - **Done when**: Integration test covers all branches.
  - **Complexity**: XL

- [ ]* 39.4 PBT: balance movement idempotency (Property 10)
  - **Description**: `fast-check` — for any `(accountId, amount, idempotencyKey)`, invoking `debit` twice results in at most one `BalanceMovement` row and exactly one balance delta. Tag `Feature: yadron-platform, Property 10`. ≥ 100 iterations, Testcontainers-backed.
  - **Requirements**: 12.2
  - **Design refs**: §1.19
  - **Files/paths**: `apps/api/src/modules/balance/tests/property/idempotency.prop.spec.ts`
  - **Done when**: Green with 100 runs.
  - **Complexity**: L

- [ ]* 39.5 Integration tests: prepaid hard stop, credit limit enforcement, audit write
  - **Requirements**: 12.3, 12.4, 12.5, 12.6
  - **Files/paths**: `apps/api/src/modules/balance/tests/integration/balance.int-spec.ts`
  - **Done when**: Suite green.
  - **Complexity**: M

- [~] 39.6 Balance module `CONTRACT.md`, `README.md`, `index.ts`
  - **Requirements**: 29.2, 29.8, 29.9
  - **Files/paths**: `apps/api/src/modules/balance/{index.ts,CONTRACT.md,README.md}`
  - **Done when**: Public surface replaces the P1 stub cleanly.
  - **Complexity**: S

### P3.2 Payment gateway abstraction (Requirement 13)

- [~] 40.1 `IPaymentGateway` port
  - **Description**: Interface `IPaymentGateway { createIntent(input): Promise<PaymentIntentResult>; verifyWebhookSignature(headers, rawBody): VerificationResult; parseEvent(payload): PaymentEvent; }`. Events include `payment.succeeded`, `payment.failed`, `payment.pending`.
  - **Requirements**: 13.1
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/payments/domain/payment-gateway.port.ts`, `apps/api/src/modules/payments/domain/payment-events.ts`
  - **Complexity**: M

- [~] 40.2 `Stripe_Gateway` adapter (cards, international)
  - **Description**: Install `stripe` SDK. Implement port. Radar risk rules enabled. Uses Stripe Elements on FE (iframe) — server NEVER receives raw PAN (Requirement 13.6).
  - **Requirements**: 13.1, 13.2, 13.3, 13.4, 13.6
  - **Design refs**: §1.7, §3.3
  - **Files/paths**: `apps/api/src/modules/payments/adapters/stripe/*`, `apps/api/src/modules/payments/adapters/stripe/CONTRACT.md`
  - **Done when**: Sandbox test intent succeeds.
  - **Complexity**: L

- [~] 40.3 `Mercado_Pago_Gateway` adapter (OXXO, SPEI, cash vouchers)
  - **Description**: Install Mercado Pago SDK. Implement port. Supports OXXO, SPEI, cash voucher preferences.
  - **Requirements**: 13.1, 13.2, 13.3
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/payments/adapters/mercado-pago/*`
  - **Done when**: Sandbox test intent succeeds.
  - **Complexity**: L

- [~] 40.4 Webhook signature verification + replay protection
  - **Description**: Middleware that verifies the gateway's HMAC signature on raw body. De-dup by `gatewayReference`. Reject invalid with HTTP 400.
  - **Requirements**: 13.3, 13.4
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/payments/controllers/payment-webhooks.controller.ts`, `apps/api/src/modules/payments/services/webhook-verifier.service.ts`
  - **Done when**: Tampered payload returns 400; replayed event is ignored after first success.
  - **Complexity**: L

### P3.3 Top-up flow UI and backend

- [~] 41.1 `POST /payments/intents` endpoint
  - **Description**: Accepts `{ amount, currency, method }`. Method-based routing: `CARD` → Stripe; `OXXO | SPEI | CASH` → Mercado Pago. Returns gateway-provided client token for the FE widget.
  - **Requirements**: 13.1, 13.2
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/payments/controllers/payment-intents.controller.ts`, `apps/api/src/modules/payments/services/payment-intent.service.ts`
  - **Done when**: Both sandboxes accept generated intents.
  - **Complexity**: M

- [~] 41.2 Top-up feature slice (FE)
  - **Description**: Feature slice at `apps/web/src/features/balance-topup/`. Method selector (Card / OXXO / SPEI). For `CARD`, mount Stripe Elements iframe. For Mercado Pago methods, open Mercado Pago Checkout. Receipt view. PCI scope is out (FE never reads PAN).
  - **Requirements**: 13.1, 13.2, 13.6
  - **Design refs**: §6.10
  - **Files/paths**: `apps/web/src/features/balance-topup/views/TopUpView.vue`, `apps/web/src/features/balance-topup/components/{MethodSelector,StripeCardForm,MercadoPagoCheckout,ReceiptView}.vue`
  - **Done when**: E2E succeeds with test card and voucher flows.
  - **Complexity**: L

### P3.4 Payment webhook handlers with outbox-based balance credit

- [~] 42.1 `payment.succeeded` → outbox → balance credit
  - **Description**: In the webhook handler transaction: persist `Payment { status: SUCCEEDED, gatewayReference, ... }` idempotently, insert an `OutboxEvent` with topic `balance.credit.requested` and `idempotencyKey = "payment-<payment.id>"`. Drainer calls `BalanceService.creditInTx(..., kind: 'TOP_UP')` with that key.
  - **Requirements**: 13.4, 13.5, 12.2, 10.2 (outbox pattern)
  - **Design refs**: §3.3, §3.5
  - **Files/paths**: `apps/api/src/modules/payments/workers/credit-balance.processor.ts`, `apps/api/src/modules/payments/services/payment-success.service.ts`
  - **Done when**: Integration test shows a single `BalanceMovement` with `kind = 'TOP_UP'` per `SUCCEEDED` payment, even when the webhook is replayed.
  - **Complexity**: L

- [ ]* 42.2 Invariant test: every `SUCCEEDED` Payment ⇒ exactly one `TOP_UP` `BalanceMovement` with matching `relatedId`
  - **Description**: Integration test that simulates 1–N webhook deliveries per payment and asserts the invariant after drainer completes.
  - **Requirements**: 13.5
  - **Design refs**: §1.19, §3.5
  - **Files/paths**: `apps/api/src/modules/payments/tests/integration/payment-balance-invariant.int-spec.ts`
  - **Done when**: Suite green across replay scenarios.
  - **Complexity**: M

### P3.5 Label purchase against real balance

- [~] 43.1 Wire real `BalanceService` into `ShipmentService.purchaseLabel`
  - **Description**: Remove the P1 stub binding (21.4). Use the real service (39.3) inside the purchase transaction. Compensation path in 21.6 / 30.3 now performs a real `CREDIT_COMPENSATE` movement on permanent carrier failure.
  - **Requirements**: 10.2, 10.5, 12.3, 12.4, 22.2
  - **Design refs**: §3.3, §3.5
  - **Files/paths**: `apps/api/src/modules/shipments/services/purchase-label.usecase.ts`
  - **Done when**: E2E end-to-end with a prepaid account blocks purchase when balance is insufficient and completes when funded.
  - **Complexity**: M

### P3.6 Dark-mode polish

- [~] 44.1 Activate dark-mode tokens across components
  - **Description**: Activate the dark-mode token set that was structured from P0 (tasks 24.1–24.7). Ensure `[data-theme="dark"]` overrides hold for every component. User toggle persisted in localStorage + respects `prefers-color-scheme` on first visit.
  - **Requirements**: 30.4, 30.5, 30.1
  - **Design refs**: §6.2, §6.3
  - **Files/paths**: `packages/ui/src/tokens/color.ts`, `apps/web/src/composables/useTheme.ts`, `apps/web/src/lib/theme-storage.ts`
  - **Done when**: Storybook toggle switches every component; contrast passes AA in dark mode.
  - **Complexity**: L

- [~] 44.2 Dark-mode QA across every MVP screen
  - **Description**: Playwright visual-regression pass across onboarding, login, quoting, purchase confirmation, tracking, dashboard (both modes), backoffice rates, admin roles, account hierarchy.
  - **Requirements**: 30.4, 26.1
  - **Design refs**: §6
  - **Files/paths**: `apps/web/tests/visual/dark-mode.spec.ts`
  - **Done when**: Snapshots green and axe contrast passes on dark mode.
  - **Complexity**: M

### P3.7 Phase-3 Kiro artifacts

- [~] 45.1 Skill `payment-gateway-integration.md`
  - **Requirements**: 34.3
  - **Design refs**: §3.3, §8.2
  - **Files/paths**: `.kiro/skills/payment-gateway-integration.md`
  - **Done when**: Documents intent creation, webhook verification, de-duplication, idempotent credit.
  - **Complexity**: M

- [~] 45.2 Power `payment-gateway-sandbox`
  - **Description**: Wrapper around Stripe + Mercado Pago sandboxes. Agent can create test payments and replay events.
  - **Requirements**: 35.3
  - **Design refs**: §8.3
  - **Files/paths**: `.kiro/powers/payment-gateway-sandbox/POWER.md`, `.kiro/powers/payment-gateway-sandbox/mcp.json`
  - **Done when**: Agent can create a sandbox card payment through the power.
  - **Complexity**: M

- [~] 45.3 Power `stripe-event-replayer`
  - **Description**: MCP wrapper that takes a recorded Stripe event id and replays it against the local dev webhook endpoint.
  - **Requirements**: 35.3
  - **Design refs**: §8.3
  - **Files/paths**: `.kiro/powers/stripe-event-replayer/POWER.md`, `.kiro/powers/stripe-event-replayer/mcp.json`
  - **Done when**: Replay invokes local webhook handler.
  - **Complexity**: S

- [~] 45.4 Hook coverage audit for `audit-log-on-sensitive-actions`
  - **Description**: Re-verify (hook was added in P2.8) that balance movements, payment processing, and CFDI issuance (future) all fire the hook correctly.
  - **Requirements**: 36.3, 17.1
  - **Design refs**: §8.4
  - **Files/paths**: `.kiro/hooks/audit-log-on-sensitive-actions.kiro.hook`
  - **Done when**: Test matrix confirms coverage on balance + payments.
  - **Complexity**: S

### P3.8 Phase 3 checkpoint

- [~] 46.1 Phase 3 checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise. Verify design §7 Phase 3 gate: a prepaid user tops up via card and OXXO, is blocked from purchasing when balance is zero, and the full app looks good in dark mode.
  - **Complexity**: S

---

## Phase 4 — CFDI invoicing + tax profiles + PAC integration

> Goal (design §7 Phase 4): Finkok primary + SW Sapien fallback, per-shipment and consolidated CFDI, tax-data inheritance. Requirements P4: 3, 14, 24 (PAC fallback), 34 (Skill: cfdi-invoicing-flow), 35 (Power: cfdi-pac-integration).

### P4.1 Tax profile CRUD

- [~] 47.1 `TaxProfile` model with per-country JSON Schema validation
  - **Description**: Prisma model `TaxProfile { id, accountId, countryCode, isDefault, isArchived, data: jsonb, createdAt, updatedAt }`. Validation middleware runs `data` against `country.taxProfileSchema` (Requirement 3.1). For MX, require `rfc`, `razonSocial`, `regimenFiscal`, `codigoPostal` (Requirement 3.2).
  - **Requirements**: 3.1, 3.2, 3.7
  - **Design refs**: §2.1, §3.2
  - **Files/paths**: `apps/api/prisma/migrations/*_tax_profile/`, `apps/api/src/modules/tax-profiles/services/tax-profile.service.ts`, `apps/api/src/modules/tax-profiles/validators/mx-schema.ts`
  - **Done when**: Invalid MX payload rejected with field-level errors.
  - **Complexity**: L

- [~] 47.2 Tax profile CRUD endpoints with archiving
  - **Description**: `POST / GET / PATCH / DELETE /tax-profiles`. `DELETE` archives rather than removing (Requirement 3.7). Form on FE is driven by `country.taxProfileSchema`.
  - **Requirements**: 3.1, 3.2, 3.7
  - **Design refs**: §3.2
  - **Files/paths**: `apps/api/src/modules/tax-profiles/controllers/tax-profiles.controller.ts`, `apps/web/src/features/tax-profiles/views/TaxProfilesView.vue`
  - **Done when**: Archived profile is hidden from default list but retained for audit.
  - **Complexity**: M

### P4.2 Tax Profile Resolver (inheritance)

- [~] 48.1 `TaxProfileResolver.resolve` walking hierarchy
  - **Description**: Starting at `accountId`, walk ancestors in decreasing `nlevel(path)` order (self→root). Return the first ancestor with `taxDataSharingPolicy = 'SHARE_DOWN'` and a non-archived complete `TaxProfile` for the account's `countryCode`. Otherwise return `TAX_PROFILE_UNAVAILABLE`.
  - **Requirements**: 3.3, 3.4, 38.2
  - **Design refs**: §3.2
  - **Files/paths**: `apps/api/src/modules/tax-profiles/domain/tax-profile-resolver.ts`, `apps/api/src/modules/tax-profiles/services/tax-profile-resolver.service.ts`
  - **Done when**: Unit tests cover `SHARE_DOWN`, `ISOLATE`, missing-profile branches.
  - **Complexity**: L

- [~] 48.2 Toggling `taxDataSharingPolicy` affects future issuances only
  - **Description**: Changing policy does not mutate already-issued `CfdiInvoice.taxProfileSnapshot` (enforced structurally; tested in 48.6).
  - **Requirements**: 3.5, 3.6
  - **Design refs**: §3.2
  - **Files/paths**: `apps/api/src/modules/accounts/services/account-settings.service.ts`
  - **Done when**: Integration test asserts immutability of historic snapshots.
  - **Complexity**: S

### P4.3 PAC adapter abstraction + Finkok + SW Sapien

- [~] 49.1 `IPacAdapter` port
  - **Description**: Interface `IPacAdapter { issueCfdi(payload): Promise<IssueResult>; cancelCfdi(uuid, reason): Promise<CancelResult>; capabilities; code; }`. Result types expose `pacReference`, signed XML bytes, PDF bytes, acuse (on cancel).
  - **Requirements**: 14.4, 14.6, 14.8
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/cfdi/domain/pac-adapter.port.ts`
  - **Complexity**: M

- [~] 49.2 `Finkok_Adapter` (primary)
  - **Description**: Finkok SOAP/REST client. Implements port. Maps Finkok error codes to a normalized `PacErrorCode` enum (`RETRYABLE`, `RATE_LIMIT`, `AUTH`, `PERMANENT`).
  - **Requirements**: 14.4, 14.5
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/cfdi/adapters/finkok/*`
  - **Done when**: Sandbox stamping succeeds; each error category tested via fixture.
  - **Complexity**: XL

- [~] 49.3 `SW_Sapien_Adapter` (fallback)
  - **Description**: SW Sapien client. Implements port. Same normalized errors as Finkok.
  - **Requirements**: 14.4, 14.5
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/cfdi/adapters/sw-sapien/*`
  - **Done when**: Sandbox stamping succeeds.
  - **Complexity**: L

- [~] 49.4 Failover policy
  - **Description**: Inside a single issuance job, on `RETRYABLE | RATE_LIMIT` from primary, automatically attempt the fallback with the same payload. Both failures → `FAILED`.
  - **Requirements**: 14.5, 14.7, 24.2
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/cfdi/services/pac-failover.ts`
  - **Done when**: Integration test with fake primary that throttles falls over to fallback.
  - **Complexity**: M

### P4.4 CFDI Service — issuance, storage, cancellation

- [~] 50.1 `CfdiInvoice` and `CfdiLine` models
  - **Description**: Models `CfdiInvoice { id, accountId, status: ENUM('PENDING','ISSUED','FAILED','CANCELLED'), uuid?, pacReference?, xmlStorageKey?, pdfStorageKey?, cancelAcuseStorageKey?, taxProfileSnapshot jsonb, periodFrom?, periodTo?, issuedAt?, failureCode? }` and `CfdiLine { id, invoiceId, shipmentId?, claveProdServ, description, quantity, unitPrice, amount, taxes jsonb }`.
  - **Requirements**: 3.5, 14.6, 14.8
  - **Design refs**: §2.1, §3.3
  - **Files/paths**: `apps/api/prisma/migrations/*_cfdi/`, `apps/api/src/modules/cfdi/repositories/cfdi.repository.ts`
  - **Done when**: Migration applies.
  - **Complexity**: L

- [~] 50.2 `CfdiService.issueForShipment` (per-shipment path)
  - **Description**: Scheduled async after the shipment transitions to `PURCHASED` (or after payment clears when billingModality = `PREPAID`). Resolves tax profile, snapshots it, builds CFDI payload, invokes PAC failover, persists result, uploads XML + PDF.
  - **Requirements**: 14.1, 14.2, 14.6, 3.5
  - **Design refs**: §3.3, §3.5
  - **Files/paths**: `apps/api/src/modules/cfdi/services/cfdi-issuance.service.ts`, `apps/api/src/modules/cfdi/workers/issue-per-shipment.processor.ts`
  - **Done when**: Integration test issues a per-shipment CFDI end-to-end.
  - **Complexity**: XL

- [~] 50.3 `CfdiService.issueConsolidated` (daily/weekly/monthly)
  - **Description**: Scheduled BullMQ repeat jobs (`0 1 * * *` daily, `0 2 * * MON` weekly, `0 3 1 * *` monthly). Aggregates shipments in the period into one CFDI per resolved tax profile. Uses `usoCfdi = 'G03'` and `formaPago = '99'`. For `ISOLATE` subtrees, produce multiple invoices — one per subtree root (Requirement 14.9).
  - **Requirements**: 14.1, 14.3, 14.9
  - **Design refs**: §3.3, §3.5
  - **Files/paths**: `apps/api/src/modules/cfdi/services/consolidated-issuance.service.ts`, `apps/api/src/modules/cfdi/workers/issue-consolidated.processor.ts`
  - **Done when**: Integration test runs weekly job and produces one CFDI per owner.
  - **Complexity**: XL

- [~] 50.4 `TAX_PROFILE_UNAVAILABLE` retry + `PENDING` state
  - **Description**: On resolver returning `TAX_PROFILE_UNAVAILABLE`, mark the invoice `PENDING` and retry up to N attempts (configurable). Transition to `FAILED` after limit exceeded (Requirement 14.10).
  - **Requirements**: 14.10, 3.4
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/cfdi/services/pending-retry.service.ts`
  - **Done when**: Integration test moves a PENDING invoice to ISSUED once the profile is completed.
  - **Complexity**: M

- [~] 50.5 CFDI cancellation flow
  - **Description**: `POST /cfdi/:id/cancel` initiates SAT cancellation via PAC. On success, set `status = CANCELLED`, persist `acuse`. Guarded by `cfdi.invoice.cancel`.
  - **Requirements**: 14.8
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/cfdi/services/cfdi-cancel.service.ts`, `apps/api/src/modules/cfdi/controllers/cfdi.controller.ts`
  - **Done when**: Sandbox cancellation completes and acuse is downloadable.
  - **Complexity**: L

### P4.5 Invoice frequency per account with inheritance

- [~] 51.1 `invoiceFrequency` inheritance resolver
  - **Description**: When unset on an account, walk ancestors upward to find the nearest non-null value. Otherwise fall back to tenant default (`OFF`).
  - **Requirements**: 14.1
  - **Design refs**: §3.2
  - **Files/paths**: `apps/api/src/modules/accounts/services/invoice-frequency.resolver.ts`
  - **Done when**: Unit tests cover ancestor walk and default.
  - **Complexity**: S

### P4.6 Invoices list UI

- [~] 52.1 Invoices feature slice
  - **Description**: `apps/web/src/features/invoices/`. Filters by date range, status, account subtree. Download XML/PDF, request cancellation. `Progress` indicator on `PENDING` / issuing invoices.
  - **Requirements**: 14.6, 14.8, 16.4 (shares permission scope semantics)
  - **Design refs**: §6.10
  - **Files/paths**: `apps/web/src/features/invoices/views/InvoicesView.vue`, `apps/web/src/features/invoices/components/{InvoiceRow,CancelDialog,StatusBadge}.vue`
  - **Done when**: Playwright downloads XML and triggers cancellation.
  - **Complexity**: L

### P4.7 CFDI PBTs

- [ ]* 53.1 PBT: CFDI tax-profile snapshot immutability (Property 12)
  - **Description**: `fast-check` — for any `CfdiInvoice` in `ISSUED` or `CANCELLED` status, mutating the referenced `TaxProfile` or the owning account's `taxDataSharingPolicy` SHALL NOT mutate `CfdiInvoice.taxProfileSnapshot`. Tag `Feature: yadron-platform, Property 12`. ≥ 100 iterations, Testcontainers-backed.
  - **Requirements**: 3.5, 3.6, 14.6
  - **Design refs**: §1.19
  - **Files/paths**: `apps/api/src/modules/cfdi/tests/property/snapshot-immutability.prop.spec.ts`
  - **Done when**: Green with 100 runs.
  - **Complexity**: L

### P4.8 Phase-4 Kiro artifacts

- [~] 54.1 Skill `cfdi-invoicing-flow.md`
  - **Requirements**: 34.3
  - **Design refs**: §3.3, §8.2
  - **Files/paths**: `.kiro/skills/cfdi-invoicing-flow.md`
  - **Done when**: Trigger keywords: `cfdi`, `timbrado`, `pac`, `finkok`, `sw sapien`, `sat`.
  - **Complexity**: M

- [~] 54.2 Power `cfdi-pac-integration`
  - **Description**: Wraps Finkok + SW Sapien sandboxes with MCP tools for stamping, validating, and cancelling test CFDIs.
  - **Requirements**: 35.4
  - **Design refs**: §8.3
  - **Files/paths**: `.kiro/powers/cfdi-pac-integration/POWER.md`, `.kiro/powers/cfdi-pac-integration/mcp.json`
  - **Done when**: Agent can stamp a test CFDI through the power.
  - **Complexity**: M

### P4.9 Phase 4 checkpoint

- [~] 55.1 Phase 4 checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise. Verify design §7 Phase 4 gate: per-shipment and weekly consolidated CFDIs issue through Finkok with SW Sapien fallback; a sub-account under `ISOLATE` issues its own invoices; tax-profile snapshots are provably immutable.
  - **Complexity**: S

---

## Phase 5 — Additional carriers

> Goal (design §7 Phase 5): add Estafeta, DHL, Redpack and validate that the adapter pattern holds — each new carrier is a fresh subdirectory plus two catalog rows, nothing in core code should move. Requirements P5: 7 (adapter pattern holds), 10 (shipments across more carriers). Kiro artifacts are already in place from P2.

### P5.1 Estafeta adapter

- [~] 56.1 Estafeta adapter scaffold
  - **Description**: Directory `modules/carriers/adapters/estafeta/` with `adapter.ts`, `client.ts`, `mapper.ts`, `errors.ts`, `operations/`, `fixtures/`, `tests/`, `CONTRACT.md`, `README.md`. Registers with `carrierCode = 'estafeta'`.
  - **Requirements**: 7.1, 7.2, 7.9
  - **Design refs**: §3.3, §4.2
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/estafeta/*`
  - **Done when**: `pnpm lint` passes; registration check green on boot.
  - **Complexity**: M

- [~] 56.2 Estafeta credentials + HTTP client (OAuth or API-key per docs)
  - **Requirements**: 23.6, 24.1
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/estafeta/client.ts`, `apps/api/src/modules/carriers/adapters/estafeta/auth.ts`
  - **Done when**: Sandbox auth works end-to-end.
  - **Complexity**: M

- [~] 56.3 Estafeta `quote`
  - **Requirements**: 7.6, 7.8, 8.2
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/estafeta/operations/quote.ts`
  - **Done when**: Sandbox returns rates.
  - **Complexity**: M

- [~] 56.4 Estafeta `purchaseLabel`
  - **Requirements**: 10.4
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/estafeta/operations/purchase-label.ts`
  - **Done when**: Sandbox purchase returns tracking + PDF.
  - **Complexity**: M

- [~] 56.5 Estafeta `cancelLabel`
  - **Requirements**: 10.6
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/estafeta/operations/cancel-label.ts`
  - **Done when**: Sandbox cancellation succeeds.
  - **Complexity**: M

- [~] 56.6 Estafeta `fetchTracking`
  - **Requirements**: 11.1, 11.3, 11.6
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/estafeta/operations/fetch-tracking.ts`
  - **Done when**: Sandbox tracking returns canonical events.
  - **Complexity**: M

- [~] 56.7 Estafeta `parseWebhook`
  - **Requirements**: 11.2, 23.1
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/estafeta/operations/parse-webhook.ts`
  - **Done when**: Sample payload parses correctly.
  - **Complexity**: M

- [~] 56.8 Estafeta mapper
  - **Requirements**: 7.1, 7.7
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/estafeta/mapper.ts`
  - **Done when**: Unit tests cover every DTO mapping.
  - **Complexity**: M

- [~] 56.9 Estafeta error normalization
  - **Requirements**: 7.5
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/estafeta/errors.ts`
  - **Done when**: Each category mapped to `CarrierErrorCode`.
  - **Complexity**: S

- [~] 56.10 Estafeta fixtures
  - **Requirements**: 29.1
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/estafeta/fixtures/*.json`
  - **Done when**: Fixture suite committed.
  - **Complexity**: S

- [ ]* 56.11 Estafeta integration tests against sandbox
  - **Requirements**: 7.1, 7.5, 10.4, 11.1
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/estafeta/tests/integration/estafeta.int-spec.ts`
  - **Done when**: Suite green when `ESTAFETA_SANDBOX=1`.
  - **Complexity**: L

### P5.2 DHL adapter

- [~] 57.1 DHL adapter scaffold
  - **Requirements**: 7.1, 7.2, 7.9
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/dhl/*`
  - **Done when**: Registers with `carrierCode = 'dhl'`.
  - **Complexity**: M

- [~] 57.2 DHL credentials + HTTP client
  - **Requirements**: 23.6, 24.1
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/dhl/{client,auth}.ts`
  - **Done when**: Sandbox auth works.
  - **Complexity**: M

- [~] 57.3 DHL `quote`
  - **Requirements**: 7.6, 7.8
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/dhl/operations/quote.ts`
  - **Done when**: Sandbox returns rates.
  - **Complexity**: M

- [~] 57.4 DHL `purchaseLabel`
  - **Requirements**: 10.4
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/dhl/operations/purchase-label.ts`
  - **Done when**: Sandbox label printable.
  - **Complexity**: M

- [~] 57.5 DHL `cancelLabel`
  - **Requirements**: 10.6
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/dhl/operations/cancel-label.ts`
  - **Done when**: Sandbox cancellation succeeds.
  - **Complexity**: M

- [~] 57.6 DHL `fetchTracking`
  - **Requirements**: 11.1, 11.3, 11.6
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/dhl/operations/fetch-tracking.ts`
  - **Done when**: Canonical events returned.
  - **Complexity**: M

- [~] 57.7 DHL `parseWebhook`
  - **Requirements**: 11.2, 23.1
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/dhl/operations/parse-webhook.ts`
  - **Done when**: Sample payload parses.
  - **Complexity**: M

- [~] 57.8 DHL mapper
  - **Requirements**: 7.1, 7.7
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/dhl/mapper.ts`
  - **Done when**: Unit tests cover mapping.
  - **Complexity**: M

- [~] 57.9 DHL error normalization
  - **Requirements**: 7.5
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/dhl/errors.ts`
  - **Done when**: Categories mapped.
  - **Complexity**: S

- [~] 57.10 DHL fixtures
  - **Requirements**: 29.1
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/dhl/fixtures/*.json`
  - **Done when**: Fixture suite committed.
  - **Complexity**: S

- [ ]* 57.11 DHL integration tests against sandbox
  - **Requirements**: 7.1, 7.5, 10.4, 11.1
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/dhl/tests/integration/dhl.int-spec.ts`
  - **Done when**: Suite green when `DHL_SANDBOX=1`.
  - **Complexity**: L

### P5.3 Redpack adapter

- [~] 58.1 Redpack adapter scaffold
  - **Requirements**: 7.1, 7.2, 7.9
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/redpack/*`
  - **Done when**: Registers with `carrierCode = 'redpack'`.
  - **Complexity**: M

- [~] 58.2 Redpack credentials + HTTP client
  - **Requirements**: 23.6, 24.1
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/redpack/{client,auth}.ts`
  - **Done when**: Sandbox auth works.
  - **Complexity**: M

- [~] 58.3 Redpack `quote`
  - **Requirements**: 7.6, 7.8
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/redpack/operations/quote.ts`
  - **Done when**: Sandbox returns rates.
  - **Complexity**: M

- [~] 58.4 Redpack `purchaseLabel`
  - **Requirements**: 10.4
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/redpack/operations/purchase-label.ts`
  - **Done when**: Sandbox label printable.
  - **Complexity**: M

- [~] 58.5 Redpack `cancelLabel`
  - **Requirements**: 10.6
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/redpack/operations/cancel-label.ts`
  - **Done when**: Sandbox cancellation succeeds.
  - **Complexity**: M

- [~] 58.6 Redpack `fetchTracking`
  - **Requirements**: 11.1, 11.3, 11.6
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/redpack/operations/fetch-tracking.ts`
  - **Done when**: Canonical events returned.
  - **Complexity**: M

- [~] 58.7 Redpack `parseWebhook` (may fall back to polling if no webhook)
  - **Requirements**: 11.2, 11.3, 23.1
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/redpack/operations/parse-webhook.ts`
  - **Done when**: `capabilities.trackingPush` accurately set; polling job picks up slack.
  - **Complexity**: M

- [~] 58.8 Redpack mapper
  - **Requirements**: 7.1, 7.7
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/redpack/mapper.ts`
  - **Done when**: Unit tests cover mapping.
  - **Complexity**: M

- [~] 58.9 Redpack error normalization
  - **Requirements**: 7.5
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/redpack/errors.ts`
  - **Done when**: Categories mapped.
  - **Complexity**: S

- [~] 58.10 Redpack fixtures
  - **Requirements**: 29.1
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/redpack/fixtures/*.json`
  - **Done when**: Fixture suite committed.
  - **Complexity**: S

- [ ]* 58.11 Redpack integration tests against sandbox
  - **Requirements**: 7.1, 7.5, 10.4, 11.1
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/redpack/tests/integration/redpack.int-spec.ts`
  - **Done when**: Suite green when `REDPACK_SANDBOX=1`.
  - **Complexity**: L

### P5.4 Adapter-pattern invariant verification

- [~] 59.1 Run `carrier-interface-compliance` hook across P5 adapters
  - **Description**: Verify the hook's invariant held for each of Estafeta, DHL, Redpack: only files under `modules/carriers/adapters/<code>/` were modified, plus two rows (`carrier`, `carrier_service`) inserted in migration. Fail the review if any adapter PR touched shared code.
  - **Requirements**: 7.9, 36.3
  - **Design refs**: §8.4
  - **Files/paths**: `apps/api/src/modules/carriers/adapters/*`, `.kiro/hooks/carrier-interface-compliance.kiro.hook`
  - **Done when**: Audit script confirms the invariant for all three adapters.
  - **Complexity**: S

### P5.5 Phase 5 checkpoint

- [~] 60.1 Phase 5 checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise. Verify design §7 Phase 5 gate: adapter pattern holds — three new carriers added with zero core changes; a cross-carrier quote returns options from at least 3 live carriers within the 5s budget.
  - **Complexity**: S

---

## Phase 6 — Reports + audit viewer

> Goal (design §7 Phase 6): cost / billing / movements reports with CSV+XLSX export; audit log viewer with filters. Requirements P6: 16, 17.

### P6.1 Report service

- [~] 61.1 `ReportService.costReport`
  - **Description**: Aggregation query over `Shipment + BalanceMovement` filtered by `dateRangeFrom`, `dateRangeTo`, `accountId (SUBTREE scope)`, `carrierServiceId`. Group by carrier and status.
  - **Requirements**: 16.1, 16.4
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/reports/services/cost-report.service.ts`
  - **Done when**: Unit test asserts aggregation on a seeded dataset.
  - **Complexity**: L

- [~] 61.2 `ReportService.billingReport`
  - **Description**: Aggregation over `CfdiInvoice + CfdiLine` with subtree-scoped accounts.
  - **Requirements**: 16.1, 16.4
  - **Files/paths**: `apps/api/src/modules/reports/services/billing-report.service.ts`
  - **Done when**: Unit test green on seeded data.
  - **Complexity**: L

- [~] 61.3 `ReportService.movementsReport`
  - **Description**: Aggregation over `BalanceMovement` grouped by kind and account.
  - **Requirements**: 16.1, 16.4
  - **Files/paths**: `apps/api/src/modules/reports/services/movements-report.service.ts`
  - **Done when**: Unit test green on seeded data.
  - **Complexity**: M

- [~] 61.4 CSV + XLSX export
  - **Description**: Streamable CSV with `csv-stringify`; XLSX via `exceljs`. Streaming to avoid buffering large datasets.
  - **Requirements**: 16.2
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/reports/services/export.service.ts`, `apps/api/src/modules/reports/controllers/reports.controller.ts`
  - **Done when**: 100k-row export produces a valid XLSX.
  - **Complexity**: L

### P6.2 Materialized views + refresh jobs

- [~] 62.1 Materialized view `v_monthly_shipment_rollup`
  - **Description**: Precomputed per-account monthly aggregations (shipments total, in-transit, delivered, monthly cost). Refreshed nightly at `0 4 * * *` via `REFRESH MATERIALIZED VIEW CONCURRENTLY`.
  - **Requirements**: 16.3
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/prisma/migrations/*_mv_monthly_rollup/`, `apps/api/src/modules/reports/workers/refresh-mv.processor.ts`
  - **Done when**: View exists; nightly job logs a successful refresh.
  - **Complexity**: L

- [~] 62.2 Materialized view `v_account_subtree`
  - **Description**: Precomputed `(account_id, descendant_account_id)` pairs for subtree membership. Refreshed on hierarchy change (listens to `AccountMovedEvent` via outbox).
  - **Requirements**: 16.4, 5.9
  - **Design refs**: §2.1, §3.3
  - **Files/paths**: `apps/api/prisma/migrations/*_mv_account_subtree/`, `apps/api/src/modules/accounts/workers/refresh-subtree-mv.processor.ts`
  - **Done when**: Moving a subtree refreshes the view within seconds.
  - **Complexity**: L

### P6.3 Audit log viewer UI

- [~] 63.1 Audit log viewer feature slice
  - **Description**: `apps/web/src/features/audit-log/`. Paginated list filtered by actor, action, target type, target id, date range. Guarded by `audit.log.read`. Shows `before` / `after` JSON diff for structural changes.
  - **Requirements**: 17.1, 17.2, 5.7
  - **Design refs**: §6.10
  - **Files/paths**: `apps/web/src/features/audit-log/views/AuditLogView.vue`, `apps/web/src/features/audit-log/components/{AuditRow,DiffViewer,Filters}.vue`, `apps/api/src/modules/audit/controllers/audit.controller.ts`
  - **Done when**: Editing a rate produces a row with a readable diff.
  - **Complexity**: L

### P6.4 Phase 6 checkpoint

- [~] 64.1 Phase 6 checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise. Verify design §7 Phase 6 gate: three reports exportable as CSV + XLSX, audit viewer surfaces the entire history for any account in the caller's subtree.
  - **Complexity**: S

---

## Phase 7 — Shopify integration

> Goal (design §7 Phase 7): Shopify OAuth install, order sync, auto-fulfillment rules, status sync-back. Requirements P7: 19.

### P7.1 OAuth install flow

- [~] 65.1 Shopify OAuth install endpoints
  - **Description**: `GET /shopify/install` initiates OAuth; callback `GET /shopify/oauth/callback` exchanges code for access token and persists it per account. Scope `read_orders`, `write_fulfillments`, `read_products`.
  - **Requirements**: 19.1
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/shopify/controllers/oauth.controller.ts`, `apps/api/src/modules/shopify/services/oauth.service.ts`, `apps/api/prisma/migrations/*_shopify_install/`
  - **Done when**: Dev store install completes; token persisted.
  - **Complexity**: L

### P7.2 Orders webhook + sync job

- [~] 66.1 `orders/create` webhook handler with HMAC validation
  - **Description**: `POST /shopify/webhooks/orders-create`. Validate HMAC signature. Enqueue `order-sync` BullMQ job with order payload.
  - **Requirements**: 19.2, 23.1
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/shopify/controllers/webhooks.controller.ts`, `apps/api/src/modules/shopify/services/hmac-verifier.service.ts`
  - **Done when**: Signed payload accepted, unsigned rejected with 400.
  - **Complexity**: M

- [~] 66.2 Order-sync BullMQ job
  - **Description**: Consumer converts a Shopify order into a `Shipment` draft: map addresses, package dimensions (fallback to product dimensions), declared value. Persist `ShopifyOrder { id, accountId, shopifyOrderId, rawPayload, shipmentId? }`.
  - **Requirements**: 19.3
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/shopify/workers/order-sync.processor.ts`, `apps/api/src/modules/shopify/services/order-mapper.service.ts`
  - **Done when**: Integration test with a sample Shopify order produces a draft shipment.
  - **Complexity**: L

### P7.3 Carrier selection rule engine

- [~] 67.1 Rule model + editor API
  - **Description**: `CarrierSelectionRule { id, accountId, priority, predicate jsonb, carrierServiceId, active }`. Predicate DSL over order fields: `destinationCountry == 'MX'`, `weightKg < 5`, `subtotal >= 1000`. First matching rule wins.
  - **Requirements**: 19.3
  - **Design refs**: §3.3
  - **Files/paths**: `apps/api/src/modules/shopify/services/carrier-selection.service.ts`, `apps/api/src/modules/shopify/controllers/rules.controller.ts`
  - **Done when**: Rule evaluation is pure and unit-tested.
  - **Complexity**: L

- [~] 67.2 Auto-quote + auto-fulfillment pipeline
  - **Description**: After order sync, evaluate rule engine; if a rule matches, run quoting restricted to that carrier and auto-materialize a shipment. Audit action `shopify.auto-fulfill`.
  - **Requirements**: 19.3, 17.1
  - **Design refs**: §3.3, §3.5
  - **Files/paths**: `apps/api/src/modules/shopify/services/auto-fulfill.service.ts`
  - **Done when**: Integration test from synthetic order to `Shipment.PURCHASED` succeeds.
  - **Complexity**: XL

### P7.4 Status sync back to Shopify

- [~] 68.1 `shipment.in_transit` → Shopify fulfillment update
  - **Description**: Outbox consumer on `shipment.in_transit` calls Shopify Admin API to create/update the fulfillment with `tracking_number` and `tracking_company`.
  - **Requirements**: 19.4
  - **Design refs**: §3.3, §3.5
  - **Files/paths**: `apps/api/src/modules/shopify/workers/fulfillment-update.processor.ts`
  - **Done when**: Dev store shows the fulfillment with tracking within seconds.
  - **Complexity**: L

### P7.5 Phase-7 Kiro artifacts

- [~] 69.1 Skill `shopify-integration.md`
  - **Requirements**: 34.3
  - **Design refs**: §3.3, §8.2
  - **Files/paths**: `.kiro/skills/shopify-integration.md`
  - **Done when**: Trigger keywords: `shopify`, `order`, `fulfillment`, `webhook`.
  - **Complexity**: S

- [~] 69.2 Power `shopify-dev-store`
  - **Description**: MCP wrapper for spinning synthetic orders and fulfillments against a Shopify development store.
  - **Requirements**: 35.2
  - **Design refs**: §8.3
  - **Files/paths**: `.kiro/powers/shopify-dev-store/POWER.md`, `.kiro/powers/shopify-dev-store/mcp.json`
  - **Done when**: Agent can create test orders through the power.
  - **Complexity**: M

### P7.6 Phase 7 checkpoint

- [~] 70.1 Phase 7 checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise. Verify design §7 Phase 7 gate: a Shopify order triggers auto-quote + auto-fulfillment and the fulfillment is visible in the Shopify admin with the tracking number.
  - **Complexity**: S

---

## Phase 8 — i18n data expansion

> Goal (design §7 Phase 8): add US + en-US + USD, then Colombia and Brazil as pure data additions; introduce cross-currency FX records; complete en-US translations. Requirements P8: 27 (i18n data expansion).

### P8.1 US + en-US + USD

- [~] 71.1 Seed US country with tax profile schema
  - **Description**: Insert `country.US` with `taxProfileSchema` requiring `ein`, `legalName`. Insert `currency.USD` and `locale.en-US`. No code migration (Requirement 27.5).
  - **Requirements**: 27.4, 27.5
  - **Design refs**: §2.1, §1.17
  - **Files/paths**: `apps/api/prisma/seed.ts`, `apps/api/prisma/data/countries/us.json`
  - **Done when**: Seeding inserts rows; a US tax profile passes validation.
  - **Complexity**: S

### P8.2 Colombia + Brazil

- [~] 72.1 Seed CO + BR countries with tax profile schemas
  - **Description**: Insert `country.CO` (NIT, razón social), `currency.COP`, `locale.es-CO`. Insert `country.BR` (CNPJ, razão social), `currency.BRL`, `locale.pt-BR`. Pure data additions.
  - **Requirements**: 27.4, 27.5
  - **Design refs**: §2.1, §1.17
  - **Files/paths**: `apps/api/prisma/data/countries/co.json`, `apps/api/prisma/data/countries/br.json`
  - **Done when**: Seeding inserts rows; each locale registers at boot.
  - **Complexity**: S

### P8.3 Cross-currency FX handling

- [~] 73.1 `FxRate` model + timestamped records
  - **Description**: Model `FxRate { id, fromCurrency, toCurrency, rate: decimal(20, 10), fetchedAt, source }`. One row per pair per day (unique `(from, to, DATE(fetchedAt))`).
  - **Requirements**: 27.7
  - **Design refs**: §1.18, §2.1
  - **Files/paths**: `apps/api/prisma/migrations/*_fx_rate/`, `apps/api/src/modules/i18n/services/fx-rate.service.ts`
  - **Done when**: Migration applies; service supports lookup by date.
  - **Complexity**: M

- [~] 73.2 FX-aware `Money.convert` operation
  - **Description**: Explicit conversion helper `Money.convert(money, toCurrency, fxRate)` that requires the `FxRate` record as an argument (never implicit). Any Money arithmetic in the domain that would mix currencies must go through this function.
  - **Requirements**: 27.7
  - **Design refs**: §1.18
  - **Files/paths**: `apps/api/src/core/money/money.ts`, `apps/api/src/core/money/convert.ts`
  - **Done when**: Unit tests cover conversion, identity (same-currency returns the same value), and rejection of missing `FxRate`.
  - **Complexity**: M

### P8.4 en-US translation catalog

- [~] 74.1 Complete `apps/web/src/locales/en-US.json`
  - **Description**: Translate every key present in `es-MX.json`. Run `i18n-key-extraction` hook (27.14) to ensure no missing keys. Add a CI check that fails if a key exists in one locale but not the other.
  - **Requirements**: 27.1, 27.2
  - **Design refs**: §1.17
  - **Files/paths**: `apps/web/src/locales/en-US.json`, `apps/web/scripts/locale-parity-check.mjs`
  - **Done when**: Parity script passes.
  - **Complexity**: L

### P8.5 Phase 8 checkpoint

- [~] 75.1 Phase 8 checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise. Verify design §7 Phase 8 gate: switching the UI to en-US works across every screen; a US account can be created with a valid US tax profile; FX records are honored by the money type.
  - **Complexity**: S

---

## Phase 9 — Scale hardening

> Goal (design §7 Phase 9): partition hot tables, enable PostgreSQL RLS as defense-in-depth, migrate to AWS Fargate + RDS. Requirements P9: 23.10 (RLS), 28 (Scalability).

### P9.1 Partition shipment + tracking_event

- [~] 76.1 Migrate `shipment` to monthly partitions by `createdAt`
  - **Description**: Convert `shipment` to a partitioned parent table. Create monthly partitions starting from the project epoch (e.g., 2024-01) to now+1. Migration script preserves existing rows. `pg_partman` scheduled for rolling partitions.
  - **Requirements**: 28.4
  - **Design refs**: §1.5
  - **Files/paths**: `apps/api/prisma/migrations/*_partition_shipment/`, `ops/postgres/pg_partman.sql`
  - **Done when**: Partition pruning visible in `EXPLAIN` for date-range queries.
  - **Complexity**: XL

- [~] 76.2 Migrate `tracking_event` to monthly partitions by `receivedAt`
  - **Requirements**: 28.4
  - **Design refs**: §1.5
  - **Files/paths**: `apps/api/prisma/migrations/*_partition_tracking_event/`
  - **Done when**: Same as 76.1, applied to `tracking_event`.
  - **Complexity**: XL

### P9.2 PostgreSQL Row-Level Security

- [~] 77.1 Enable RLS on tenant-scoped tables
  - **Description**: `ALTER TABLE <t> ENABLE ROW LEVEL SECURITY` + policy reading `current_setting('app.account_scope', true)`. Tables: `account`, `user`, `shipment`, `quote`, `quote_option`, `label`, `tracking_event`, `balance`, `balance_movement`, `cfdi_invoice`, `cfdi_line`, `tax_profile`, `audit_log`, rate overrides.
  - **Requirements**: 23.10
  - **Design refs**: §1.5, §3.4
  - **Files/paths**: `apps/api/prisma/migrations/*_row_level_security/`, `apps/api/src/infra/prisma/set-account-scope.middleware.ts`
  - **Done when**: Running a query with missing GUC returns zero rows by default (fail-closed).
  - **Complexity**: XL

- [~] 77.2 Per-request GUC middleware
  - **Description**: Prisma middleware that sets `app.account_scope` to the caller's subtree id list for the duration of the connection checkout. Resets after the request.
  - **Requirements**: 23.10, 28.1
  - **Design refs**: §1.5
  - **Files/paths**: `apps/api/src/infra/prisma/set-account-scope.middleware.ts`, `apps/api/src/infra/prisma/prisma.service.ts`
  - **Done when**: Tenant-scoped integration test still passes with RLS enabled and application layer untouched.
  - **Complexity**: L

### P9.3 Migration from Fly.io to AWS

- [~] 78.1 IaC: Terraform or CDK for AWS base stack
  - **Description**: Terraform (or CDK) stack creating: VPC with private subnets + NAT, Fargate cluster, ALB, ECR repositories, CloudWatch log groups, RDS PostgreSQL 16 multi-AZ with PITR enabled, ElastiCache for Redis, S3 bucket, secrets in AWS Secrets Manager.
  - **Requirements**: 23.7, 23.8, 28.5
  - **Design refs**: §1.13
  - **Files/paths**: `ops/terraform/*.tf` (or `ops/cdk/*.ts`), `ops/terraform/README.md`
  - **Done when**: `terraform apply` (or `cdk deploy`) provisions a running staging environment.
  - **Complexity**: XL

- [~] 78.2 Fargate service definitions for API + worker
  - **Description**: Task definitions for `api` and `worker`. Use ECR image. Health-check on `/readyz`. Autoscaling based on CPU and request count.
  - **Requirements**: 28.2, 28.5
  - **Design refs**: §1.13
  - **Files/paths**: `ops/terraform/fargate.tf`, `ops/terraform/autoscaling.tf`
  - **Done when**: Staging serves traffic through the ALB.
  - **Complexity**: L

- [~] 78.3 VPC peering / PrivateLink for PAC + payment webhooks
  - **Description**: Private networking paths to Finkok and SW Sapien (where supported) and a VPC endpoint for Stripe / Mercado Pago outbound where applicable. Else a NAT egress-only policy with IP allowlist.
  - **Requirements**: 23.7, 23.8
  - **Design refs**: §1.13
  - **Files/paths**: `ops/terraform/networking.tf`
  - **Done when**: PAC and payment calls succeed from the VPC without traversing the public internet unnecessarily.
  - **Complexity**: L

### P9.4 SOC 2 readiness checklist

- [~] 79.1 SOC 2 readiness checklist + evidence folder
  - **Description**: Checklist task covering: access-control review cadence, change-management (Conventional Commits + PRs + hooks), vulnerability management (Dependabot + Snyk), incident response runbook, backup restore drill (37.2), encryption-at-rest on RDS + S3, encryption-in-transit everywhere, audit log retention, vendor review table.
  - **Requirements**: 23.*, 24.4
  - **Design refs**: §1.13, §8.1 (`security-baseline.md`)
  - **Files/paths**: `ops/compliance/soc2-readiness.md`, `ops/compliance/evidence/README.md`
  - **Done when**: Checklist filled; evidence links complete.
  - **Complexity**: L

### P9.5 Phase 9 checkpoint

- [~] 80.1 Phase 9 checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise. Verify design §7 Phase 9 gate: RLS is enabled and cross-tenant property still green; `shipment` and `tracking_event` queries prune by partition; a staging environment runs on AWS Fargate + RDS + ElastiCache.
  - **Complexity**: S

---

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP. They are predominantly unit, integration, and property-based tests.
- Each task references specific acceptance criteria (by number) and design sections for traceability.
- Checkpoints (P0.14, P1.14, P2.10, P3.8, P4.9, P5.5, P6.4, P7.6, P8.5, P9.5) ensure incremental validation at the boundary of each phase.
- All 13 correctness properties from `requirements.md` are covered by dedicated PBT tasks, each tagged `Feature: yadron-platform, Property N` and configured for ≥ 100 iterations: Property 1 (9.3, 22.6), Property 2 (9.4), Property 3 (19.6, 20.8), Property 4 (19.7), Property 5 (19.8), Property 6 (4.2), Property 7 (4.2), Property 8 (15.3), Property 9 (9.8), Property 10 (39.4), Property 11 (7.3), Property 12 (53.1), Property 13 (21.9).
- Every carrier adapter (FedEx P2, Estafeta + DHL + Redpack P5) follows the same 11-sub-task breakdown: scaffold, auth/client, `quote`, `purchaseLabel`, `cancelLabel`, `fetchTracking`, `parseWebhook`, mapper, error normalization, fixtures, integration tests.
- Kiro artifacts (Steering × 12, Skills × 11, Powers × 9, Hooks × 13) are added across the phases as their triggering capability comes online, matching design §8 and Requirements 33–36.

## Task Dependency Graph

The cross-phase dependency graph below shows the coarse execution order. Within each phase, the tasks are ordered top-to-bottom with later numbers depending on earlier ones unless explicitly called out.

```mermaid
graph TD
    P0[Phase 0: Foundation]
    P1[Phase 1: Hierarchy + Quoting + Rates]
    P2[Phase 2: FedEx + Tracking]
    P3[Phase 3: Payments + Balance + Dark Mode]
    P4[Phase 4: CFDI + PAC + Tax Profiles]
    P5[Phase 5: Estafeta + DHL + Redpack]
    P6[Phase 6: Reports + Audit Viewer]
    P7[Phase 7: Shopify]
    P8[Phase 8: i18n Data Expansion]
    P9[Phase 9: Scale Hardening]

    P0 --> P1
    P1 --> P2
    P1 --> P6
    P1 -. partial .-> P7
    P2 --> P3
    P2 --> P5
    P3 --> P4
    P4 --> P6
    P4 --> P7
    P1 --> P8
    P2 --> P8
    P3 --> P8
    P4 --> P8
    P5 --> P8
    P6 --> P8
    P7 --> P8
    P3 --> P9
```

### Critical path per phase

- **Phase 0 critical path**: monorepo scaffold (1.1) → Prisma baseline + ltree + permissions migrations (3.1 → 3.5 → 3.8) → auth module (8.*) → permissions module (9.*) → frontend + permission guards (10.*) → CI/CD + Docker + Fly + PgBouncer + Upstash (12.*) → baseline Steering / Powers / Hooks (13.*). Everything else in P0 (core kernel 4.*, infra 5.*, audit 6.*, outbox 7.*, design system 11.*) is parallelizable against this spine once the monorepo and Prisma exist.
- **Phase 1 critical path**: accounts/hierarchy module (15.*) → users (16.*) → addresses (17.*) → carriers abstraction + catalog + rate cards (18.*) → rates resolver (19.*) → quoting (20.*) → shipments scaffold with outbox + compensation (21.*) → permissions full admin surface (22.*) → frontend feature slices for onboarding, quoting, dashboard, backoffice rates, admin roles (25.*) → E2E smoke suite (26.*) → Skills + additional Hooks + checkpoint (27.*, 28.*).
- **Phase 2 critical path**: FedEx adapter (29.*) → shipment lifecycle live with FedEx (30.*) → tracking module (31.*) → WebSocket gateway and FE tracking stream (32.*) → label storage + download (33.*) → tracking screen (34.*) → cross-tenant contract re-run (35.*) → availability hardening (37.*). Kiro artifacts (36.*) run alongside once FedEx is live.
- **Phase 3 critical path**: Balance module (39.*) → Payment gateway abstraction + adapters (40.*) → top-up flow API + UI (41.*) → webhook handlers + balance credit (42.*) → wire real balance into shipment purchase (43.*) → dark-mode activation and QA (44.*). Payment Skills + Powers (45.*) sit alongside the gateway work.
- **Phase 4 critical path**: Tax profile CRUD + validation (47.*) → tax profile resolver (48.*) → PAC port + Finkok + SW Sapien (49.*) → CFDI models (50.1) → per-shipment and consolidated issuance (50.2, 50.3) → PENDING retry flow (50.4) → cancellation (50.5) → invoice-frequency inheritance (51.*) → invoices UI (52.*) → immutability PBT (53.*) → Kiro artifacts (54.*).
- **Phase 5 critical path**: each of Estafeta (56.*), DHL (57.*), and Redpack (58.*) is independent of the others and can ship in parallel. The adapter-pattern invariant check (59.*) runs once all three are merged.
- **Phase 6 critical path**: report services (61.*) → materialized views + refresh jobs (62.*) → audit log viewer UI (63.*).
- **Phase 7 critical path**: OAuth install (65.*) → orders webhook + sync job (66.*) → carrier selection rules + auto-fulfill (67.*) → status sync back (68.*). Skill + Power (69.*) in parallel with the core work.
- **Phase 8 critical path**: seed US + Colombia + Brazil countries (71.*, 72.*) → FX model + `Money.convert` (73.*) → en-US catalog parity (74.*).
- **Phase 9 critical path**: partition `shipment` + `tracking_event` (76.*) → RLS enablement + GUC middleware (77.*) → AWS IaC base stack → Fargate services → private networking (78.*) → SOC 2 readiness (79.*). RLS (77.*) can start in parallel with partitioning (76.*); AWS migration (78.*) requires both to be stable first.

---

## Workflow Completion

This design-first workflow is complete: the full roadmap (requirements, design, tasks) is now on disk. Implementation does not start from this workflow; it starts when the user opens `tasks.md` and clicks "Start task" next to a task item.
