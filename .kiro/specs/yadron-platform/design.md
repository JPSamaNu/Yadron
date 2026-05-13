# Design Document: Yadron Platform

> Multi-carrier shipping platform for Mexico, architected for international scale. Built by a solo developer in permanent collaboration with an AI agent. Every decision in this document optimizes for two things simultaneously: (1) human navigability at scale, (2) AI-friendliness — minimizing the context a Kiro agent needs to load to work on any given feature.
>
> This document IS the architectural contract. Any developer or AI agent should be able to onboard by reading it alone.

---

## Table of Contents

- [Section 0 — Open Questions & Assumptions](#section-0--open-questions--assumptions)
- [Section 1 — Technical Decision Log](#section-1--technical-decision-log)
- [Section 2 — Data Architecture](#section-2--data-architecture)
- [Section 3 — System Modules](#section-3--system-modules)
- [Section 4 — Folder Structure](#section-4--folder-structure)
- [Section 5 — Code Conventions](#section-5--code-conventions)
- [Section 6 — Design System Spec](#section-6--design-system-spec)
- [Section 7 — Development Roadmap by Phase](#section-7--development-roadmap-by-phase)
- [Section 8 — Kiro Agent Context Architecture](#section-8--kiro-agent-context-architecture)

---

## Section 0 — Open Questions & Assumptions

The requirements contain several implicit ambiguities. Each is stated here with the assumption being taken and the section where the consequence is encoded. Any assumption contradicted later should trigger an explicit spec revision, not silent drift.

### 0.1 Ambiguities surfaced from the brief

| # | Ambiguity | Assumption taken | Reversible? |
|---|-----------|------------------|-------------|
| Q1 | "Account hierarchy is unbounded depth" conflicts with typical product needs (reporting, UI breadcrumbs). | Unbounded at the data layer (PostgreSQL `ltree`). UI enforces a **soft** limit of 6 levels with a warning — configurable per tenant. Reports aggregate using `ltree` ancestor queries, not precomputed rollups. | Yes — lifting the UI cap is a config flip. |
| Q2 | "Parent controls whether sub-users use parent's or their own tax data" — inheritance is unclear when sub-user has no tax data and parent revokes sharing mid-flow. | Tax-data resolution at **invoice issuance time** walks the hierarchy upward until it finds the first ancestor whose `tax_data_sharing_policy = 'SHARE_DOWN'` AND has complete `TaxProfile`. If none found, block the CFDI issuance with a named error code (`TAX_PROFILE_UNAVAILABLE`). Past invoices are **immutable** — they keep the tax profile snapshot they were issued with. | Yes — inheritance policy is per-edge, swappable without migration. |
| Q3 | "Roles are presets. Master without a permission is denied." — does a role grant permissions additively, or does a user-level override win? | Resolution order is explicit and total: (1) `user_permissions` explicit DENY → denied; (2) `user_permissions` explicit ALLOW → allowed; (3) union of all `role_permissions` from assigned roles → allowed if any grants; (4) default → denied. This makes "Master without permission X" denied by construction if `permissions` lacks the grant for that role. | Yes — resolution is a pure function, replaceable. |
| Q4 | "Credit vs prepaid modality" — credit means negative balance OK up to a limit, prepaid means hard-stop at zero. | Each account has `billing_modality ∈ {PREPAID, CREDIT}` and `credit_limit: NUMERIC(14,4) NULL`. Prepaid = reject label purchase if `balance < label_cost`. Credit = reject if `balance - label_cost < -credit_limit`. Both modes audit every balance movement. | Yes — modality is a per-account attribute. |
| Q5 | "Flexible CFDI invoicing (per-shipment / daily / weekly / monthly)" — does "per-shipment" mean one CFDI per label? That would be expensive and unusual at scale. | Yes, per-shipment is literal: **one CFDI per label purchased**, issued asynchronously right after payment clears. "Daily/weekly/monthly" produce **one consolidated CFDI** (`uso_cfdi = G03 Gastos en general`, `forma_pago = 99 Por definir`) listing all shipments in the period. Invoice-frequency is a per-account setting with inheritance. | Yes — frequency setting is per-account. |
| Q6 | "Rate management with per-user/group overrides" — what happens when the same user is targeted by a group override AND a direct override? | Resolution order: (1) direct `user_rate_override` (most specific) → use; (2) `group_rate_override` for any group the user belongs to → use most-recent; (3) `account_rate_override` walking up the ltree ancestors → use nearest ancestor override; (4) fall back to `carrier_rate_card` × `margin_policy`. This is deterministic and cacheable. | Yes — all overrides are versioned. |
| Q7 | "International expansion" but "Mexico first" — do we ship with i18n ON at MVP, or bolt it on? | i18n infrastructure is present from commit 1 (translation keys in code, currency-aware money type, country table), but only `es-MX` locale and `MXN` currency are populated for Phase 1. Adding `en-US` is a data-only change later, not a code change. | Yes — pure additive. |
| Q8 | Carrier adapters — some carriers have APIs, some don't ("manual-rate carriers"). How are they reconciled behind the same interface? | The `ICarrierAdapter` interface is implemented by two adapter base classes: `ApiCarrierAdapter` (actually calls the carrier) and `ManualRateCarrierAdapter` (reads from a local rate table, stores intent, a human or a cron generates/prints labels out-of-band). From the domain's perspective they are indistinguishable. | Yes — adapters are swappable. |
| Q9 | "Permission-based, not role-based" — but most UIs show role selectors. How does UX handle a raw permission list? | Backoffice exposes both: a **Roles** CRUD (editing a role edits its permission set) and an **Advanced → per-user overrides** panel. 95% of admin work happens via roles; the override panel is the escape hatch. This keeps the *source of truth* permission-based without punishing the operator. | Yes — UX choice only. |
| Q10 | "Dashboard works for 2-shipment and 2,000-shipment users" — what changes at scale? | Layout stays the same, density adapts: below 10 shipments the dashboard shows a **"Getting Started"** empty-state card + the most recent shipments expanded. Above ~50 shipments it collapses empty-state + surfaces filter chips and the data grid gets sticky header + virtualized rows. Switch is automatic based on `shipmentCountLast30d`. | Yes — threshold is config. |
| Q11 | Deployment region — Mexico first but some providers (Stripe, Sentry) are US-hosted; PII/fiscal data needs care. | Application compute and DB live in a **Mexico-adjacent region** (Fly.io `qro` / `gdl` / `mia` fallback; AWS `us-east-1` is the migration target and is still latency-acceptable for MX from major metros). Only non-PII telemetry leaves that region. PII residency policy documented in `security-baseline.md`. | Reversible with a cold migration. |
| Q12 | Dark mode — requirement says "decide". | **Ship light mode only at MVP. Dark mode is Phase 3.** Reason: tokens are structured for it from day one, but polishing dark mode across a data-dense backoffice is a week of work that buys zero MVP value. | Yes — tokens already abstracted. |
| Q13 | "Generational leap beyond Envia.com / Pak2Go" — measurable? | Concretely: (a) quoting result visible in **< 5 seconds including carrier round-trips** (parallel fanout); (b) label purchase confirmation completable in **≤ 3 clicks** from quote; (c) tracking status updates push via WebSocket not polling; (d) backoffice rate editing is **inline, no modal**; (e) every error state has a *next action*, never a dead-end. | N/A — these are acceptance hooks. |

### 0.2 Non-negotiable constraints (confirmed from brief)

- Permission system is **source of truth**, roles are cosmetic groupings.
- Architecture must accept full scope (CFDI, hierarchy, carriers, payments, Shopify, i18n) without foundational rewrites, even though MVP ships only (1) user+hierarchy, (2) quoting, (3) rate admin.
- Solo developer + AI agent is the permanent team composition. Every structural decision is evaluated against "can the agent work on this feature by loading < N files into context".
- Mexico-first, multi-country-ready.
- OWASP Top 10 coverage, critical-action audit trail, least privilege everywhere.

### 0.3 Things explicitly out of scope for this document

- Marketing site / public landing page (will live in a separate repo).
- Mobile app (responsive web app is the mobile story for 18+ months).
- Warehouse / fulfillment / WMS features.
- Customs brokerage beyond what a carrier adapter natively offers.
- Real-time multi-user collaboration (nothing in the flows demands it).

---

## Section 1 — Technical Decision Log

Each decision follows the format: **Decision / Alternatives / Justification / Trade-offs**. This is the canonical log; later sections reference it by anchor.

### 1.1 Frontend framework → **Vue 3 + `<script setup>` + TypeScript**

- **Alternatives considered:** React + TypeScript; SvelteKit; Nuxt 3 (Vue metaframework).
- **Justification:** The product is a data-heavy CRUD + dashboard SPA with long-lived screens (backoffice grids, tracking, quoting). Vue 3's single-file-component model + `<script setup>` produces the lowest per-feature file count, which directly maps to "AI-friendliness — fewer files in context per feature". Template blocks with scoped slots are the natural fit for the design-system components (DataGrid, Form primitives). Reactivity via `ref`/`reactive` is simpler to explain to an AI agent than React's rules-of-hooks.
- **Trade-offs:**
  - Smaller ecosystem than React (mitigated: Radix-Vue and Reka-UI now provide parity headless primitives).
  - Talent pool for future hires is smaller than React, but MX market has strong Vue uptake and solo-dev constraint dominates this decision.
  - No React Server Components story if we ever need SSR-heavy SEO pages (not needed for a logged-in product).
- **Why not React:** React ships more escape hatches per feature (useEffect, useMemo, useCallback, ref forwarding, Suspense), each of which is a context-loading tax. The team is AI + 1 human; minimizing cognitive surface wins.
- **Why not SvelteKit:** Excellent runtime, but the component ecosystem for enterprise-grade data grids is thinner and the team can only afford battle-tested building blocks.

### 1.2 Build tool / dev server → **Vite 5**

- **Alternatives considered:** Turbopack, Webpack, Vite.
- **Justification:** Vite is Vue's first-class dev server, HMR is instant, build uses Rollup. Zero bespoke config needed for this stack.
- **Trade-offs:** None material at this scale.

### 1.3 Backend framework → **NestJS 10 + TypeScript** (confirmed)

- **Alternatives considered:** Fastify + bespoke structure; Hono; Express + manual DDD.
- **Justification:** NestJS is opinionated in the right places: DI container, module boundaries, guards/interceptors/pipes, clean request lifecycle. Opinionation is exactly what a solo-dev + AI pair benefits from — there is one obvious place for every concern.
- **Trade-offs:**
  - Decorator-heavy, some boilerplate. Accepted — boilerplate is *predictable*, which is what matters for AI agents.
  - Sligh performance cost vs. bare Fastify. Irrelevant at expected load (labels per second << 100 in year 1).
- **HTTP adapter:** `@nestjs/platform-fastify` (not Express). Faster, less memory, same API surface.

### 1.4 Database → **PostgreSQL 16** (confirmed)

- **Alternatives considered:** MySQL 8, SQLite (dev-only), CockroachDB.
- **Justification:** PostgreSQL gives us `ltree` (account hierarchy), `jsonb` (per-country tax profile shape without schema churn), `tstzrange` (tariff validity windows), partitioning (shipments by created month), logical replication (read replicas), row-level security (future tenant isolation). All critical to this domain.
- **Trade-offs:** Requires more operational maturity than MySQL. Mitigated by managed hosting (Supabase / Neon / RDS).

### 1.5 ORM → **Prisma 5** (primary) + raw SQL escape hatch via `$queryRaw`

- **Alternatives considered:** TypeORM, MikroORM, Drizzle, Kysely.
- **Justification:**
  - Prisma's schema file is the single source of truth. Migrations are auto-generated, deterministic, reviewable. That matters enormously when the AI agent needs to update the schema without breaking migration history.
  - Type safety is best-in-class — `prisma.shipment.findMany({...})` infers return types exactly.
  - The escape hatch (`$queryRaw` + `sql` tagged template) handles PostgreSQL-specific needs like `ltree` operators and CTEs for rate resolution.
- **Trade-offs:**
  - Prisma's client connection pool is per-instance; need a connection pooler (PgBouncer / Supabase pooler) in front of PG for serverless scale. **Decision: always use PgBouncer in transaction mode.**
  - `ltree` and some PG-specific types require `Unsupported("ltree")` in schema with manual getters — accepted.
  - No N+1 detection out of the box — enforced via eslint rule `prefer-prisma-include` and PR template checklist.

### 1.6 Monolith vs microservices → **Modular monolith**

- **Alternatives considered:** Distributed microservices; single-module monolith.
- **Justification:** Solo developer. Microservices are a tax the team cannot afford. Modular monolith (NestJS modules with strict inter-module contracts, no direct DB access across modules) buys us future extractability at zero upfront cost.
- **Trade-offs:**
  - Scaling the whole process even when only one module is hot. Acceptable for year 1. Horizontal scaling is stateless + DB-bound; can add replicas before refactoring.
  - Temptation to violate module boundaries. **Countermeasure:** ESLint boundaries rule (see Section 5) and a hook (`forbidden-import-check`, Section 8.4) that fails CI if module A imports module B's internals.
- **Rule of extraction:** A module becomes a separate deploy *only* when it has (a) different scaling profile, (b) different SLA, (c) a real operational reason. "Cleaner architecture" alone does not justify extraction.

### 1.7 Auth token strategy → **Access (JWT, 15min) + Refresh (opaque, rotated, 30d) in httpOnly cookies**

- **Alternatives considered:** All-JWT, session cookies, Auth0/Clerk managed.
- **Justification:**
  - Short-lived access JWT signed with `EdDSA` / `Ed25519` (fast verify, no private-key padding attacks). Carries `userId`, `accountId`, `scope`, `permVersion` (invalidates cache on permission change).
  - Opaque refresh token (random 256-bit) stored hashed in `refresh_tokens` table. On use, it is rotated (old one marked used, new one issued). Theft detection: using a rotated token invalidates the whole family and forces reauth.
  - Both cookies: `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/api`.
- **Trade-offs:**
  - Two cookies to manage on the frontend — accepted, it is standard.
  - CSRF mitigation for mutating endpoints: double-submit token (`X-CSRF-Token` header echoing `csrf` cookie value) on all non-GET routes.
- **Why not managed (Auth0/Clerk):** Cost at scale, vendor lock-in, compliance questions for MX PII residency, and the permission model here is more bespoke than any managed provider's role abstraction.

### 1.8 Multi-tenancy model → **Shared DB + `account_id` + row-level guards at repository layer**

- **Alternatives considered:** Schema-per-tenant, DB-per-tenant, PostgreSQL RLS policies.
- **Justification:**
  - Yadron is a multi-tenant B2B SaaS where "tenant" == root account. Hundreds of schemas would explode migration complexity; one DB per tenant is absurd at this scale.
  - Every tenant-scoped table carries `account_id` (UUID). The root account of each tenant is found by walking `ltree` up to the root.
  - Access is gated at the **repository layer** — not ad-hoc in services — via a `TenantScopedRepository` base class that injects the caller's accessible account IDs (derived from permission `data_scope`) into every query. Skipping this base class is a lint error.
  - **RLS as defense-in-depth, not primary gate.** Phase 2 enables PostgreSQL row-level security using a `current_setting('app.account_scope')` GUC populated per-request. Until then, repository guards are the single enforcement point, plus audit log.
- **Trade-offs:**
  - A bug in the repository base class = cross-tenant leak. Mitigated by (a) small surface area, (b) dedicated test suite that attempts cross-tenant reads as a contract test, (c) Phase-2 RLS backstop.
  - Noisy-neighbor risk in PG — mitigated by read replicas and query budgets.

### 1.9 Permission model → **Permissions (flat strings) + Roles (presets) + per-user ALLOW/DENY overrides + data-scope attribute**

Detailed in Section 2.4. Resolution order confirmed (Q3). Key points:

- Permission names are flat strings in a stable dotted namespace: `shipment.quote.create`, `shipment.label.purchase`, `backoffice.rates.edit`, `audit.log.read`. No wildcards in storage; wildcards only in UI presentation.
- Every permission has a `data_scope_policy ∈ {OWN, ACCOUNT, SUBTREE, GLOBAL}` indicating the default scope. A user's grant can override scope downward (never upward).
- `permVersion` on the user ticks on every permission change; JWTs carrying a stale version trigger a forced refresh.

### 1.10 Carrier adapter pattern → **Strategy + Registry + Anti-corruption layer**

- See Section 3.3 for interface. Key decisions:
  - One module per carrier (`src/modules/carriers/adapters/fedex`, `/estafeta`, `/dhl`, `/redpack`).
  - Each adapter implements `ICarrierAdapter`.
  - A `CarrierRegistry` (Nest provider) resolves adapter by `carrierCode`.
  - Error normalization: every adapter throws only `CarrierError` with a `code: CarrierErrorCode` enum. External SDK errors are caught and mapped.
  - Rate normalization: every adapter returns `CarrierQuote` with money in `{amount: bigint, currency: 'MXN'|'USD'|...}` — never floats.
  - Manual-rate carriers use `ManualRateCarrierAdapter` base class that reads from `carrier_rate_card` and `carrier_manual_rate` tables instead of hitting an API. Identical external contract.

### 1.11 PAC (CFDI provider) → **Finkok** primary, **SW Sapien** fallback

- **Alternatives considered:** Finkok, SW Sapien, Facturama, EDICOM.
- **Justification:**
  - Finkok has the deepest SDK coverage, well-documented REST + SOAP endpoints, sandbox that mirrors production, and solid uptime record.
  - SW Sapien (Sitio Web) is the fallback: used if Finkok is down or rate-limits us during mass consolidation runs. Facturama was close but its pricing scales worse at volume.
  - Our adapter (`ICfdiIssuer`) abstracts both; switching primary is a config flip.
- **Trade-offs:**
  - Two integrations to maintain. Accepted — fiscal availability is business-critical.
  - EDICOM would be more enterprise-grade but is overkill and expensive.

### 1.12 Payment gateway → **Stripe (cards, international) + Mercado Pago (cash / OXXO / SPEI)**

- **Alternatives considered:** Stripe-only, Conekta, Clip, OpenPay, PayPal.
- **Justification:**
  - Stripe for cards (best DX, Radar risk tooling, subscriptions later). Stripe supports MXN directly.
  - Mercado Pago for OXXO, SPEI, cash vouchers — the MX-specific payment rails Stripe doesn't cover well. Many MX SMB users will top up via OXXO.
  - Abstracted behind `IPaymentGateway`. Users pick their payment method; the service routes to the right gateway.
- **Trade-offs:**
  - Two reconciliation feeds to ingest. Accepted.
  - Conekta was competitive for MX-only but weaker international roadmap.
- **PCI:** neither Yadron server nor DB ever sees raw PAN. Stripe Elements / Mercado Pago Checkout iframe.

### 1.13 Deployment target → **Fly.io (MVP) → AWS Fargate + RDS (Phase 3+)**

- **Alternatives considered:** Vercel + Neon, AWS ECS, GCP Cloud Run, Railway, Render, bare-metal.
- **Justification:**
  - Fly.io: Mexico-adjacent region (`qro`), `fly launch` for the Nest app, Fly Postgres managed with HA option, zero Kubernetes overhead. Solo dev can ship on day 1.
  - AWS Fargate + RDS is the Phase 3 graduation once we need VPC peering, private networking for PAC/payment webhooks, and multi-AZ PG with point-in-time recovery.
  - Frontend: Cloudflare Pages (free tier, global edge, MX POPs in MEX city).
  - Queue/worker: separate Fly machine running BullMQ workers.
- **Trade-offs:**
  - Fly.io is less mature than AWS. Mitigated by "always restorable from daily logical backup to any PG host".
  - Moving from Fly to AWS later is a DNS + infra-as-code migration — not a code change, since everything is containerized.

### 1.14 Queue / async processing → **BullMQ (Redis-backed) + Nest `@nestjs/bullmq` integration**

- **Alternatives considered:** RabbitMQ, AWS SQS, Temporal, pg-boss.
- **Justification:**
  - BullMQ is the de facto standard in the Node ecosystem, battle-tested, good observability (Arena / Bull Board).
  - Redis (Upstash in Phase 1) is a component we need anyway for rate limiting and session blacklisting.
  - Jobs: CFDI issuance, carrier tracking polling (for carriers without webhooks), email/SMS notifications, consolidated invoice generation, rate-card import, Shopify order sync.
- **Trade-offs:**
  - Redis is not durable by default — mitigated by Upstash persistence + idempotent job design (every job keyed by `idempotencyKey`).
  - Not transactional-outbox by default; outbox pattern implemented manually via `outbox_event` table + a BullMQ producer job that drains it. See Section 3.5.

### 1.15 Caching strategy → **Three-layer: in-memory LRU → Redis → Postgres**

- **Alternatives considered:** Redis only, none.
- **Justification:**
  - In-memory LRU (`lru-cache`): per-process cache for stable lookups (currencies, permission definitions). TTL 5 min, size bounded.
  - Redis: cross-process cache for per-user permission resolution (`perm:<userId>:v<permVersion>`), carrier rate card reads, idempotency keys. TTL 1 hour max.
  - Postgres materialized views: `v_account_subtree` (refreshed on hierarchy change), `v_monthly_shipment_rollup` (refreshed nightly).
- **Trade-offs:**
  - Cache invalidation is the classic hard problem — mitigated by versioned keys (`permVersion`) so we never evict, we just let TTL expire.

### 1.16 Observability stack → **OpenTelemetry (traces + logs) → Grafana Cloud (free tier → paid)**

- **Alternatives considered:** Datadog, New Relic, Sentry-only, ELK.
- **Justification:**
  - OTEL is vendor-neutral — Grafana today, anything tomorrow.
  - Sentry (free tier) layered on for error tracking (better ergonomics than raw traces for exceptions).
  - Logs structured as JSON via `pino`. `traceId` + `spanId` + `userId` + `accountId` on every log line.
- **Trade-offs:** Multiple tools to glance at. Mitigated by Grafana dashboards consolidating.

### 1.17 i18n strategy → **`vue-i18n` + ICU messages + per-country tax config table**

- **Alternatives considered:** raw string maps, FormatJS only.
- **Justification:**
  - `vue-i18n` v9 is the canonical Vue 3 solution. ICU support handles plurals/genders correctly.
  - All user-facing strings live in `src/locales/<locale>.json`. ESLint rule `no-hardcoded-strings` fails on literal strings in templates.
  - Backend error codes are enums; i18n happens on the frontend by mapping `error.code → message`. Backend never speaks to the end user's language directly.
  - Per-country config (fiscal fields, date format, tax IDs) in `country` table `jsonb` column.
- **Trade-offs:** Two translation surfaces (backend error-code catalog + frontend string tables). Accepted — keeps the boundary clean.

### 1.18 Currency handling → **`Money` type = `{ amount: bigint (minor units), currency: ISO-4217 string }`. Never `number`.**

- **Alternatives considered:** `number` (floats), `string`, `decimal.js`.
- **Justification:**
  - Floats are disqualified on day 1. Float math for money causes real losses in real systems.
  - `bigint` of minor units (centavos for MXN, cents for USD) is exact, serializable, and sortable.
  - Currency is carried explicitly — exchange rates are explicit events with a timestamp, never implicit.
- **Trade-offs:** JSON doesn't serialize `bigint` natively — our `JsonSerializer` converts to `string` on the wire, back to `bigint` in TypeScript. DTO layer hides this.
- **Storage:** PostgreSQL `NUMERIC(18, 4)` for DB columns (compatible with bigint minor-units after multiplication by 10000 — allows sub-cent precision for tariff computation).

### 1.19 Testing strategy → **Pyramid: unit (Jest, high coverage) → integration (Testcontainers PG) → E2E (Playwright, smoke only) + property-based where math matters**

- **Unit tests** (Jest): pure functions, services, permission resolution, rate resolution, hierarchy walks. Target: 85% line coverage on `core/` and `modules/*/domain/` packages. `packages/ui` components covered with Vitest + Vue Test Utils.
- **Integration tests** (Jest + Testcontainers): boot a real Postgres + Redis in Docker for every module's repository contracts and for cross-tenant isolation contract tests. Target: 100% of repository classes.
- **E2E** (Playwright): 10-15 smoke scenarios that exercise the critical paths (login, quote, purchase label, top up, view invoice). Runs on every main-branch push.
- **Property-based testing** (fast-check) specifically for:
  - `resolveEffectiveRate()` — arbitrary override stacks must always produce deterministic, total-ordered results.
  - Permission resolver — deny always beats allow, resolution is a pure function of inputs.
  - Money arithmetic — addition/subtraction associative, never produces negative amounts where disallowed.
  - Account-hierarchy walk — `ancestorsOf(n)` is always a prefix of `path(n)`.
- **Trade-offs:** E2E is slow and flaky. We keep it tiny. The unit/integration split carries the weight.

### 1.20 Secrets management → **Doppler or 1Password CLI in dev, Fly.io secrets in prod, never committed**

Environment variables only surface through a single `ConfigModule` at boot. No service reads `process.env` directly (eslint rule `no-direct-env`).

### 1.21 API style → **REST + JSON. Versioned `/api/v1`. OpenAPI generated from NestJS decorators.**

- **Alternatives considered:** GraphQL, tRPC.
- **Justification:** REST is the lowest common denominator for external integrations (carriers, Shopify, partner APIs), the AI agent understands it natively, and OpenAPI generation gives us a typed frontend client via `openapi-typescript-codegen`. No GraphQL resolver maze.
- **Trade-offs:** Over-fetching on some screens. Mitigated by tailored list endpoints (`/shipments?include=tracking,label`).

---

## Section 2 — Data Architecture

### 2.1 Conceptual ER model (no SQL yet)

```mermaid
erDiagram
    COUNTRY ||--o{ ACCOUNT : "registered_in"
    COUNTRY ||--o{ TAX_PROFILE : "issued_by"
    CURRENCY ||--o{ ACCOUNT : "default_currency"

    ACCOUNT ||--o{ ACCOUNT : "parent_of (ltree)"
    ACCOUNT ||--o{ USER : "has"
    ACCOUNT ||--o| BALANCE : "owns"
    ACCOUNT ||--o{ BALANCE_MOVEMENT : "records"
    ACCOUNT ||--o{ TAX_PROFILE : "declares"
    ACCOUNT ||--o{ ADDRESS : "maintains"
    ACCOUNT ||--o{ SHIPMENT : "creates"
    ACCOUNT ||--o{ CFDI_INVOICE : "receives"
    ACCOUNT ||--o{ USER_RATE_OVERRIDE : "target_of"
    ACCOUNT ||--o{ ACCOUNT_RATE_OVERRIDE : "target_of"
    ACCOUNT ||--o{ USER_GROUP : "defines"

    USER ||--o{ REFRESH_TOKEN : "issues"
    USER ||--o{ USER_ROLE : "assigned"
    USER ||--o{ USER_PERMISSION : "overrides"
    USER }o--o{ USER_GROUP : "member_of"
    USER ||--o{ AUDIT_LOG : "actor_of"

    ROLE ||--o{ ROLE_PERMISSION : "grants"
    ROLE ||--o{ USER_ROLE : "assigned_to"
    PERMISSION ||--o{ ROLE_PERMISSION : "referenced_by"
    PERMISSION ||--o{ USER_PERMISSION : "referenced_by"

    CARRIER ||--o{ CARRIER_SERVICE : "offers"
    CARRIER ||--o{ CARRIER_CREDENTIAL : "secured_by"
    CARRIER_SERVICE ||--o{ CARRIER_RATE_CARD : "priced_by"
    CARRIER_RATE_CARD ||--o{ CARRIER_RATE_ROW : "contains"
    CARRIER_SERVICE ||--o{ USER_RATE_OVERRIDE : "overridden_by"
    CARRIER_SERVICE ||--o{ ACCOUNT_RATE_OVERRIDE : "overridden_by"
    CARRIER_SERVICE ||--o{ GROUP_RATE_OVERRIDE : "overridden_by"

    QUOTE ||--o{ QUOTE_OPTION : "enumerates"
    QUOTE_OPTION ||--o| SHIPMENT : "materialized_as"
    CARRIER_SERVICE ||--o{ QUOTE_OPTION : "priced_as"

    SHIPMENT ||--o| LABEL : "has"
    SHIPMENT ||--o{ TRACKING_EVENT : "emits"
    SHIPMENT }o--|| ADDRESS : "from"
    SHIPMENT }o--|| ADDRESS : "to"
    SHIPMENT ||--o{ PACKAGE : "contains"
    SHIPMENT }o--o| CFDI_INVOICE : "invoiced_on"

    BALANCE ||--o{ BALANCE_MOVEMENT : "logs"
    PAYMENT ||--o{ BALANCE_MOVEMENT : "causes"
    PAYMENT }o--|| ACCOUNT : "credits"

    CFDI_INVOICE ||--o{ CFDI_LINE : "itemizes"
    CFDI_INVOICE }o--|| TAX_PROFILE : "issued_under"

    OUTBOX_EVENT }o--|| ACCOUNT : "scoped_to"
    AUDIT_LOG }o--|| ACCOUNT : "scoped_to"
```

### 2.2 Multi-tenancy model

**Decision: shared DB, shared schema, `account_id` column on every tenant-scoped table, repository-layer enforcement, PostgreSQL RLS as Phase-2 defense-in-depth.**

- **Why not schema-per-tenant:** Prisma does not cleanly support dynamic schemas. Migrations would be N × deployments. Connection pooling fragmentation. Denied.
- **Why not DB-per-tenant:** Economically prohibitive at B2B SaaS scale. Only justified if a single tenant demanded residency isolation — we'd fork then, not before.
- **Why shared + `account_id`:**
  - Every query joins or filters on account scope via `TenantScopedRepository` (see Section 3.4).
  - Cross-tenant read contract test exists in every integration suite: "tenant A as actor attempts every list endpoint, asserts tenant B's rows are absent".
- **Root-of-tenant identification:** The *tenant* is the **root** of an `ltree` subtree. `account.path[0]` is always the tenant root. Data scoping queries reuse this for subtree walks.

### 2.3 Account hierarchy data model

**Decision: PostgreSQL `ltree` extension + nullable `parent_account_id` for quick traversal.**

- **Alternatives considered:**
  - **Adjacency list** (just `parent_id`): Easy writes, but "get all descendants" requires recursive CTE on every read — expensive at depth.
  - **Materialized path** (string like `/root/a/b`): Easy prefix queries, fragile on renames, no indexed ancestor search without custom operators.
  - **Closure table** (separate `ancestor → descendant` rows): Ideal query speed, expensive writes (N² on subtree move), explosion at scale.
  - **`ltree`** (PG-native): GiST-indexed, `@>` ancestor check is O(log n), subtree moves are a single column update, still supports `parent_id` if you want.
- **Chosen approach:** Add `path ltree` to `account`, indexed with GiST. Still keep `parent_account_id` for intuitive queries and FK integrity.

```typescript
// conceptual shape
type Account = {
  id: Uuid;
  path: Ltree;            // e.g. "root.branchA.leaf1"
  parentAccountId: Uuid | null;
  depth: number;           // denormalized, = nlevel(path)
  name: string;
  tenantRootId: Uuid;     // denormalized = account at path[0]
  taxDataSharingPolicy: 'SHARE_DOWN' | 'ISOLATE';
  billingModality: 'PREPAID' | 'CREDIT';
  creditLimit: MoneyAmount | null;
  defaultCurrencyCode: string;    // FK -> currency
  countryCode: string;             // FK -> country
  invoiceFrequency: 'PER_SHIPMENT' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'OFF';
  createdAt: timestamptz;
  disabledAt: timestamptz | null;
}
```

**Query patterns that matter:**

- **"All accounts in my subtree"**: `WHERE path <@ :myPath` (GiST-indexed).
- **"All my ancestors (walk up for tax resolution)"**: `WHERE path @> :myPath ORDER BY nlevel(path) DESC` returns self → root, walk until SHARE_DOWN.
- **"Move an account A under a new parent P"**: Inside a transaction, recompute `path` for A and every descendant (`UPDATE account SET path = :newPrefix || subpath(path, nlevel(:oldPrefix))`). Single statement, GiST index reindexes automatically.
- **"Depth limit check"**: `WHERE nlevel(path) < :maxDepth` — softly enforced by policy.

**Invariants (enforced in application + DB constraints):**

1. `path` starts with `tenantRootId::text::ltree`. Check constraint.
2. `parent_account_id IS NULL ⟺ path = id::text::ltree` (root has no parent; non-root has parent).
3. `depth = nlevel(path)`. Trigger.
4. An account cannot be moved under its own descendant. Trigger.

### 2.4 Permission system data model

This is the spine of the authorization system. Roles are presets (convenience), permissions are the source of truth.

```typescript
// ---------- tables (conceptual) ----------

type Permission = {
  id: Uuid;
  code: string;              // e.g. 'shipment.label.purchase'
  label: string;             // human label, i18n key in UI
  category: string;          // 'shipment' | 'backoffice' | 'audit' | 'account' | 'billing'
  defaultDataScope: 'OWN' | 'ACCOUNT' | 'SUBTREE' | 'GLOBAL';
  isDangerous: boolean;      // flags "destructive" permissions for UI warnings
}

type Role = {
  id: Uuid;
  accountId: Uuid;           // role exists within a tenant; null => system role
  code: string;              // 'owner' | 'admin' | 'operator' | 'viewer' | custom
  label: string;
  isSystem: boolean;          // system roles can't be deleted
}

type RolePermission = {
  roleId: Uuid;
  permissionId: Uuid;
  dataScope: 'OWN' | 'ACCOUNT' | 'SUBTREE' | 'GLOBAL';
}

type UserRole = {
  userId: Uuid;
  roleId: Uuid;
  assignedAt: timestamptz;
}

type UserPermission = {            // explicit override
  userId: Uuid;
  permissionId: Uuid;
  effect: 'ALLOW' | 'DENY';
  dataScope: 'OWN' | 'ACCOUNT' | 'SUBTREE' | 'GLOBAL';
  expiresAt: timestamptz | null;   // time-bounded grants allowed
  grantedByUserId: Uuid;            // for audit
}

type UserGroup = {                   // target group for rate overrides + bulk perms
  id: Uuid;
  accountId: Uuid;
  name: string;
}

type UserGroupMember = {
  userGroupId: Uuid;
  userId: Uuid;
}

type User = {
  id: Uuid;
  accountId: Uuid;
  email: string;               // unique per accountId
  passwordHash: string;         // Argon2id
  displayName: string;
  locale: string;
  permVersion: number;          // bumps on any permission change => JWT invalidation
  disabledAt: timestamptz | null;
  createdAt: timestamptz;
}
```

**Permission resolution (pure function — see Section 3.4 formal spec):**

Given a `userId` and a requested `permissionCode`:
1. If user is disabled → deny.
2. If any `UserPermission` row for (userId, permissionCode) with `effect='DENY'` and not expired → deny, return `{effect: DENY, scope: that row's scope}`.
3. If any `UserPermission` row for (userId, permissionCode) with `effect='ALLOW'` and not expired → allow with that row's scope.
4. Otherwise, union of `RolePermission.dataScope` for all roles assigned to the user that reference `permissionCode` → allow with the **narrowest** union-compatible scope. (Narrowest = OWN < ACCOUNT < SUBTREE < GLOBAL, pick least-privilege necessary).

  - Actually, we pick the **widest** scope among grants because a role granting SUBTREE trumps a role granting OWN. "Narrowest" only applies to per-user overrides reducing scope.
5. If no grants found → deny.

**Formal specification** (TypeScript types — implementation in `permissions/domain/`):

```typescript
type PermissionDecision =
  | { effect: 'ALLOW'; scope: DataScope; reason: 'USER_OVERRIDE' | 'ROLE' }
  | { effect: 'DENY'; reason: 'USER_OVERRIDE' | 'NO_GRANT' | 'USER_DISABLED' | 'EXPIRED' };

function resolvePermission(
  userId: UserId,
  code: PermissionCode,
  now: Date,
): Promise<PermissionDecision>;
```

**Preconditions:** `userId` exists, `code` exists in the permission catalogue.
**Postconditions:**
- Return is total (never undefined).
- Deterministic given the same DB state and `now`.
- DENY from UserPermission strictly dominates any ALLOW in any Role.
- If result is ALLOW, `scope` is the most permissive scope granted (capped by any USER_OVERRIDE scope).

**Property** (fast-check — tested):

```typescript
forall (userRoles, userOverrides, code) =>
  resolve(..., code) === 'DENY'  if ∃ override ∈ userOverrides: override.code === code && override.effect === 'DENY'
```

### 2.5 i18n data model

```typescript
type Country = {
  code: string;                 // ISO-3166-1 alpha-2 (PK)
  name: string;
  defaultCurrencyCode: string;  // FK -> currency
  defaultLocale: string;        // e.g. 'es-MX'
  taxProfileSchema: JsonSchema; // JSON Schema describing required fiscal fields
                                 // e.g. MX requires 'rfc', 'razonSocial', 'regimenFiscal', 'codigoPostal'
                                 // e.g. US requires 'ein', 'legalName'
  phonePrefix: string;
  isActive: boolean;
}

type Currency = {
  code: string;                 // ISO-4217 (PK)
  name: string;
  symbol: string;
  minorUnitsScale: number;      // 2 for MXN, USD; 0 for JPY
  isActive: boolean;
}

type Locale = {
  code: string;                 // BCP 47 'es-MX', 'en-US' (PK)
  label: string;
  fallback: string | null;       // 'es-MX' falls back to 'en-US'
  isActive: boolean;
}

type Translation = {             // optional: dynamic translations stored in DB
  locale: string;
  namespace: string;             // 'backoffice' | 'carriers' | 'errors'
  key: string;
  value: string;
  // composite PK (locale, namespace, key)
}

type TaxProfile = {
  id: Uuid;
  accountId: Uuid;
  countryCode: string;
  data: Jsonb;                   // shape validated against country.taxProfileSchema
  isDefault: boolean;
  createdAt: timestamptz;
  archivedAt: timestamptz | null; // past profiles preserved for CFDI audit
}
```

Per-country tax data shapes live entirely in `country.taxProfileSchema` (JSON Schema). Adding Colombia or Argentina means inserting one `country` row — no migration. The UI renders `TaxProfileForm` dynamically from the schema.

### 2.6 Money columns

Every money amount is stored as two columns: `<name>_amount NUMERIC(18,4) NOT NULL` and `<name>_currency CHAR(3) NOT NULL REFERENCES currency(code)`. Example: `cost_amount`, `cost_currency`. Pair constraint checked via CHECK.

### 2.7 Shipments + labels + tracking

```typescript
type Shipment = {
  id: Uuid;
  accountId: Uuid;
  createdByUserId: Uuid;
  carrierServiceId: Uuid;
  status: 'DRAFT' | 'QUOTED' | 'PURCHASED' | 'IN_TRANSIT' | 'DELIVERED' | 'EXCEPTION' | 'CANCELLED';
  fromAddressId: Uuid;
  toAddressId: Uuid;
  totalWeight: { amount: bigint; unit: 'kg' | 'lb' };
  declaredValue: { amount: bigint; currency: string };
  priceCharged: Money;           // what the customer paid (with margin)
  costToYadron: Money;            // what the carrier charges us
  margin: Money;                  // priceCharged - costToYadron (derived, persisted for reporting)
  trackingNumber: string | null;  // assigned after label purchase
  labelId: Uuid | null;
  cfdiInvoiceId: Uuid | null;
  quoteOptionId: Uuid | null;
  createdAt: timestamptz;
  purchasedAt: timestamptz | null;
  deliveredAt: timestamptz | null;
}

type Label = {
  id: Uuid;
  shipmentId: Uuid;
  format: 'PDF' | 'ZPL' | 'PNG';
  fileStorageKey: string;          // S3/R2 key
  carrierLabelReference: string;   // carrier's internal label id
  generatedAt: timestamptz;
  voidedAt: timestamptz | null;
}

type TrackingEvent = {
  id: Uuid;
  shipmentId: Uuid;
  occurredAt: timestamptz;         // what the carrier reports
  receivedAt: timestamptz;         // when we got it
  status: TrackingStatus;          // normalized enum
  carrierRawStatus: string;        // raw for debugging
  location: string | null;
  notes: string | null;
}
```

**Shipment partitioning** (Phase 3): partition `shipment` by `createdAt` monthly, and `tracking_event` by `receivedAt` monthly. Not needed at MVP.

### 2.8 Rate card + overrides

```typescript
type CarrierRateCard = {
  id: Uuid;
  carrierServiceId: Uuid;
  name: string;                          // 'FedEx Standard 2025 Q1'
  validityRange: Tstzrange;              // PG tstzrange type
  currencyCode: string;
  isActive: boolean;
}

type CarrierRateRow = {
  id: Uuid;
  carrierRateCardId: Uuid;
  fromZone: string;                      // e.g. 'MX-N'
  toZone: string;                        // e.g. 'MX-C'
  weightFrom: { amount: bigint; unit: 'kg' };
  weightTo: { amount: bigint; unit: 'kg' };
  baseRate: Money;
}

type MarginPolicy = {
  id: Uuid;
  accountId: Uuid;                       // tenant-scoped
  name: string;
  formula: 'PERCENT' | 'FLAT' | 'TIERED';
  percent: number | null;                // e.g. 0.15 = 15%
  flatAmount: Money | null;
  tiers: Jsonb | null;                    // [{threshold, percent, flat}, ...]
  priority: number;
  appliesTo: 'ALL_CARRIERS' | 'CARRIER' | 'CARRIER_SERVICE';
  targetId: Uuid | null;                  // null when appliesTo=ALL_CARRIERS
}

type AccountRateOverride = {
  id: Uuid;
  accountId: Uuid;                        // beneficiary
  carrierServiceId: Uuid;
  marginPolicyId: Uuid;
  validityRange: Tstzrange;
}

type GroupRateOverride = {
  id: Uuid;
  userGroupId: Uuid;
  carrierServiceId: Uuid;
  marginPolicyId: Uuid;
  validityRange: Tstzrange;
}

type UserRateOverride = {
  id: Uuid;
  userId: Uuid;
  carrierServiceId: Uuid;
  marginPolicyId: Uuid;
  validityRange: Tstzrange;
}
```

Override resolution order (from Q6 in Section 0) is the pure function `resolveEffectiveRate()` described in Section 3.3.

### 2.9 Invoicing / CFDI

```typescript
type CfdiInvoice = {
  id: Uuid;
  accountId: Uuid;
  taxProfileSnapshot: Jsonb;        // frozen at issuance — past invoices immutable
  taxProfileId: Uuid;                // reference kept for audit
  frequency: 'PER_SHIPMENT' | 'DAILY' | 'WEEKLY' | 'MONTHLY';
  periodStart: timestamptz;
  periodEnd: timestamptz;
  status: 'PENDING' | 'ISSUED' | 'CANCELLED' | 'FAILED';
  pacReference: string | null;       // Finkok UUID
  xmlStorageKey: string | null;      // S3 key
  pdfStorageKey: string | null;
  totalAmount: Money;
  taxAmount: Money;
  issuedAt: timestamptz | null;
  cancelledAt: timestamptz | null;
  failureCode: string | null;
  failureDetail: string | null;
}

type CfdiLine = {
  id: Uuid;
  cfdiInvoiceId: Uuid;
  shipmentId: Uuid | null;
  description: string;
  amount: Money;
  unit: string;
  claveProdServ: string;             // SAT catalog
  claveUnidad: string;
}
```

### 2.10 Balance + payments + movements

```typescript
type Balance = {
  accountId: Uuid;                    // PK, one row per account
  amount: Money;
  updatedAt: timestamptz;
  version: number;                     // optimistic concurrency
}

type BalanceMovement = {
  id: Uuid;
  accountId: Uuid;
  kind: 'TOP_UP' | 'LABEL_PURCHASE' | 'REFUND' | 'ADJUSTMENT' | 'INVOICE_CHARGE';
  amount: Money;                       // signed
  balanceAfter: Money;                 // computed + persisted for audit
  relatedId: Uuid | null;               // shipmentId / paymentId / cfdiInvoiceId
  relatedType: string | null;
  idempotencyKey: string;               // unique
  createdAt: timestamptz;
  createdByUserId: Uuid | null;
}

type Payment = {
  id: Uuid;
  accountId: Uuid;
  gateway: 'STRIPE' | 'MERCADOPAGO';
  gatewayReference: string;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'REFUNDED';
  amount: Money;
  methodKind: 'CARD' | 'OXXO' | 'SPEI' | 'OTHER';
  createdAt: timestamptz;
  succeededAt: timestamptz | null;
}
```

**Invariant:** For every Payment with `status=SUCCEEDED`, there is exactly one `BalanceMovement` with `kind=TOP_UP` and `relatedId=payment.id`. Enforced by transactional outbox + idempotency key = `"payment-{paymentId}"`.

### 2.11 Audit log

```typescript
type AuditLog = {
  id: Uuid;
  accountId: Uuid;
  actorUserId: Uuid | null;           // null for system actions
  action: string;                      // 'shipment.label.purchase' — matches permission codes
  targetType: string;                  // 'Shipment' | 'User' | 'Role' | 'CarrierRateCard'
  targetId: Uuid | null;
  before: Jsonb | null;                // state snapshot before
  after: Jsonb | null;
  ipAddress: string | null;
  userAgent: string | null;
  traceId: string;
  occurredAt: timestamptz;
}
```

Audit is append-only. `UPDATE` and `DELETE` on `audit_log` are revoked via PG role.

### 2.12 Outbox

```typescript
type OutboxEvent = {
  id: Uuid;
  accountId: Uuid;
  topic: string;                        // 'shipment.purchased' | 'payment.succeeded' | ...
  payload: Jsonb;
  createdAt: timestamptz;
  publishedAt: timestamptz | null;
  attemptCount: number;
  lastError: string | null;
}
```

Outbox drainer job publishes to BullMQ, then marks `publishedAt`. See Section 3.5.

---

## Section 3 — System Modules

### 3.1 Module map and boundaries

```mermaid
graph TB
    subgraph "Platform Core (shared kernel)"
      CORE[core: Money, Uuid, Result, Clock]
      ERR[errors: DomainError, CarrierError, PaymentError]
      AUDIT[audit: AuditLogger]
      OUTBOX[outbox: publisher + drainer]
    end

    subgraph "Identity & Access"
      AUTH[auth: login, refresh, password, MFA]
      USERS[users: user CRUD, profile]
      ACCOUNTS[accounts: hierarchy, tax profile, balance]
      PERMS[permissions: roles, grants, resolver]
    end

    subgraph "Shipping Domain"
      CAR[carriers: adapters, registry, rate cards]
      QUOTING[quoting: multi-carrier quote engine]
      SHIPMENTS[shipments: purchase label, cancel, tracking]
      ADDR[addresses: address book + geocoding]
    end

    subgraph "Commerce"
      BALANCE[balance: movements, modality]
      PAY[payments: Stripe, MercadoPago, webhooks]
      CFDI[invoicing: PAC adapter, scheduling]
    end

    subgraph "Backoffice"
      RATES[rates: card management, overrides]
      REPORTS[reports: cost/billing/movement reports]
      ADMIN[admin: backoffice dashboard]
    end

    subgraph "Integrations"
      SHOPIFY[shopify: order sync, Phase 5+]
      WEBHOOKS[webhooks: inbound handlers]
    end

    AUTH --> USERS
    USERS --> ACCOUNTS
    USERS --> PERMS
    PERMS --> AUDIT
    QUOTING --> CAR
    QUOTING --> RATES
    SHIPMENTS --> QUOTING
    SHIPMENTS --> CAR
    SHIPMENTS --> BALANCE
    SHIPMENTS --> CFDI
    SHIPMENTS --> AUDIT
    BALANCE --> PAY
    BALANCE --> OUTBOX
    CFDI --> OUTBOX
    PAY --> OUTBOX
    RATES --> CAR
    REPORTS --> SHIPMENTS
    REPORTS --> BALANCE
    ADMIN --> RATES
    ADMIN --> REPORTS
    ADMIN --> PERMS
    SHOPIFY --> SHIPMENTS
    WEBHOOKS --> PAY
    WEBHOOKS --> SHIPMENTS

    CORE -.-> AUTH
    CORE -.-> SHIPMENTS
    CORE -.-> BALANCE
    ERR -.-> CAR
    ERR -.-> PAY
```

Each box is a NestJS module with its own controllers, services, repository, domain, and DTOs. Import rules (Section 5):

- Any module may import from **Platform Core** (`core`, `errors`, `audit`, `outbox`).
- Modules in the same subgraph can import each other's **public contracts** (re-exported from `index.ts`) only — never internals.
- Cross-subgraph imports go through an explicit **port** defined in the consuming module (hexagonal style). Example: `shipments` defines `IRateResolver` port; `rates` module binds the implementation at composition root.

### 3.2 Inter-module contracts

The goal: every module declares what it EXPOSES (public API) and what it CONSUMES (ports). A changelog file per module (`CONTRACT.md`) records breaking changes.

**`permissions` module**
- Exposes: `PermissionResolverService.resolve(userId, code): Promise<PermissionDecision>`, `@RequirePermission(code)` method decorator, `PermissionGuard` (global guard), `DataScopeFilter` repository mixin.
- Consumes: none (pure).

**`accounts` module**
- Exposes: `AccountService.findAncestors(id)`, `AccountService.subtreeOf(id)`, `AccountService.resolveTaxProfile(accountId): TaxProfile`, `AccountCreatedEvent`, `AccountMovedEvent`.
- Consumes: none.

**`carriers` module**
- Exposes: `CarrierRegistry.get(carrierCode): ICarrierAdapter`, `CarrierCatalogService.listServices()`, error classes.
- Consumes: nothing from other business modules; external: HTTP client, storage.

**`quoting` module**
- Exposes: `QuotingService.quote(input): Promise<Quote>`.
- Consumes: `CarrierRegistry` (port), `IRateResolver` (port from `rates`), `AccountService`.

**`rates` module**
- Exposes: `RateResolverService.resolveEffectiveRate(ctx): EffectiveRate` — implements `IRateResolver` port.
- Consumes: `AccountService` (ancestor walks).

**`shipments` module**
- Exposes: `ShipmentService.purchaseLabel(quoteOptionId)`, `ShipmentService.cancel(id)`, events.
- Consumes: `CarrierRegistry`, `BalanceService`, `CfdiService`, `AuditLogger`, `OutboxPublisher`.

**`balance` module**
- Exposes: `BalanceService.debit({accountId, amount, idempotencyKey, relatedId})`, `BalanceService.credit(...)`, `BalanceService.getBalance(accountId)`.
- Consumes: `OutboxPublisher`, `AuditLogger`.

**`payments` module**
- Exposes: `PaymentService.createIntent(accountId, amount, method)`, `PaymentService.handleWebhook(gateway, payload)`.
- Consumes: `BalanceService` (via outbox), not directly.

**`invoicing` (CFDI) module**
- Exposes: `CfdiService.issueForShipment(shipmentId)`, `CfdiService.issueConsolidated(accountId, period)`.
- Consumes: `AccountService.resolveTaxProfile`, `IPacAdapter` (Finkok/SW).

### 3.3 Carrier abstraction layer (detailed)

This is the core extensibility point. New carrier = new adapter file + two catalog rows + configure rate card. Zero core code changes.

**The contract** (`src/modules/carriers/domain/carrier-adapter.ts`):

```typescript
export interface ICarrierAdapter {
  readonly carrierCode: string;                   // 'fedex' | 'estafeta' | 'dhl' | ...
  readonly capabilities: Set<CarrierCapability>;  // {QUOTE, PURCHASE_LABEL, TRACK, CANCEL, WEBHOOK}

  quote(input: QuoteInput): Promise<CarrierQuote[]>;
  purchaseLabel(input: PurchaseLabelInput): Promise<CarrierLabel>;
  cancelLabel(input: CancelLabelInput): Promise<void>;
  fetchTracking(input: TrackingInput): Promise<TrackingEvent[]>;
  parseWebhook(raw: unknown): TrackingEvent[] | null;   // null => not for us
}

export type QuoteInput = {
  from: NormalizedAddress;
  to: NormalizedAddress;
  packages: PackageSpec[];
  declaredValue: Money;
  desiredDeliveryDate?: Date;
};

export type CarrierQuote = {
  serviceCode: string;              // carrier-specific service
  serviceName: string;
  cost: Money;                       // carrier's charge to Yadron
  estimatedTransitDays: { min: number; max: number };
  meta: Record<string, string>;     // anything adapter wants to pass along
};

export type CarrierLabel = {
  labelFormat: 'PDF' | 'ZPL' | 'PNG';
  labelBytes: Buffer;
  trackingNumber: string;
  carrierReference: string;
  actualCost: Money;
};

export enum CarrierCapability {
  QUOTE = 'QUOTE',
  PURCHASE_LABEL = 'PURCHASE_LABEL',
  TRACK = 'TRACK',
  CANCEL = 'CANCEL',
  WEBHOOK = 'WEBHOOK',
}
```

**Preconditions/Postconditions of `quote()`:**
- **Pre:** `from` and `to` are geocoded and countries supported by this carrier.
- **Post:** returns 0..N quotes. Empty means "no service for this lane, not an error". All returned `cost.currency` match the carrier's contract currency. `estimatedTransitDays.min <= max`. No thrown errors on valid input — use `Result` pattern if partially fails.

**The registry:**

```typescript
@Injectable()
export class CarrierRegistry {
  private readonly adapters = new Map<string, ICarrierAdapter>();

  register(adapter: ICarrierAdapter): void {
    if (this.adapters.has(adapter.carrierCode)) {
      throw new Error(`Carrier ${adapter.carrierCode} already registered`);
    }
    this.adapters.set(adapter.carrierCode, adapter);
  }

  get(code: string): ICarrierAdapter {
    const a = this.adapters.get(code);
    if (!a) throw new CarrierError('CARRIER_NOT_REGISTERED', { code });
    return a;
  }

  listByCapability(cap: CarrierCapability): ICarrierAdapter[] {
    return [...this.adapters.values()].filter(a => a.capabilities.has(cap));
  }
}
```

**Error normalization:** every adapter's external SDK errors are caught and rethrown as `CarrierError`:

```typescript
export class CarrierError extends DomainError {
  constructor(
    public readonly code: CarrierErrorCode,
    public readonly context: Record<string, unknown>,
    cause?: Error,
  ) { super(code, context, cause); }
}

export enum CarrierErrorCode {
  CARRIER_NOT_REGISTERED = 'CARRIER_NOT_REGISTERED',
  CARRIER_UNREACHABLE = 'CARRIER_UNREACHABLE',
  CARRIER_AUTH_FAILED = 'CARRIER_AUTH_FAILED',
  CARRIER_INVALID_ADDRESS = 'CARRIER_INVALID_ADDRESS',
  CARRIER_SERVICE_UNAVAILABLE = 'CARRIER_SERVICE_UNAVAILABLE',
  CARRIER_LABEL_ALREADY_USED = 'CARRIER_LABEL_ALREADY_USED',
  CARRIER_QUOTE_EXPIRED = 'CARRIER_QUOTE_EXPIRED',
  CARRIER_RATE_NOT_FOUND = 'CARRIER_RATE_NOT_FOUND',
  CARRIER_UNKNOWN = 'CARRIER_UNKNOWN',
}
```

**Manual-rate adapter base class:**

```typescript
export abstract class ManualRateCarrierAdapter implements ICarrierAdapter {
  readonly capabilities = new Set([
    CarrierCapability.QUOTE,
    CarrierCapability.PURCHASE_LABEL,
    // no TRACK, no CANCEL, no WEBHOOK by default
  ]);

  constructor(
    protected rateCardRepo: CarrierRateCardRepository,
    protected labelQueue: IManualLabelQueue,
  ) {}

  async quote(input: QuoteInput): Promise<CarrierQuote[]> {
    const zone = this.resolveZone(input.from, input.to);
    const rateRow = await this.rateCardRepo.findMatching(this.carrierCode, zone, totalWeight(input.packages));
    if (!rateRow) return [];
    return [{ serviceCode: 'default', serviceName: this.carrierCode, cost: rateRow.baseRate, estimatedTransitDays: { min: 2, max: 5 }, meta: {} }];
  }

  async purchaseLabel(input: PurchaseLabelInput): Promise<CarrierLabel> {
    // Enqueue for manual processing; return a placeholder label that the operator replaces.
    await this.labelQueue.enqueue({ shipmentId: input.shipmentId, carrier: this.carrierCode });
    return {
      labelFormat: 'PDF',
      labelBytes: await this.renderPlaceholderPdf(input),
      trackingNumber: `MANUAL-${input.shipmentId}`,
      carrierReference: `PENDING-${input.shipmentId}`,
      actualCost: input.quotedCost,
    };
  }

  // cancel/track/webhook throw NOT_SUPPORTED
  async cancelLabel(): Promise<void> { throw new CarrierError(CarrierErrorCode.CARRIER_SERVICE_UNAVAILABLE, {}); }
  async fetchTracking(): Promise<TrackingEvent[]> { return []; }
  parseWebhook(): null { return null; }

  protected abstract resolveZone(from: NormalizedAddress, to: NormalizedAddress): string;
}
```

**Rate resolution — formal specification:**

```typescript
type RateResolutionContext = {
  userId: UserId;
  accountId: AccountId;
  carrierServiceId: CarrierServiceId;
  baseRate: Money;             // from CarrierRateCard
  at: Date;
};

type EffectiveRate = {
  basis: 'USER_OVERRIDE' | 'GROUP_OVERRIDE' | 'ACCOUNT_OVERRIDE' | 'DEFAULT';
  baseRate: Money;
  marginPolicyId: Uuid;
  marginAmount: Money;         // signed
  finalPrice: Money;           // baseRate + marginAmount
};

function resolveEffectiveRate(ctx: RateResolutionContext): Promise<EffectiveRate>;
```

**Preconditions:**
- `ctx.at` is within the validity range of some base rate card.
- `ctx.baseRate.currency === accountDefaultCurrency(ctx.accountId)`.

**Postconditions:**
- `finalPrice = baseRate + marginAmount` in the same currency.
- `basis` is the most specific applicable override.
- Deterministic given the same DB state.
- `finalPrice.amount > 0`.

**Loop invariant** (while walking ancestors looking for `AccountRateOverride`):

```
At start of iteration i, we have inspected ancestors[0..i-1] and none matched.
'best' is either null or the first match found strictly earlier.
```

**Algorithm (structured pseudocode):**

```pascal
PROCEDURE resolveEffectiveRate(ctx)
  INPUT: ctx (userId, accountId, carrierServiceId, baseRate, at)
  OUTPUT: EffectiveRate

  // 1. User-level
  userOv ← userRateOverrideRepo.findActive(ctx.userId, ctx.carrierServiceId, ctx.at)
  IF userOv ≠ NULL THEN
    RETURN applyMargin('USER_OVERRIDE', ctx.baseRate, userOv.marginPolicyId)

  // 2. Group-level (user may be in many groups)
  userGroups ← userGroupRepo.findByUser(ctx.userId)
  groupOv ← groupRateOverrideRepo.findActiveForAnyGroup(userGroups, ctx.carrierServiceId, ctx.at)
  IF groupOv ≠ NULL THEN
    RETURN applyMargin('GROUP_OVERRIDE', ctx.baseRate, groupOv.marginPolicyId)

  // 3. Account ancestors (walk ltree up)
  ancestors ← accountService.ancestorsOf(ctx.accountId)   // self first, root last
  FOR each a IN ancestors DO
    ASSERT alreadyCheckedAncestorsHaveNoMatch(a)          // loop invariant
    accountOv ← accountRateOverrideRepo.findActive(a.id, ctx.carrierServiceId, ctx.at)
    IF accountOv ≠ NULL THEN
      RETURN applyMargin('ACCOUNT_OVERRIDE', ctx.baseRate, accountOv.marginPolicyId)
  END FOR

  // 4. Default margin policy for the tenant
  defaultPolicy ← marginPolicyRepo.findDefault(tenantRootOf(ctx.accountId))
  RETURN applyMargin('DEFAULT', ctx.baseRate, defaultPolicy.id)
END
```

**Property tests (fast-check):**

1. `resolveEffectiveRate` is deterministic: same input twice = same output.
2. A user-level override strictly dominates all account-level overrides (never dominated).
3. `finalPrice >= baseRate` when `marginPolicy.percent >= 0` and `flatAmount >= 0`.
4. Order of ancestor walk is always from nearest → root (monotone `nlevel()` decreasing).

**Multi-carrier quote — fan-out algorithm:**

```pascal
PROCEDURE multiCarrierQuote(userId, accountId, from, to, packages, declaredValue)
  OUTPUT: Quote with list of QuoteOptions

  eligibleCarriers ← carrierCatalog.findEligible(from.country, to.country)

  // Fan out in parallel, 5-second hard budget per adapter
  tasks ← []
  FOR each carrier IN eligibleCarriers DO
    tasks.push(withTimeout(5000, carrier.quote({from, to, packages, declaredValue})))
  END FOR

  results ← Promise.allSettled(tasks)

  options ← []
  FOR each (carrier, result) IN zip(eligibleCarriers, results) DO
    IF result.status = 'fulfilled' THEN
      FOR each carrierQuote IN result.value DO
        effective ← resolveEffectiveRate({userId, accountId,
                                         carrierServiceId: carrierQuote.serviceCode,
                                         baseRate: carrierQuote.cost,
                                         at: now()})
        options.push({carrier, serviceCode: carrierQuote.serviceCode,
                      priceCharged: effective.finalPrice,
                      costToYadron: carrierQuote.cost,
                      estimatedTransitDays: carrierQuote.estimatedTransitDays})
      END FOR
    ELSE
      logError(carrier, result.reason)    // never surfaces to user unless 0 options total
    END IF
  END FOR

  quote ← persistQuote(userId, accountId, options, expiresAt: now()+15m)
  RETURN quote
END
```

Critical properties:
- 5-second total response budget because of parallel fanout.
- A single failing carrier never blocks the whole quote.
- Quote is persisted with a 15-minute expiry so the user can click "purchase" and we re-check rates within that window (avoids stale pricing).

### 3.4 Permission enforcement points

**Backend — three layers**, all must agree:

1. **Route guard (`PermissionGuard`):** Global guard. Every controller method MUST declare `@RequirePermission('code')`. A method without the decorator fails **at startup** (a `CanActivate` companion that enumerates handlers during `onModuleInit`). This prevents "forgot to protect a route" by construction.

```typescript
@Controller('shipments')
export class ShipmentsController {
  @Post('purchase')
  @RequirePermission('shipment.label.purchase')
  async purchase(@Body() dto: PurchaseLabelDto, @CurrentUser() u: UserContext) { ... }
}
```

2. **Service guard (defensive):** Critical services additionally call `permissionResolver.assert(userId, code)` before executing destructive or sensitive operations. This catches bypasses from internal callers (queue workers, cron).

3. **Repository-layer data scope:** `TenantScopedRepository` mixes in `WHERE account_id IN (...)` based on the caller's resolved `dataScope`:

```typescript
abstract class TenantScopedRepository<T> {
  protected scopedFindMany(scope: DataScopeContext, filters: Filters): Promise<T[]> {
    const accountIds = scope.kind === 'OWN' ? [scope.ownerAccountId]
                      : scope.kind === 'ACCOUNT' ? [scope.accountId]
                      : scope.kind === 'SUBTREE' ? await accountService.subtreeIds(scope.accountId)
                      : /* GLOBAL */ null;
    return this.prisma.$model.findMany({
      where: {
        ...(accountIds ? { accountId: { in: accountIds } } : {}),
        ...filters,
      },
    });
  }
}
```

**Frontend — three layers**, all must agree:

1. **Route meta:** Every Vue Router route carries `meta.permission: 'code'`. A `beforeEach` guard fetches the resolved permission (from the login session's permission map, cached) and redirects to `/403` if missing.

```typescript
{ path: '/shipments/purchase', component: PurchaseView, meta: { permission: 'shipment.label.purchase' } }
```

2. **Composable `useCan(code)`:** Returns `Ref<boolean>`. Components use it to hide actions:

```vue
<template>
  <Button v-if="canPurchase" @click="onPurchase">Contratar guía</Button>
</template>
<script setup lang="ts">
import { useCan } from '@/composables/useCan';
const canPurchase = useCan('shipment.label.purchase');
</script>
```

3. **Directive `v-can`** for quick hides:

```vue
<Button v-can="'backoffice.rates.edit'">Editar tarifa</Button>
```

Permission map is loaded once per session (`GET /api/v1/me/permissions`), stored in a Pinia store, refreshed when `permVersion` in a subsequent response changes. Backend always remains the authority — frontend guards are UX, never security.

### 3.5 Outbox / transactional consistency

Any state change that causes a side effect outside the DB writes both the row and an `outbox_event` row in the **same transaction**. A drainer worker then publishes each event to BullMQ.

```pascal
PROCEDURE purchaseLabel(userId, quoteOptionId)
  TRANSACTION
    quoteOption ← loadAndLock(quoteOptionId)
    ASSERT quoteOption.expiresAt > now()
    ASSERT not alreadyMaterialized(quoteOption)

    // reserve balance (CREDIT or PREPAID check)
    balanceService.debitInTx(tx, {accountId, amount: quoteOption.priceCharged,
                                   idempotencyKey: 'label-'+quoteOption.id})

    shipment ← insertShipment(tx, quoteOption)
    quoteOption.materializedShipmentId ← shipment.id

    outbox.insert(tx, {topic: 'shipment.requested_label', payload: {shipmentId: shipment.id}})
    outbox.insert(tx, {topic: 'audit.label.purchase', payload: {...}})
  COMMIT

  // async worker picks up 'shipment.requested_label' and calls carrier.purchaseLabel(...)
END
```

Guarantees:
- Balance is debited iff shipment is inserted (single transaction).
- Carrier call is fire-and-forget-but-retriable, with compensating transaction on permanent failure (refund + cancel shipment).
- Duplicate drainer picks are handled by `idempotencyKey` = `(topic, id)` at the worker.

### 3.6 Sequence diagrams — critical flows

**Multi-carrier quote:**

```mermaid
sequenceDiagram
    autonumber
    participant U as User (Vue SPA)
    participant API as Nest API
    participant Q as QuotingService
    participant R as RateResolverService
    participant REG as CarrierRegistry
    participant F as FedEx Adapter
    participant E as Estafeta Adapter
    participant D as DB (Postgres)

    U->>API: POST /quotes { from, to, packages }
    API->>Q: quote(input)
    Q->>REG: listByCapability(QUOTE)
    par
      Q->>F: quote(input)
      F-->>Q: [CarrierQuote...]
    and
      Q->>E: quote(input)
      E-->>Q: [CarrierQuote...]
    end
    Q->>R: resolveEffectiveRate(ctx) for each quote
    R-->>Q: EffectiveRate
    Q->>D: INSERT quote + quote_options
    Q-->>API: Quote (id + options)
    API-->>U: 201 Created
```

**Purchase label (with balance + outbox):**

```mermaid
sequenceDiagram
    autonumber
    participant U as User
    participant API as Nest API
    participant S as ShipmentService
    participant B as BalanceService
    participant DB as Postgres
    participant W as BullMQ Worker
    participant C as CarrierAdapter
    participant CFDI as CfdiService

    U->>API: POST /shipments/purchase { quoteOptionId }
    API->>S: purchaseLabel(userId, quoteOptionId)
    S->>DB: BEGIN TX
    S->>DB: SELECT FOR UPDATE quote_option
    S->>B: debitInTx(account, price, idem)
    B->>DB: UPDATE balance, INSERT balance_movement
    S->>DB: INSERT shipment
    S->>DB: INSERT outbox_event 'shipment.requested_label'
    S->>DB: COMMIT
    S-->>API: Shipment (PURCHASED, label pending)
    API-->>U: 201 Created (optimistic UI)

    W->>DB: SELECT outbox_event WHERE publishedAt IS NULL
    W->>C: purchaseLabel(...)
    C-->>W: CarrierLabel
    W->>DB: UPDATE shipment SET labelId=..., trackingNumber=...
    W->>CFDI: issueForShipment(shipmentId) IF frequency=PER_SHIPMENT
    W->>DB: UPDATE outbox_event SET publishedAt=now()
```

**Permission resolution path (end-to-end):**

```mermaid
sequenceDiagram
    participant U as User
    participant FE as Vue Router
    participant API as Nest Guard
    participant PR as PermissionResolver
    participant Cache as Redis

    U->>FE: navigate /shipments/purchase
    FE->>FE: beforeEach: check meta.permission against Pinia store
    alt permission cached & allowed
      FE-->>U: render view
    else
      FE->>U: redirect /403
    end

    U->>API: POST /shipments/purchase
    API->>PR: resolve(userId, 'shipment.label.purchase')
    PR->>Cache: GET perm:<userId>:v<permVersion>:shipment.label.purchase
    alt cache hit
      Cache-->>PR: decision
    else miss
      PR->>DB: read user_permissions, user_roles, role_permissions
      PR->>Cache: SET w/ 1h TTL
    end
    PR-->>API: PermissionDecision
    alt ALLOW
      API->>Service: invoke handler
    else DENY
      API-->>U: 403 Forbidden
    end
```

---

## Section 4 — Folder Structure

### 4.1 Repository layout (monorepo via pnpm workspaces)

```
yadron/
├── .kiro/                         # Kiro specs + steering + skills
│   ├── specs/
│   ├── steering/
│   ├── skills/
│   └── hooks/
├── apps/
│   ├── api/                       # NestJS backend
│   └── web/                       # Vue 3 SPA
├── packages/
│   ├── contracts/                 # OpenAPI types + shared domain TS types
│   ├── ui/                        # Design system (components + tokens)
│   ├── config/                    # ESLint, tsconfig bases, Prettier
│   └── testing/                   # Shared test helpers, fast-check generators
├── ops/
│   ├── docker/                    # Dockerfiles
│   ├── fly/                       # Fly.io config
│   └── migrations/                # SQL patches outside Prisma (rare)
├── package.json                    # root, pnpm workspace
├── pnpm-workspace.yaml
├── turbo.json                     # Turborepo for caching
├── README.md
└── CONTRIBUTING.md
```

Rationale: monorepo keeps frontend + backend + shared types in sync via `packages/contracts`. Turborepo caches builds. Solo dev gets one clone, one `pnpm i`, one `pnpm dev`.

### 4.2 Backend — `apps/api/`

```
apps/api/
├── src/
│   ├── main.ts                    # bootstrap
│   ├── app.module.ts              # wires every module
│   ├── core/                      # SHARED KERNEL
│   │   ├── money/                 # Money type, arithmetic, serialization
│   │   ├── result/                # Result<T, E> helper
│   │   ├── clock/                 # Clock abstraction (for testability)
│   │   ├── uuid/
│   │   └── guards/                # not Nest guards — invariant helpers
│   ├── infra/                     # technical concerns, NOT domain
│   │   ├── prisma/                # PrismaService, schema.prisma
│   │   ├── redis/                 # RedisModule, RedisService
│   │   ├── queue/                 # BullMQ setup, queue names
│   │   ├── storage/               # S3/R2 client
│   │   ├── config/                # ConfigModule, env validation via zod
│   │   ├── http/                  # outbound HTTP client (undici) with retry/circuit breaker
│   │   ├── logger/                # pino setup
│   │   ├── otel/                  # OpenTelemetry setup
│   │   └── mailer/                # transactional email
│   ├── errors/
│   │   ├── domain-error.ts
│   │   ├── error-codes.ts
│   │   └── http-exception.filter.ts
│   ├── audit/
│   │   ├── audit.module.ts
│   │   ├── audit-logger.service.ts
│   │   └── audit.entity.ts
│   ├── outbox/
│   │   ├── outbox.module.ts
│   │   ├── outbox-publisher.service.ts
│   │   └── outbox-drainer.processor.ts
│   └── modules/
│       ├── auth/
│       │   ├── auth.module.ts
│       │   ├── controllers/
│       │   ├── services/
│       │   ├── guards/            # PermissionGuard, JwtGuard, CsrfGuard
│       │   ├── decorators/        # @CurrentUser, @RequirePermission
│       │   ├── dto/
│       │   ├── domain/
│       │   └── tests/
│       ├── users/
│       ├── accounts/              # hierarchy + tax profiles
│       ├── permissions/
│       │   ├── permissions.module.ts
│       │   ├── domain/
│       │   │   ├── permission-resolver.ts
│       │   │   ├── permission-catalog.ts     # enumeration of all codes
│       │   │   └── data-scope.ts
│       │   ├── repositories/
│       │   ├── services/
│       │   ├── guards/
│       │   ├── decorators/
│       │   └── tests/
│       ├── carriers/
│       │   ├── carriers.module.ts
│       │   ├── domain/            # ICarrierAdapter, CarrierError, CarrierQuote
│       │   ├── registry/
│       │   ├── repositories/
│       │   └── adapters/
│       │       ├── fedex/
│       │       │   ├── fedex.adapter.ts
│       │       │   ├── fedex.client.ts        # thin HTTP wrapper
│       │       │   ├── fedex.mapper.ts        # DTOs <-> domain
│       │       │   └── tests/
│       │       ├── estafeta/
│       │       ├── dhl/
│       │       ├── redpack/
│       │       └── manual/                    # base class for manual-rate carriers
│       ├── quoting/
│       │   ├── quoting.module.ts
│       │   ├── controllers/
│       │   ├── services/          # QuotingService (fan-out orchestrator)
│       │   ├── domain/
│       │   ├── dto/
│       │   └── tests/
│       ├── rates/
│       │   ├── rates.module.ts
│       │   ├── domain/
│       │   │   ├── rate-resolver.ts
│       │   │   └── margin-policy.ts
│       │   ├── controllers/       # backoffice endpoints
│       │   ├── repositories/
│       │   └── tests/
│       ├── shipments/
│       │   ├── shipments.module.ts
│       │   ├── controllers/
│       │   ├── services/
│       │   ├── workers/           # BullMQ processors (purchase, track)
│       │   ├── domain/
│       │   └── tests/
│       ├── addresses/
│       ├── balance/
│       ├── payments/
│       │   ├── gateways/
│       │   │   ├── stripe/
│       │   │   └── mercadopago/
│       │   └── webhooks/
│       ├── invoicing/             # CFDI
│       │   ├── pac/
│       │   │   ├── finkok/
│       │   │   └── sw-sapien/
│       │   └── ...
│       ├── reports/
│       ├── shopify/               # Phase 5+
│       └── webhooks/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── test/
│   ├── e2e/
│   └── fixtures/
├── package.json
├── tsconfig.json
└── nest-cli.json
```

**What belongs in each top-level dir (strict rules):**

| Dir | Purpose | What belongs | What does NOT belong |
|-----|---------|---------------|-----------------------|
| `src/core/` | Tiny pure-TS kernel used by everyone. No framework imports. | `Money`, `Result`, `Clock`, `Uuid`, utility types, pure domain helpers used across modules. | NestJS decorators. Database access. HTTP. Any I/O. |
| `src/infra/` | Technical adapters for the runtime. | Prisma, Redis, Queue, Storage, Config, HTTP client, Logger, OTEL, Mailer. | Business logic. Domain types. Module-specific code. |
| `src/errors/` | Error taxonomy, global exception filter. | `DomainError` base, error code enums, HTTP filter. | Module-specific error subclasses (those live in the module's `domain/`). |
| `src/audit/` | Append-only audit logging. | Audit service used by all modules. | Reports or dashboards that read audit logs — those live in `reports/`. |
| `src/outbox/` | Transactional outbox. | `OutboxPublisher`, drainer worker. | Business events themselves (topics are defined per module as constants). |
| `src/modules/<name>/` | One self-contained feature module. | Its controllers, services, domain, repositories, DTOs, guards, decorators, workers, tests. | Imports from other modules' internals. Cross-module shared code goes to `core/` or gets a new shared module. |

**Per-module internal structure (canonical):**

```
modules/<name>/
├── <name>.module.ts          # Nest module definition
├── controllers/              # HTTP adapters (thin)
├── services/                 # use-case / application services
├── domain/                   # pure domain: entities, value objects, ports
├── repositories/             # data access (Prisma wrappers)
├── workers/                  # BullMQ processors
├── dto/                      # request/response shapes
├── decorators/               # module-specific decorators (rare)
├── guards/                   # module-specific guards (rare)
├── events/                   # event payload types, topic constants
├── tests/
│   ├── unit/
│   └── integration/
├── index.ts                  # PUBLIC API — re-exports ONLY
└── CONTRACT.md               # changelog of breaking interface changes
```

**Critical constraint:** any file outside `modules/<name>/` that imports anything from `modules/<name>/` MUST import from `modules/<name>/index.ts` (or the package alias `@/modules/<name>`). Imports like `@/modules/<name>/services/some-service` are ESLint errors. Enforced via `eslint-plugin-boundaries`.

### 4.3 Frontend — `apps/web/`

```
apps/web/
├── index.html
├── vite.config.ts
├── src/
│   ├── main.ts                    # bootstrap
│   ├── App.vue
│   ├── router/
│   │   ├── index.ts
│   │   └── guards.ts              # permission + auth guards
│   ├── core/                      # shared frontend kernel
│   │   ├── api/                   # generated OpenAPI client + wrapper
│   │   ├── auth/                  # session store
│   │   ├── config/                # runtime config
│   │   ├── money/                 # money formatting
│   │   ├── datetime/              # locale-aware formatting
│   │   └── errors/                # global error handler
│   ├── composables/
│   │   ├── useCan.ts              # permission check
│   │   ├── useToast.ts
│   │   ├── usePagination.ts
│   │   └── useDebounce.ts
│   ├── directives/
│   │   └── can.ts                 # v-can
│   ├── locales/
│   │   ├── es-MX.json
│   │   └── en-US.json             # Phase 4+
│   ├── layouts/
│   │   ├── AuthLayout.vue
│   │   ├── AppLayout.vue          # logged-in, side nav + header
│   │   └── BackofficeLayout.vue
│   ├── features/                  # feature-sliced, mirrors backend modules
│   │   ├── auth/
│   │   │   ├── views/
│   │   │   ├── components/
│   │   │   ├── composables/
│   │   │   ├── stores/
│   │   │   └── api.ts
│   │   ├── onboarding/
│   │   ├── accounts/
│   │   ├── quoting/
│   │   ├── shipments/
│   │   ├── tracking/
│   │   ├── balance/
│   │   ├── invoicing/
│   │   ├── backoffice/
│   │   │   ├── rates/
│   │   │   ├── carriers/
│   │   │   ├── roles/
│   │   │   └── reports/
│   │   └── dashboard/
│   ├── stores/                    # Pinia, global stores only
│   │   ├── session.ts
│   │   └── permissions.ts
│   └── styles/
│       ├── tokens.css             # CSS vars from design tokens
│       └── base.css
└── public/
```

| Dir | Belongs | Does NOT belong |
|-----|---------|------------------|
| `core/` | Zero-dependency frontend kernel. | Feature-specific logic. UI components. |
| `composables/` | Reusable cross-feature composables (use-case-agnostic). | Feature-specific state — that's inside `features/<x>/composables/`. |
| `features/<x>/` | One feature: views (routed), components, composables, stores, `api.ts` wrapper around the contract client. | Cross-feature dependencies without going through `core/` or `packages/ui`. |
| `layouts/` | Layout shells (header/sidenav chrome). | Feature logic. |
| `stores/` | Genuinely-global Pinia stores (session, permissions). | Feature-local state. |
| `styles/` | Global CSS + token exports. | Component-scoped CSS. |

### 4.4 Design system package — `packages/ui/`

```
packages/ui/
├── src/
│   ├── tokens/
│   │   ├── color.ts
│   │   ├── typography.ts
│   │   ├── spacing.ts
│   │   ├── radius.ts
│   │   ├── shadow.ts
│   │   ├── motion.ts
│   │   └── index.ts               # exports as typed const
│   ├── components/
│   │   ├── Button/
│   │   │   ├── Button.vue
│   │   │   ├── Button.stories.ts
│   │   │   ├── Button.spec.ts
│   │   │   └── index.ts
│   │   ├── Input/
│   │   ├── Select/
│   │   ├── DataGrid/
│   │   ├── Modal/
│   │   └── ...                   # one folder per component
│   ├── primitives/                # headless wrappers over Reka-UI
│   └── icons/                     # wrapped Lucide icons
├── .storybook/
├── package.json
└── tsconfig.json
```

Components are framework-agnostic at the contract level but implemented in Vue 3. If we ever port to React, the contract (props/events/slots) transfers cleanly.

### 4.5 Contracts package — `packages/contracts/`

```
packages/contracts/
├── src/
│   ├── openapi.ts                 # auto-generated from /api/v1/openapi.json
│   ├── types/                      # hand-written cross-cutting types
│   │   ├── money.ts
│   │   ├── uuid.ts
│   │   ├── permission-codes.ts    # canonical list shared with backend catalog
│   │   └── error-codes.ts
│   └── index.ts
└── package.json
```

Both `apps/api` and `apps/web` depend on this. Permission and error codes are a shared enum — a typo in either app is a compile error.

---

## Section 5 — Code Conventions

### 5.1 File and folder naming

- **Folders:** `kebab-case`. Example: `carrier-adapters/`, `rate-overrides/`.
- **TypeScript files:** `kebab-case.ts` (e.g., `rate-resolver.service.ts`). Dots separate role (`service`, `controller`, `repository`, `dto`, `guard`, `spec`).
- **Vue components:** `PascalCase.vue` (e.g., `ShipmentCard.vue`).
- **Stories / tests:** `ComponentName.stories.ts`, `*.spec.ts`.
- **Constants / enums files:** `kebab-case.ts` exporting `SCREAMING_SNAKE` values.
- **Exported symbols:** named exports only. **Default exports forbidden** (they break automated refactors). Exception: Vue SFCs (`.vue`) where default export is required by the compiler.

### 5.2 TypeScript rules (strict)

`tsconfig.base.json`:

```json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "noPropertyAccessFromIndexSignature": true,
    "exactOptionalPropertyTypes": true,
    "useUnknownInCatchVariables": true,
    "verbatimModuleSyntax": true,
    "moduleResolution": "bundler"
  }
}
```

- **No `any`.** Use `unknown` at boundaries, narrow. ESLint `@typescript-eslint/no-explicit-any` as error.
- **No non-null assertion `!`.** Use narrowing or `assertDefined`. ESLint `@typescript-eslint/no-non-null-assertion`.
- **Prefer `const` over `let`**, `let` over `var` (var banned).
- **`readonly` by default on interface fields** unless mutation is explicit intent.

### 5.3 Generics policy

- Use generics only when the type variable is consumed by the return type or used to constrain multiple parameters. Example: `Repository<TEntity>`.
- Never use single-character generic names (`T` is OK when only one, but `TEntity`/`TKey` preferred for >1).
- Do not over-abstract. If the generic is constrained to one concrete shape, inline it.

### 5.4 `type` vs `interface` policy

- **`interface`** for object shapes that model an entity, DTO, or domain contract (anything extensible).
- **`type`** for unions, tuples, mapped types, function types, utility compositions.
- Rationale: `interface` extends nicely, supports declaration merging (useful for adapters). `type` expresses intent when the shape is a computed alias.

### 5.5 API contract shape

All endpoints return a uniform envelope. Prevents client-side branching on shape.

```typescript
// Success single
type ApiOk<T> = { data: T; meta?: Record<string, unknown> };

// Success list (paginated)
type ApiList<T> = {
  data: T[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    hasMore: boolean;
  };
};

// Error
type ApiError = {
  error: {
    code: string;           // stable enum, e.g. 'CARRIER_UNREACHABLE'
    message: string;        // developer-facing; i18n happens on frontend
    details?: Record<string, unknown>;
    traceId: string;
  };
};
```

**Request DTOs** validated with `class-validator` (Nest pipes) — `zod` on the edge of external payloads (webhooks). All mutating requests require an `Idempotency-Key` header for POST endpoints that cause side effects.

**Pagination:**
- `?page=<n>&pageSize=<n>` (1-indexed, max pageSize=100, default 25).
- List endpoints also accept `?cursor=<opaque>` for high-volume tables (shipments, audit logs). Server picks page vs cursor based on `sort` param.

**Error codes** are a shared enum (`packages/contracts/src/types/error-codes.ts`). Adding a new one without updating the enum is a TypeScript compile error.

### 5.6 Vue component internal structure

Canonical order inside an SFC:

```vue
<script setup lang="ts">
// 1. Imports — external, then internal, alphabetized.
// 2. Props — defineProps<Props>().
// 3. Emits — defineEmits<Emits>().
// 4. Slots — defineSlots<Slots>() (Vue 3.3+).
// 5. Composables & stores.
// 6. Local reactive state (ref/reactive).
// 7. Computed.
// 8. Watchers.
// 9. Lifecycle hooks.
// 10. Methods.
// 11. Expose (defineExpose({...})) if needed.
</script>

<template>
  <!-- template -->
</template>

<style scoped>
/* scoped styles using tokens; no magic values */
</style>
```

- Props/emits ALWAYS typed, never `defineProps(['x'])`.
- Computed for derived state; avoid watchers for things computed cleanly synchronously.
- No inline event handlers with logic; extract to a method.
- Max file size: 300 lines. Over → split into subcomponents.

### 5.7 CSS / styling conventions

- **Token-only styling.** No raw hex, no raw px in component CSS. Every value references a CSS custom property from `tokens.css` (`var(--color-primary-500)`, `var(--space-4)`).
- **CSS Modules / `<style scoped>`** — both fine, prefer `<style scoped>` for Vue components. Global styles only in `styles/base.css`.
- **No Tailwind at this point.** Decision: Tailwind trades readability for velocity, but AI agent reads more Tailwind classes than semantic CSS lines in context. Semantic CSS wins for our constraint. **Revisit at Phase 3**.
- Class naming: BEM-lite within a component (`.card`, `.card__header`, `.card--highlighted`).

### 5.8 Environment variables

- Naming: `SCREAMING_SNAKE_CASE`, prefixed by subsystem:
  - `DATABASE_URL`, `REDIS_URL`
  - `AUTH_JWT_PUBLIC_KEY`, `AUTH_JWT_PRIVATE_KEY`, `AUTH_REFRESH_TTL_DAYS`
  - `CARRIER_FEDEX_CLIENT_ID`, `CARRIER_FEDEX_CLIENT_SECRET`
  - `PAC_FINKOK_USER`, `PAC_FINKOK_PASSWORD`
  - `PAYMENT_STRIPE_SECRET_KEY`, `PAYMENT_MP_ACCESS_TOKEN`
  - `STORAGE_S3_BUCKET`, `STORAGE_S3_REGION`
- Validated with `zod` in `infra/config/env.ts` at boot. Boot fails loudly if any required var is missing or malformed.
- `.env.example` tracked in git; `.env` gitignored.
- Reading `process.env` directly anywhere besides `env.ts` is an ESLint error (`no-direct-env`).

### 5.9 Git commit convention — Conventional Commits

```
<type>(<scope>): <subject>

<body>

<footer>
```

- `type`: `feat | fix | refactor | docs | test | chore | perf | build | ci | style`.
- `scope`: module or package, e.g. `api/carriers`, `web/quoting`, `ui/button`, `deps`.
- `subject`: imperative, ≤72 chars, no period.
- Body explains *why*, not *what*.
- Footer: `BREAKING CHANGE: …`, `Closes #…`.

Enforced via `commitlint` + Husky pre-commit.

Branching: trunk-based. `main` is protected. Short-lived feature branches `feat/<short>` merged via PR (even though solo — PR is the AI review ritual).

### 5.10 Comments and documentation

- **Code comments** explain *why*, not *what*. If a function's name and type aren't clear enough to say what, rename the function.
- **JSDoc required** on:
  - Every exported service method.
  - Every adapter interface method.
  - Every permission code in the catalog (`@description` + `@scope`).
  - Every event topic constant (`@payload {...}`).
- **Not required on**: private helpers with self-evident names, DTO fields that mirror domain documentation, standard CRUD controllers.
- **Module `README.md`** mandatory: describes responsibility, public API surface, known invariants, open questions.

### 5.11 Error handling convention

- Throw `DomainError` subclasses from domain; convert to HTTP at the boundary via global `HttpExceptionFilter`.
- Never `catch (e) { /* ignore */ }`. If truly ignoring, `catch (e) { logger.debug({ e }, 'ignored on purpose because …')`.
- Never throw strings. `throw new Error(...)`.
- External SDK errors wrapped into our taxonomy.

### 5.12 Lint + format

- ESLint (`@typescript-eslint`, `eslint-plugin-vue`, `eslint-plugin-import`, `eslint-plugin-boundaries`, `eslint-plugin-security`).
- Prettier for formatting only.
- Husky pre-commit: lint-staged runs eslint + prettier on changed files.
- Pre-push: `pnpm typecheck && pnpm test --run`.

---

## Section 6 — Design System Spec

### 6.1 Guiding principles (restated as tokens)

1. **Clarity over complexity** — one primary action per screen, translates into exactly one `variant="primary"` Button in any given view's main content area (enforced by convention, not code).
2. **Modern but purposeful** — whitespace and typography carry the visual load. Heavy shadows and gradients forbidden; one subtle elevation scale only.
3. **Innovation through simplicity** — all interactions are instant or give a clear loading affordance (Skeleton, not Spinner, wherever layout is stable).
4. **Consistency as a feature** — same tokens, same components, same motion everywhere. No one-off styles.

### 6.2 Color palette

Primary color is **Yadron Persimmon** — a warm orange that scales from red (energy, movement) to amber (warmth, trust). Justification: shipping is about momentum; every competitor in the MX LATAM space hides behind generic blues (Envia, Skydropx, Mienvio, Pak2Go). A warm accent signals energy and differentiation on day one. Tested against WCAG AA on white and dark backgrounds.

```
/* Primary — Persimmon */
--color-primary-50:  #FFF4ED;
--color-primary-100: #FFE6D5;
--color-primary-200: #FFC9AA;
--color-primary-300: #FFA273;
--color-primary-400: #FF7A3B;
--color-primary-500: #F25A1C;   /* brand anchor */
--color-primary-600: #D94812;
--color-primary-700: #B43711;
--color-primary-800: #8F2B14;
--color-primary-900: #6E2412;

/* Neutrals — warm gray to pair with Persimmon */
--color-neutral-0:   #FFFFFF;
--color-neutral-50:  #FAF7F5;
--color-neutral-100: #F2EDE9;
--color-neutral-200: #E5DDD6;
--color-neutral-300: #CFC4BA;
--color-neutral-400: #A99C91;
--color-neutral-500: #7D7167;
--color-neutral-600: #5A5048;
--color-neutral-700: #3F3832;
--color-neutral-800: #262220;
--color-neutral-900: #14110F;

/* Semantic */
--color-success-500: #16A34A;   /* green, contrast AA on white */
--color-success-100: #DCFCE7;
--color-warning-500: #D97706;   /* amber distinct from primary */
--color-warning-100: #FEF3C7;
--color-error-500:   #DC2626;
--color-error-100:   #FEE2E2;
--color-info-500:    #0369A1;   /* deep teal-blue, used SPARINGLY */
--color-info-100:    #E0F2FE;

/* Elevation (surfaces) */
--color-bg:           var(--color-neutral-0);
--color-bg-subtle:    var(--color-neutral-50);
--color-bg-muted:     var(--color-neutral-100);
--color-border:       var(--color-neutral-200);
--color-border-strong:var(--color-neutral-300);
--color-text:         var(--color-neutral-900);
--color-text-muted:   var(--color-neutral-500);
--color-text-onBrand: var(--color-neutral-0);
```

Semantic mapping (components reference semantic vars, not scales):

| Role | Token |
|------|-------|
| CTA / primary button bg | `--color-primary-500` |
| CTA hover | `--color-primary-600` |
| CTA active | `--color-primary-700` |
| Destructive action | `--color-error-500` |
| Success feedback | `--color-success-500` |
| Warning highlight | `--color-warning-500` |
| Informational chip | `--color-info-500` |
| Page bg | `--color-bg` |
| Card bg | `--color-bg` (no colored surfaces) |
| Data row hover | `--color-bg-subtle` |
| Input border | `--color-border` |
| Input border focus | `--color-primary-500` |

Dark mode tokens (Phase 3) flip neutrals and adjust primary to 400 for AA contrast. Token names don't change — components stay identical.

### 6.3 Type system

**Font pairing:**
- **Display + UI:** `Inter` (variable, 100–900). Exceptional legibility at small sizes, strong number rendering (critical for dashboards).
- **Monospace (data, codes, tracking numbers):** `JetBrains Mono`. Clear digit separation.

Hosted via Fontsource as local bundles (no Google Fonts CDN — PII residency and tracking).

**Type scale (modular, ratio 1.125 minor third — conservative for data density):**

```
--font-size-xs:   11px;   /* meta, captions */
--font-size-sm:   13px;   /* table cells, form helpers */
--font-size-base: 14px;   /* body, paragraphs */
--font-size-md:   16px;   /* inputs, buttons */
--font-size-lg:   18px;   /* section headers */
--font-size-xl:   22px;   /* page subheadings */
--font-size-2xl:  28px;   /* page titles */
--font-size-3xl:  36px;   /* landing / empty states only */

--line-height-tight: 1.15;
--line-height-snug:  1.35;
--line-height-base:  1.5;
--line-height-loose: 1.7;

--font-weight-regular: 400;
--font-weight-medium:  500;
--font-weight-semibold:600;
--font-weight-bold:    700;

--tracking-tight: -0.01em;
--tracking-base:  0em;
```

Data-dense tables use `font-size-sm`, `font-weight-regular`, `line-height-snug`, `tabular-nums` for number columns.

### 6.4 Spacing and layout

**Spacing scale — 4px base:**

```
--space-0:  0;
--space-1:  4px;
--space-2:  8px;
--space-3:  12px;
--space-4:  16px;     /* component default padding */
--space-5:  20px;
--space-6:  24px;
--space-8:  32px;
--space-10: 40px;
--space-12: 48px;
--space-16: 64px;
--space-20: 80px;
```

**Radius:**

```
--radius-sm: 4px;    /* chips, tags, inputs */
--radius-md: 8px;    /* buttons, cards */
--radius-lg: 12px;   /* modal, drawer */
--radius-full: 9999px;
```

**Elevation (one scale, used sparingly):**

```
--shadow-xs:   0 1px 2px rgba(20,17,15,0.04);
--shadow-sm:   0 2px 4px rgba(20,17,15,0.06), 0 1px 2px rgba(20,17,15,0.04);
--shadow-md:   0 4px 8px rgba(20,17,15,0.08), 0 2px 4px rgba(20,17,15,0.04);
--shadow-lg:   0 12px 24px rgba(20,17,15,0.10), 0 4px 8px rgba(20,17,15,0.06);
```

Cards default to `xs`. Dropdowns to `md`. Modals/drawers to `lg`. Never `lg` inline in page content.

**Grid:** 12-column, 24px gutter, max content width 1440px, page side padding `--space-6`.

### 6.5 Motion

```
--motion-duration-fast:   120ms;
--motion-duration-base:   200ms;
--motion-duration-slow:   320ms;
--motion-ease-out:        cubic-bezier(0.16, 1, 0.3, 1);
--motion-ease-in-out:     cubic-bezier(0.65, 0, 0.35, 1);
```

Use motion for (a) state change (fade+translate 4px) and (b) focus/hover (color only, 120ms). No page transitions on logged-in app (snappy navigation wins). `prefers-reduced-motion` disables all non-essential motion.

### 6.6 Icons

**Library: Lucide (`lucide-vue-next`).**

- **Alternatives considered:** Phosphor, Heroicons, Feather, custom SVG set.
- **Justification:** Lucide is the largest actively maintained open-source icon set with a consistent 24px stroke grid, tree-shakable imports, and a Vue 3 wrapper. 1,500+ icons covers every carrier/status need without bespoke work.
- **Trade-off:** Slightly less "personality" than Phosphor. Acceptable — brand personality lives in the color and type, not the icons.

Wrap all icons in `packages/ui/icons/Icon.vue` accepting `name: LucideIconName` and a semantic `size: 'sm' | 'md' | 'lg'`. Never import icons directly in feature code — always through the wrapper.

### 6.7 MVP component vocabulary

Each entry: **Purpose / Key props / Behavior notes / Accessibility**.

- **Button** — primary action affordance. `variant: 'primary' | 'secondary' | 'tertiary' | 'ghost' | 'destructive'`, `size: 'sm' | 'md' | 'lg'`, `loading`, `iconLeft`, `iconRight`, `disabled`. Loading state shows a spinner in place of left icon; button width does not change. A11y: native `<button>`, focus ring uses `outline` (not `box-shadow`).

- **Input** — text entry. `type`, `modelValue`, `error`, `placeholder`, `prefix`, `suffix`. Inline validation appears below input, 13px, `--color-error-500`. `error` is always a string (or empty); empty string = valid. A11y: `<input>` always has an associated `<label>`; invalid inputs get `aria-invalid="true"`.

- **Select** — single-value dropdown. Built on Reka-UI's headless Select primitive for keyboard nav + typeahead. Supports `options: {value, label, disabled?}[]` and `modelValue`. A11y: ARIA listbox, roving tabindex.

- **Checkbox / Radio / Switch** — boolean inputs. `modelValue`, `disabled`, `label`. Switch is for binary settings with immediate effect; Checkbox is for multi-select or consent.

- **Table** — simple display table. `columns` + `rows`. Sticky header, row hover, click handler per row. For < 50 rows.

- **DataGrid** — virtualized, resizable columns, inline edit. Props: `columns: GridColumn[]`, `rows`, `rowKey`, `onSort`, `onFilter`, `selection`, `stickyFirstColumn`, `renderCell`, `editableCells`. Handles 10k rows smoothly via row virtualization. This is the centerpiece of the backoffice.

- **Badge** — tiny status indicator. `variant: 'neutral' | 'success' | 'warning' | 'error' | 'info' | 'brand'`, `size: 'sm' | 'md'`.

- **Chip** — filter or selection with optional remove. Used on quoting screen for active filters.

- **Tag** — labels/metadata, visually close to Badge but neutral-only.

- **Alert** — inline feedback block. `variant`, `title`, `description`, `onDismiss?`. Never used for transient feedback (use Toast).

- **Toast** — transient feedback, top-right, auto-dismiss 4s (errors 8s, persistent option). `variant`, `title`, `description`, `action?`.

- **Modal** — blocking dialog for confirmation/forms. Never more than one visible. Focus trap, ESC closes (unless `unclosable`). Max width 560px default.

- **Drawer** — right-side slide-over panel for details or forms that don't fully block flow. Used for shipment detail, user detail.

- **Tabs** — content switcher. `modelValue`, `items: {value, label, badge?}[]`. Underline style for primary page tabs, pill style for inline filters.

- **Breadcrumb** — hierarchy location, especially for account tree ("MiCuenta > SubCuenta A > SubCuenta B"). Truncates middle when > 4 levels with a popover to expand.

- **Pagination** — controls for paged lists. `page`, `pageSize`, `total`, `onChange`. Simple prev/next + page jump for > 10 pages. Also exposes page-size selector.

- **Tooltip** — short hint on hover/focus, delay 400ms open, 0ms close. Used sparingly; if you need an explanation longer than 10 words, use HelperText instead.

- **Popover** — interactive floating content with clickable items. Used for overflow menus ("More actions").

- **Card** — surface container for grouped content. `padding: 'none' | 'sm' | 'md' | 'lg'`, `header`, `footer` slots. Never nested cards.

- **Skeleton** — layout-preserving loading state. Shape primitives: `Skeleton.Text`, `Skeleton.Rect`, `Skeleton.Circle`. Always matches dimensions of the eventual content.

- **Progress** — linear or circular, deterministic or indeterminate. Used for file upload, CFDI generation, carrier fanout indicator.

- **Avatar** — initials or image, rounded, with optional status dot. Used in header and account switcher.

- **EmptyState** — standardized "no data" screen: icon, title, description, optional primary action. Every list screen MUST have one; no silent empty tables.

- **Stepper** — multi-step progression indicator. Used in onboarding, label purchase confirm. `items: {label, status: 'pending'|'active'|'done'|'error'}[]`, `orientation: 'horizontal'|'vertical'`.

- **FormField** — wrapper pairing Label + Input/Select/etc + HelperText + ErrorText + RequiredIndicator. All forms built from FormField, never naked inputs with sibling labels.

- **DatePicker** — date and date-range. Built on Reka-UI primitives + local formatter. Honors locale from session. Keyboard navigable.

### 6.8 Design token naming structure

Three layers, as recommended by Salesforce Lightning + modern practice:

1. **Global tokens** — raw values (colors, sizes). Example: `color.primary.500 = #F25A1C`.
2. **Alias tokens** — semantic roles. Example: `color.action.primary.bg = {color.primary.500}`.
3. **Component tokens** — per-component overrides. Example: `button.primary.bg = {color.action.primary.bg}`, `button.primary.bg.hover = {color.primary.600}`.

In code: defined as TypeScript const in `packages/ui/tokens/`, compiled to CSS custom properties in `:root` (and `[data-theme="dark"]` for Phase 3).

```typescript
// packages/ui/tokens/color.ts (excerpt)
export const colorTokens = {
  primary: { 50: '#FFF4ED', /* … */ 900: '#6E2412' },
  // aliases
  action: {
    primary: { bg: 'var(--color-primary-500)', bgHover: 'var(--color-primary-600)', text: 'var(--color-neutral-0)' },
    destructive: { bg: 'var(--color-error-500)', bgHover: '#B91C1C', text: 'var(--color-neutral-0)' },
  },
} as const;
```

### 6.9 Headless library choice → **Reka-UI**

- **Alternatives considered:** Radix-Vue (merged into Reka-UI), Headless UI for Vue, roll our own.
- **Justification:** Reka-UI is the current canonical Vue 3 port of Radix primitives (formerly Radix-Vue). Covers Dialog, Popover, Select, Tooltip, Tabs, Accordion, DropdownMenu, DatePicker, Combobox, and more — all headless (zero styles, full a11y). We style them with our tokens. This is the exact right level of abstraction: we own visuals, they own a11y edge cases.
- **Trade-off:** Tight coupling to one library at the primitive layer. Mitigated by wrapping each primitive in our own component — if Reka-UI ever dies, we replace its internals without changing our public component API.

### 6.10 Key-screen layout intents

**Onboarding / registration (5-step Stepper)**

Intent: non-technical user completes account creation + first quote in < 5 minutes.

Layout:
- Centered 560px card on neutral-50 background.
- Single visible field per step (progressive disclosure). Secondary fields (phone country code, timezone) prefilled.
- Primary CTA always bottom-right, labeled with the next action ("Continuar", "Verificar email", "Crear cuenta").
- Stepper horizontal at top shows progress without being interactive (can't skip ahead).
- After account creation, land on a "Primera cotización en 2 minutos" empty-state that preloads a demo quote form.

**Multi-carrier quoting (comparison scannable < 5s)**

Intent: user sees 4-6 carrier options in one viewport, ordered by `priceCharged ASC`, with the cheapest and fastest visually distinguished.

Layout:
- Top: compact form strip (From, To, Weight, Packages) always visible. Inline, no modal.
- Below: list of QuoteCards, one per carrier option, each showing:
  - Carrier logo + service name (left, 64px)
  - `priceCharged` big (`font-size-xl`, tabular-nums)
  - Transit estimate chip (`Badge.info`)
  - "Más económico" / "Más rápido" chips on the two canonical winners (`Badge.success`)
  - Primary button "Contratar" on each card
- Results fade in as adapters return (< 5s total). A subtle Progress indicator ticks down during fanout.
- Empty state when zero results: explain why (origin/destination lane has no carriers), with CTA to enable a carrier.

Key UX decisions: **never hide the form to show results** — both must be visible because refining weight/destination is the most common next action. Results are a scrollable list, not a table — cards win for mobile, scan-ability, and variable info density.

**Main dashboard (works for 2 and 2,000 shipments)**

Layout:
- Header bar: Account switcher (hierarchy breadcrumb + tree picker), balance pill, "+ Nueva guía" primary button.
- Left sidebar: Inicio, Cotizar, Mis guías, Balance, Facturas, Reportes.
- Main content two modes (auto-switch):
  - **Low volume (< 10 shipments/30d):** "Bienvenido" empty state with a "Crea tu primera guía" big CTA, + a tiny recent-5 shipments list.
  - **High volume:** 4 KPI cards up top (total shipments, in-transit, delivered, monthly cost), below a virtualized DataGrid of recent shipments with filter chips (last 7/30/90 days, carrier, status).
- Switch threshold is a config (Q10 assumption, default 10). Changing the threshold does not change component code — only a config value.

**Label purchase confirmation (highest stakes)**

Layout:
- Modal is insufficient — use a full-page confirm screen.
- Left column: big summary (carrier + service + logo, from/to address, packages, estimated delivery).
- Right column: cost breakdown (`baseRate`, `margin`, `taxes`, `total`), balance before/after, CTA.
- Primary CTA "Confirmar y contratar" — single button. Secondary "Cancelar" as tertiary button.
- Confirmation requires a typed acknowledgement only for amounts > X threshold (configurable, default MXN 5,000).
- After click: Stepper overlay: "Reservando saldo" → "Contratando con carrier" → "Guía generada" → redirect to tracking.

No room for ambiguity here. Every number on screen is authoritative and linked to its source (click "margen" → popover explains which policy applied).

**Shipment tracking**

Layout:
- Top: Status pill (large, colored), tracking number (mono), carrier + service chip.
- Timeline left column (vertical), map right column (MX-focused, addresses geocoded).
- Events real-time via WebSocket. If no WS connection (older browser), falls back to 30s polling.
- Actions in right-side drawer: "Ver etiqueta" (PDF), "Descargar CFDI" (if issued), "Cancelar guía" (if allowed by carrier adapter).

**Backoffice rate management**

Layout:
- Two-pane: left = hierarchy tree of rate cards (carrier → service → rate card versions with validity); right = DataGrid of rate rows.
- Rate rows inline-editable (double-click cell → inline input, ESC cancels, Enter saves). Every edit creates an audit log entry.
- Bulk ops: select rows → apply margin, duplicate into new card version, set validity.
- Filters: zone, weight range, carrier service. Multi-select filter chips at top.
- Density: compact by default (~32px row height); a "comfortable" toggle.
- Override management: three tabs above the grid — "Tarifa base", "Overrides por cuenta", "Overrides por usuario/grupo" — keeping the three layers visibly separate.

### 6.11 Shared vs feature-specific component split

- **Shared (`packages/ui/`):** primitives and basic compositions that are not tied to Yadron's domain. Button, Input, DataGrid, Card, etc. These could be lifted into any project.
- **Feature-specific (`apps/web/src/features/<x>/components/`):** domain-aware compositions. E.g. `QuoteCard.vue` (knows what a quote is), `ShipmentStatusTimeline.vue`, `RateRowEditor.vue`, `TaxProfileForm.vue`.

Rule: a component graduates from feature-specific to shared only when consumed by ≥ 2 features AND has no domain vocabulary in its props.

---

## Section 7 — Development Roadmap by Phase

Phases are sequenced to maximize learning and minimize rework. Each phase closes with a clear, demoable outcome. Phases are NOT calendar estimates — solo-dev velocity varies; the goal is dependency ordering and a clean definition of "done".

Complexity legend: **S** = < 1 week, **M** = 1–2 weeks, **L** = 2–4 weeks, **XL** = 1–2 months.

### Phase 0 — Foundation (pre-MVP scaffolding)

**Goal:** empty repo to "deployable hello-world with login and one protected route". Everything AI-friendly about the rest of the roadmap depends on this phase being clean.

| Feature | Complexity | Dependencies | Decisions required before starting |
|---------|------------|---------------|--------------------------------------|
| Monorepo scaffolding (pnpm + turborepo), apps/api + apps/web + packages/ui + packages/contracts | M | — | Sections 4, 5, 6 finalized |
| `apps/api` NestJS bootstrap + Fastify adapter + ConfigModule (zod validated env) + PinoLogger + HTTP exception filter + OpenAPI generation | M | — | — |
| Prisma setup + initial schema (User, Account, Country, Currency, Permission, Role, RolePermission, UserRole) + first migration + seed script (seed MX country, MXN currency, system roles, permission catalog) | M | DB schema finalized | Section 2 finalized |
| `apps/web` Vue 3 + Vite + router + Pinia + vue-i18n + base layouts + AuthLayout + AppLayout | M | — | — |
| `packages/ui` tokens + first components: Button, Input, FormField, Card, EmptyState | M | Section 6 tokens frozen | — |
| Auth module: register (email + password), login, refresh rotation, logout, forgot/reset password flow, MFA-ready stub (TOTP deferred) | L | Prisma, Pinia session store | Section 1.7 confirmed |
| Permission module: PermissionGuard, `@RequirePermission`, PermissionResolver, Redis cache, `v-can` + `useCan` on FE, `/me/permissions` endpoint | L | Auth module | Section 3.4 confirmed |
| CI pipeline: lint, typecheck, test, build, deploy to Fly.io staging on main merge | M | Fly.io account, env vars set | Deployment target confirmed |
| Observability: OTEL instrumentation, pino JSON logs, Sentry wiring, health check endpoint | S | Grafana Cloud account | — |
| `.kiro/` steering files (project-overview, code-conventions, nestjs-standards, frontend-conventions, permission-system-primer, domain-glossary, security-baseline) | M | Section 8 — design finalized | Steering scope from Section 8.1 |

**Design/UX deliverables in this phase:**
- Tokens implemented as CSS custom properties.
- Core MVP components built and Storybook-documented: Button, Input, FormField, Card, EmptyState, Alert, Toast.
- AuthLayout + AppLayout shells.
- Login and Register screens.

**Done when:** a user can register, receive verification, log in, see an empty dashboard page that is behind a permission guard, and the whole thing deploys on every green CI run.

### Phase 1 — MVP: User hierarchy + multi-carrier quoting + rate admin

**Goal:** the three explicit MVP pillars. Zero placeholder data; zero "TODO" in the hot path.

| Feature | Complexity | Dependencies | Decisions required before starting |
|---------|------------|---------------|--------------------------------------|
| Account hierarchy: ltree schema, create child account, move subtree, list subtree, ancestor walk, tax-data sharing policy attribute | L | Phase 0 complete | Q1, Q2 confirmed |
| Users within accounts: invite by email, assign role, disable, transfer ownership | M | Account hierarchy | — |
| Roles + per-user permission overrides UI: Roles CRUD, Role permission editor, Advanced override panel | M | Permission module | Q3 confirmed |
| Carrier catalog + manual-rate carrier support: seed `carrier` + `carrier_service` rows, rate card CRUD, rate row bulk import (CSV) | L | — | Q8 confirmed |
| Carrier abstraction layer: `ICarrierAdapter`, `CarrierRegistry`, `CarrierError` taxonomy, `ManualRateCarrierAdapter` base class, a single `YadronInternal` manual carrier for testing | M | — | Section 3.3 confirmed |
| Address service: address book per account, MX postal-code → city/state expansion, basic address validation, geocoding stub (deferred to real provider Phase 3) | M | — | Postal-code dataset obtained |
| Quoting engine: multi-carrier fanout with timeout, rate resolver, quote persistence with 15-min expiry, quote-to-option flattening | L | Carrier abstraction, Address service | Sections 3.3, 3.4 confirmed |
| Backoffice rate management UI: rate card tree, DataGrid with inline edit, margin policy editor, override management (account/group/user tabs) | L | DataGrid component, Quoting | Q6 confirmed |
| Dashboard MVP: KPI cards (shipments, in-transit, delivered, monthly cost), low-volume empty state, high-volume DataGrid stub | M | — | Q10 confirmed |
| Account switcher in header (hierarchy tree picker + breadcrumb) | M | Hierarchy | — |

**Design/UX deliverables in this phase:**
- Stepper, Tabs, Breadcrumb, Badge, Chip, Tag, Table, DataGrid, Modal, Drawer, Tooltip, Popover, Skeleton, Progress, Avatar — all built to spec.
- Onboarding screens (Section 6.10).
- Multi-carrier quoting screen (comparison cards).
- Dashboard (dual-mode layout).
- Backoffice rate management screen.
- First pass at i18n: every visible string lives in `es-MX.json`; ESLint rule active.

**Done when:** a seller registers, creates 2 sub-accounts, adds rate overrides for one sub-account, runs a multi-carrier quote from the main account AND from the sub-account, and sees different final prices per the override policy. All without the platform crashing, leaking cross-tenant data (contract test passes), or requiring a developer.

### Phase 2 — First real carrier integration (FedEx) + tracking

**Goal:** move from simulated manual-rate carriers to a live, revenue-capable carrier.

| Feature | Complexity | Dependencies | Decisions required before starting |
|---------|------------|---------------|--------------------------------------|
| FedEx adapter: sandbox OAuth, quote, purchase label, cancel label, tracking fetch, webhook parser | XL | Carrier abstraction | FedEx sandbox account |
| Shipment entity + workflow: draft → purchased → in-transit → delivered, with state machine | L | Carrier adapter | — |
| Tracking webhook ingestion + polling fallback + WebSocket push to FE | L | Shipments | — |
| Tracking screen with timeline + MX-focused map | M | WebSocket, geocoding | Mapping provider: MapTiler or Mapbox |
| Label storage (S3/R2) + protected download endpoint | S | Storage infra | R2 vs S3 decided |
| Cross-tenant isolation contract tests extended to shipments | M | Shipments module | — |

**Design/UX:**
- Tracking screen production-ready.
- Label preview + download flow.

**Done when:** a user purchases a real FedEx label with their actual balance (balance still fake at this phase), downloads the PDF, and sees live tracking updates without polling.

### Phase 3 — Payments + prepaid balance + label purchase (real money path)

**Goal:** close the loop between "balance is a number in the DB" and "users actually pay us".

| Feature | Complexity | Dependencies | Decisions required before starting |
|---------|------------|---------------|--------------------------------------|
| Balance service: transactional debit/credit with idempotency key, movements log, optimistic version | L | — | — |
| Billing modality enforcement (PREPAID vs CREDIT with limit) | M | Balance | Q4 confirmed |
| Payment gateway abstraction: `IPaymentGateway`, Stripe adapter, Mercado Pago adapter | L | — | Gateway accounts + KYC |
| Webhook ingestion for Stripe + MP, signature validation, idempotent processing via outbox | L | Payment gateway | — |
| Top-up flow UI: amount selector, method picker (Card / OXXO / SPEI), confirmation, receipt | L | Payments | — |
| Label purchase flow connected to real balance (Section 3.5 sequence) | L | Balance + FedEx adapter | — |
| Dark mode polish (Phase 12 → polish now that component surface is complete) | M | — | Q12 confirmed |

**Design/UX:**
- Top-up and purchase confirmation screens production-ready.
- Transactional feedback (Toast on success, Alert on failure, Stepper during multi-stage operations).

**Done when:** a user tops up via OXXO, waits for confirmation, purchases a FedEx label, and the balance is correctly debited with a fully traceable movement chain.

### Phase 4 — CFDI invoicing + PAC integration + tax-data inheritance

**Goal:** compliance with MX fiscal requirements. This unlocks real B2B sales.

| Feature | Complexity | Dependencies | Decisions required before starting |
|---------|------------|---------------|--------------------------------------|
| Tax profile CRUD (per country JSON Schema driven form) | M | Country table | — |
| Tax-data inheritance resolver (walk hierarchy SHARE_DOWN) | M | Hierarchy | Q2 confirmed |
| `IPacAdapter` + Finkok adapter + SW Sapien fallback | XL | — | Finkok contract signed |
| CFDI issuance flow: per-shipment and consolidated (daily/weekly/monthly) jobs | L | Outbox + queue | Q5 confirmed |
| CFDI XML + PDF storage + download endpoint | S | Storage | — |
| Invoices screen: list with filters, download XML/PDF, cancellation request | M | — | — |
| Invoice frequency setting per account with inheritance | S | — | — |

**Design/UX:**
- Tax profile forms (dynamic from JSON Schema).
- Invoices list screen.
- Inline "Issuing CFDI" Progress states where applicable.

**Done when:** issuing a per-shipment CFDI works end-to-end in Finkok production, a weekly consolidated CFDI is auto-generated on Monday 06:00 CST, and a sub-account with `ISOLATE` policy cannot issue CFDIs without its own tax profile.

### Phase 5 — Additional carriers (Estafeta, DHL, Redpack)

**Goal:** validate that the adapter pattern holds. If any of these forces core changes, the abstraction failed.

Per carrier (roughly M-L each): OAuth/credentials, quote, purchase, cancel, tracking, webhook, mapper, test fixtures, smoke test.

**Acceptance:** adding a new carrier = only files under `modules/carriers/adapters/<name>/` are touched + two catalog rows inserted. Enforced by `carrier-interface-compliance` hook (Section 8.4).

### Phase 6 — Backoffice reports + audit log consumer views

- Cost / billing / movements reports with date-range filters + export (CSV/XLSX).
- Audit log viewer (paginated + filterable by actor/action/target).
- Materialized view `v_monthly_shipment_rollup` for dashboard KPI acceleration.

### Phase 7 — Shopify integration

- OAuth app install flow.
- Order sync webhook.
- Auto-quote + auto-fulfillment (carrier selection rule engine).
- Status sync back to Shopify order.

### Phase 8 — Internationalization expansion

- Add US + Colombia + Brazil country rows + locales.
- Per-country tax profile schemas.
- Currency FX handling for cross-currency quotes.
- English (`en-US`) locale complete.

### Phase 9 — Scale / hardening

- Partition `shipment` and `tracking_event` by month.
- PostgreSQL RLS as second enforcement layer.
- Migration from Fly.io → AWS Fargate + RDS.
- Formal SOC 2 readiness checklist.

### Phase-to-decision dependency summary

| Decision | Must be made before |
|----------|----------------------|
| Frontend framework (Vue) | Phase 0 |
| Token scale + primary color | Phase 0 |
| Permission model resolution order | Phase 0 |
| Hierarchy storage (ltree) | Phase 1 |
| Tax-data inheritance semantics | Phase 4 |
| PAC selection (Finkok) | Phase 4 |
| Payment gateways (Stripe + MP) | Phase 3 |
| Multi-tenancy model (shared DB) | Phase 0 |
| Dark mode | Phase 3 (deferred from Phase 0 by Q12) |

---

## Section 8 — Kiro Agent Context Architecture

This section is treated with the same rigor as the code architecture. The thesis: **solo dev + AI is the team composition for the lifetime of the project**; the quality of the context fed to the agent on every session directly gates the velocity and quality of every feature.

Four layers work together:

- **Steering** (always-active): the project's common sense. Loaded in every session.
- **Skills** (on-demand): expertise packs for specific recurring tasks. Loaded only when needed.
- **Powers** (MCP + workflows): capabilities that require external tools (carrier sandboxes, PACs, DB inspectors).
- **Hooks** (IDE triggers): proactive automations that enforce rules, reminders, and structural compliance.

### 8.1 Steering (always-active)

Stored in `.kiro/steering/`. Each file is a few hundred lines max — the goal is load-once-load-right.

| File | Purpose | Contents outline | Why always-active |
|------|---------|--------------------|---------------------|
| `project-overview.md` | One-page mental model: what Yadron is, who uses it, what's in/out of scope, deployment targets. | Product pitch / users (end-user + backoffice) / scope boundary / MVP definition / core constraints (Mexico-first, permission-based auth, modular monolith) / glossary pointer. | Agent must know the product every single session. |
| `code-conventions.md` | The universal rules from Section 5. | TS strict, type-vs-interface, naming, file layout, no-any, no-default-export, commit style, pagination shape, error envelope, env var naming. | Every edit risks violating these if not always loaded. |
| `nestjs-standards.md` | How we write backend code. | Module layout (controllers/services/domain/repositories/workers/dto/guards), DTO validation with class-validator, global guards (JwtGuard, PermissionGuard, CsrfGuard), exception filter, request lifecycle, OpenAPI decorators, Prisma usage, transaction patterns, repository base class. | Every backend edit needs these rules. |
| `frontend-conventions.md` | How we write frontend code. | SFC internal order (Section 5.6), composables naming, Pinia stores scope, feature folder structure, token-only styling, `useCan`/`v-can`, route meta `permission`, i18n usage, no hardcoded strings, dataGrid usage patterns. | Every frontend edit needs these rules. |
| `permission-system-primer.md` | The spine: why permission-based not role-based, resolution order, scopes, catalog, enforcement points. | Definitions (permission, role, scope) / catalog structure / resolver order with worked examples / FE+BE enforcement / permVersion invalidation / how to add a new permission. | Permissions touch nearly every feature — getting this wrong is a security bug. |
| `domain-glossary.md` | Canonical Mexican-Spanish shipping terms + English equivalents. | guía (label/AWB) / paquetería (carrier) / tarifa (rate) / sub-usuario (sub-user) / timbrado (stamping/CFDI issuance) / CFDI / PAC / RFC / remitente (sender) / destinatario (recipient) / acuse / pólizas / zona / cobertura. | Agent must speak the product's language. |
| `security-baseline.md` | OWASP Top 10 adherence, PII/fiscal residency, token lifecycle, secret handling, rate limiting, audit-worthy actions, crypto choices (Argon2id, Ed25519). | Classified data (PII/fiscal/financial) / storage rules / transit rules / RLS plan / rate-limit buckets / audit log schema / which actions must be audited / threat model summary. | Every feature must be evaluated through the security lens. |
| `testing-standards.md` | Pyramid, tools, coverage targets, property-based testing policy, test naming. | Unit (Jest) / integration (Testcontainers) / E2E (Playwright) / PBT (fast-check) — where each applies / coverage targets / test-per-bug policy / fixtures convention. | Without this, tests drift in style and coverage. |
| `i18n-and-money.md` | Money type + currency + locale rules. | Money = bigint minor units + ISO-4217 / never float / conversion rules / FX event model / vue-i18n ICU usage / locale resolution / country tax schema pattern / date formatting. | Every feature touches one of these. |
| `git-and-commit-flow.md` | Conventional Commits, branching, PR template, reviewer bot (AI) expectations. | Commit format / scopes allowed / PR body template / release notes auto-gen / trunk-based flow / hotfix process. | Applies to every commit. |

**Additional Steering files proposed and justified:**

- `observability-standards.md` — pino fields required on every log (`traceId`, `userId`, `accountId`), when to add a span, metric naming, alert thresholds. Justification: logs are produced in every feature; quality must be consistent.
- `error-handling-playbook.md` — DomainError subclass policy, error-code enum maintenance, retry classification. Justification: error handling is wrong more often than right — this keeps the agent aligned.

All other cross-cutting rules live in Skills, not Steering, because they're not needed on every task.

### 8.2 Skills (on-demand)

Stored in `.kiro/skills/`. Each skill has a clear trigger — the agent activates it when the user's prompt matches the trigger keywords. Activation loads full expertise; without activation, context stays lean.

| Skill | Trigger context | Contents outline | Why Skill not Steering |
|-------|------------------|--------------------|---------------------------|
| `carrier-integration-pattern.md` | "implement carrier", "new adapter", any prompt mentioning FedEx/Estafeta/DHL/Redpack/Paquete Express + "integrate"/"adapter"/"add" | Step-by-step: create `modules/carriers/adapters/<code>/`, implement `ICarrierAdapter`, mapper pattern, error mapping table, idempotency keys per call, test fixture format, sandbox OAuth conventions, webhook parsing, rate-card import wizard. | Only touched when adding a carrier; otherwise noise. |
| `permission-system-implementation.md` | "add permission", "new role", "protect route", "data scope", "audit log for X" | How to add a permission code to the catalog / update Role permission mappings / apply `@RequirePermission` to controller / update FE route meta / update Pinia permissions store / add `v-can` directive usage / test resolver decision. | Deeper than the primer; only needed when actively changing permissions. |
| `account-hierarchy-logic.md` | "move account", "sub-account", "subtree", "ancestor walk", "tax data inheritance", "hierarchy" | ltree operators cheat sheet / migration patterns for moving subtrees / ancestor walk with tax-profile resolution / invariants (depth, parent, path prefix) / performance notes / testing cross-tenant isolation. | Only relevant to hierarchy-touching features. |
| `cfdi-invoicing-flow.md` | "CFDI", "timbrado", "invoice", "Finkok", "SAT", "tax", "factura" | Finkok API surface / SW fallback pattern / per-shipment vs consolidated scheduling / required fields by uso_cfdi / regimen_fiscal / sandbox credentials usage / XSD validation / cancellation flow / retention policy. | MX fiscal domain is deep; only needed when touching invoicing. |
| `carrier-rate-calculation.md` | "rate resolution", "override", "margin policy", "effective rate", "tariff" | The override resolution algorithm (pseudocode) / margin formula types / validity-range conflict resolution / cache keys / property tests spec / how to audit a price. | Hot path but narrow domain — Skill not Steering. |
| `onboarding-and-auth-flows.md` | "register", "onboarding", "signup", "password reset", "MFA", "verify email", "invite user" | Step-by-step onboarding logic / email templates / token flows / MFA setup (TOTP) / invite-accept flow / password policy. | Used during specific auth-flow work. |
| `design-system-usage.md` | "new component", "UI", "form", "modal", "table", "design token", "accessibility" | When to use each MVP component / token precedence rules / a11y checklist per component / Storybook authoring / how to compose new feature-specific components from primitives / anti-patterns. | Frontend-only concerns; too big for Steering. |

**Additional Skills proposed and justified:**

- `payment-gateway-integration.md` — Stripe + Mercado Pago patterns, webhook signing, Radar rules, reconciliation. Justification: payments are a full integration surface, narrower than carriers but deep.
- `shopify-integration.md` — OAuth app install, Orders API, fulfillment sync, webhook registration. Justification: only relevant for Phase 7.
- `audit-logging.md` — which actions to audit, what to put in `before`/`after`, correlation via `traceId`, retention, export for compliance. Justification: audit choices are easy to get wrong.
- `background-jobs.md` — BullMQ patterns: queue names, job schemas, concurrency, retries, dead-letter, idempotency keys, observability, job versioning. Justification: workers are subtle; the agent benefits from a focused pattern doc.
- `api-error-handling.md` — DomainError taxonomy, HTTP mapping, retryable vs non-retryable, how to introduce a new error code, frontend consumption via `error.code`. Justification: error handling is where rigor slips.
- `db-migration-workflow.md` — Prisma migrate flow, zero-downtime patterns (add column → backfill → rename → drop), review checklist, rollback plan. Justification: migrations are high-risk operations.
- `pbt-testing-patterns.md` — fast-check arbitraries for Yadron domain (Money, Address, Account tree, override stacks), property templates (associativity, idempotence, determinism), shrink strategies. Justification: PBT is the force-multiplier for correctness; needs its own skill.
- `websocket-realtime.md` — tracking push channels, authentication, scaling considerations. Justification: narrow feature but subtle.

### 8.3 Powers (MCP + workflows)

Powers bundle MCP servers + workflow guides. They extend what the agent *can do*, not just what it *knows*.

| Power | Phase when relevant | MCP tools required | Workflow enabled | Context required |
|-------|----------------------|---------------------|---------------------|---------------------|
| `carrier-api-sandbox` | Phase 2+ (first FedEx integration) onwards | MCP wrapping each carrier's sandbox (FedEx, Estafeta, DHL, Redpack) for quote/purchase/tracking calls; credentials injected from `.env` | Agent can exercise the adapter it's writing against the real sandbox in a tight loop without a human in the middle. Contract tests generated from sandbox responses. | `carrier-integration-pattern` Skill + `nestjs-standards` Steering |
| `cfdi-pac-integration` | Phase 4 | MCP wrapping Finkok + SW Sapien sandbox APIs | Issue a test CFDI, validate XSD, cancel it, retrieve status — all without leaving the IDE. Critical for iterating on XML generation. | `cfdi-invoicing-flow` Skill + `i18n-and-money` Steering |
| `database-schema-inspector` | Every phase | MCP reading live PG schema, listing tables/columns/indexes/constraints, running read-only SQL | Agent validates migrations against live schema, inspects query plans (EXPLAIN), suggests indexes. No more stale assumptions about schema. | `nestjs-standards` + `db-migration-workflow` Skill |
| `postman-or-api-client` | Every phase after Phase 0 | MCP hitting our own `/api/v1/*` in dev or staging | Agent can smoke-test a freshly-built endpoint end-to-end, provide a cURL demo in the PR. Especially valuable before writing E2E tests. | `api-error-handling` Skill |

**Additional Powers proposed and justified:**

- `postgres-performance-advisor` — MCP that runs `EXPLAIN ANALYZE` on provided queries, reports slow queries from pg_stat_statements, suggests indexes. Solo dev benefits from an always-on DBA-like assistant. Phase 1+.
- `shopify-dev-store` — MCP backed by a Shopify partner dev store. Install app, trigger order, see webhook. Phase 7.
- `payment-gateway-sandbox` — MCP for Stripe + MP test modes: trigger top-up, simulate webhook, refund. Phase 3.
- `sentry-error-explorer` — MCP that reads the last N Sentry issues with `stacktrace` + `context` + `breadcrumbs`, filtered by fingerprint. Turns triage into a single prompt. All phases after Phase 0.
- `grafana-dashboard-reader` — MCP that fetches time-series from our Grafana instance (p95 latency, error rate, queue depth). Makes "is this change causing regressions?" answerable in-IDE. Phase 2+.
- `stripe-event-replayer` — MCP to re-send a production-like webhook event to dev for idempotency testing. Phase 3.
- `openapi-client-regenerator` — Power that runs `openapi-typescript-codegen` against the latest `/api/v1/openapi.json` and updates `packages/contracts`. Triggered after backend API changes. All phases.

### 8.4 Hooks (IDE triggers)

Hooks are proactive. They fire on editor events (save, commit, prompt) and either run a command or ask the agent to review/fix. Each one is scoped as narrowly as possible to avoid noise.

| Hook | Trigger event | Action | Scope | Rationale |
|------|----------------|---------|--------|------------|
| `enforce-module-structure` | `fileCreated` | askAgent: "Verify the new file respects the module layout documented in `nestjs-standards.md` / `frontend-conventions.md`. If the file belongs in a different folder, propose the move." | `apps/api/src/modules/**`, `apps/web/src/features/**` | Prevents drift early, at zero cost. |
| `permission-guard-check` | `fileEdited` | askAgent: "Check every new `@Controller` method in this file has a `@RequirePermission(...)` decorator. If missing, propose the correct permission code." | `apps/api/src/modules/**/controllers/*.ts` | Forgetting the guard is a critical security bug — catch it immediately. |
| `design-token-compliance` | `fileEdited` | runCommand: `pnpm lint:tokens` (custom script) — fails if any raw hex or raw px value found in `<style>` or `.css`. | `**/*.vue`, `**/*.css`, `apps/web/**`, `packages/ui/**` | Design consistency is non-negotiable. |
| `test-coverage-reminder` | `postToolUse` (on "write" tools) | askAgent: "You modified a `.service.ts` or `.domain/*.ts` file. Does it still have corresponding test coverage? If tests exist, are they still passing? If not, propose a test first." | write operations against `apps/api/src/modules/**/services/**` and `**/domain/**` | Keeps TDD discipline without blocking. |
| `migration-model-sync` | `fileEdited` | runCommand: `pnpm prisma migrate diff --from-schema-datamodel prisma/schema.prisma --to-schema-datasource prisma/schema.prisma --exit-code` — warns if schema changed without new migration. | `apps/api/prisma/schema.prisma` | Prevents merging schema changes without migrations. |
| `carrier-interface-compliance` | `fileCreated`, `fileEdited` | askAgent: "This adapter under `modules/carriers/adapters/<code>/` must implement `ICarrierAdapter` fully, normalize all errors to `CarrierError`, and not leak raw SDK types. Check compliance against `carrier-integration-pattern` skill." | `apps/api/src/modules/carriers/adapters/**/*.ts` | Carrier abstraction is our extensibility point; a leak breaks it. |

**Additional Hooks proposed and justified:**

- `forbidden-import-check` — `fileEdited`, runCommand on `eslint --rule eslint-plugin-boundaries`. Scope: `apps/api/src/**`. Rationale: enforces module boundary rule at IDE speed, not CI speed.
- `dto-validation-presence-check` — `fileEdited` on `*.dto.ts`, askAgent to verify every field has `class-validator` decorators or a documented reason for none. Rationale: missing validation is the #1 cause of API misuse bugs.
- `audit-log-on-sensitive-actions` — `postToolUse` on writes to `**/services/*.ts`, askAgent to check if any new `@RequirePermission('...')`-gated method with effect category `DESTRUCTIVE` or `FINANCIAL` calls `auditLogger.log(...)`. If missing, propose the call. Rationale: audit compliance.
- `missing-index-on-foreign-key` — `fileEdited` on `schema.prisma`, askAgent to check that every new `@relation` has a corresponding `@@index`. Rationale: PG does not auto-index FKs; missing indexes are common perf bugs.
- `openapi-contract-sync` — `postToolUse` on write to `apps/api/src/modules/**/controllers/**`, runCommand: `pnpm generate:contracts`. Rationale: keeps frontend types in sync with backend automatically.
- `i18n-key-extraction` — `fileEdited` on `*.vue`, askAgent to check template for literal user-facing strings and propose moving them to `locales/es-MX.json`. Rationale: prevents i18n debt accumulation.
- `commit-message-lint` — `preToolUse` on git commit tool, runCommand: `commitlint`. Rationale: catches convention violations before the commit lands.

### 8.5 Context architecture summary

**Overview table:**

| Layer | Count (MVP) | Count (full spec) | Primary purpose |
|-------|--------------|---------------------|------------------|
| Steering (always-active) | 10 | 12 | Universal project memory loaded every session |
| Skills (on-demand) | 7 | 15 | Deep expertise loaded only when triggered |
| Powers (MCP + workflows) | 4 | 11 | External tool access to accelerate iteration |
| Hooks (IDE triggers) | 6 | 12 | Proactive enforcement, reminders, automations |

**Minimum viable context configuration — Phase 0 + Phase 1 (from first commit):**

Steering (active from commit 1):
- `project-overview.md`
- `code-conventions.md`
- `nestjs-standards.md`
- `frontend-conventions.md`
- `permission-system-primer.md`
- `domain-glossary.md`
- `security-baseline.md`
- `testing-standards.md`
- `i18n-and-money.md`
- `git-and-commit-flow.md`

Skills (scaffolded, loaded when needed):
- `permission-system-implementation.md`
- `account-hierarchy-logic.md`
- `carrier-rate-calculation.md`
- `onboarding-and-auth-flows.md`
- `design-system-usage.md`
- `db-migration-workflow.md`
- `pbt-testing-patterns.md`

Powers (required):
- `database-schema-inspector` (day 1)
- `postman-or-api-client` (day 1, after Phase 0 API is up)
- `openapi-client-regenerator`-style power (Phase 1)

Hooks (enabled from commit 1):
- `enforce-module-structure`
- `permission-guard-check`
- `design-token-compliance`
- `migration-model-sync`
- `forbidden-import-check`
- `dto-validation-presence-check`

**Deferred to Phase 2+:**

- Steering: `observability-standards.md`, `error-handling-playbook.md` (scaffolded earlier but hardened once first real carrier is in).
- Skills: `carrier-integration-pattern` (Phase 2), `cfdi-invoicing-flow` (Phase 4), `payment-gateway-integration` (Phase 3), `shopify-integration` (Phase 7), `audit-logging` (Phase 6), `background-jobs` (Phase 2 when workers land), `api-error-handling` (Phase 2), `websocket-realtime` (Phase 2).
- Powers: `carrier-api-sandbox` (Phase 2), `cfdi-pac-integration` (Phase 4), `payment-gateway-sandbox` (Phase 3), `sentry-error-explorer` (Phase 2), `grafana-dashboard-reader` (Phase 2), `shopify-dev-store` (Phase 7), `stripe-event-replayer` (Phase 3), `postgres-performance-advisor` (Phase 2).
- Hooks: `carrier-interface-compliance` (Phase 2), `audit-log-on-sensitive-actions` (Phase 2), `missing-index-on-foreign-key` (Phase 1 — enable as soon as schema grows), `openapi-contract-sync` (Phase 1), `i18n-key-extraction` (Phase 1), `test-coverage-reminder` (Phase 1), `commit-message-lint` (Phase 0 ideally).

**Sizing rationale:**

- **Steering at 10 files / ~3-5k words total** is load-on-every-session. Target ceiling: 12 files. Beyond that, the agent's working memory degrades.
- **Skills at 7-15 files** activate selectively. No cap beyond organizational clarity — if a skill can't be described in 200 lines, it should be split.
- **Powers at 4-11** — scoped by phase. Each Power is "do something external"; scope drives count.
- **Hooks at 6-12** — narrowly scoped, almost-zero runtime cost. More is fine as long as each one's scope is tight.

This architecture is the "second codebase" of Yadron. It is maintained with the same PR discipline as the product code — changes to Steering/Skills/Powers/Hooks go through the same review ritual (AI-assisted self-review for the solo dev).

---

## Closing note

This document is a contract with itself and with the AI agent that will build Yadron with its author. Every section encodes a decision that was explicitly considered, alternatives rejected with reasons, and trade-offs surfaced. If any section is outgrown, the right response is not to drift — it's to update this document and propagate the change through Steering.

The product goal is a generational leap over Envia.com / Pak2Go; the process goal is to make that leap achievable by one human and one agent by being relentless about clarity, modularity, and the quality of context at every step.
