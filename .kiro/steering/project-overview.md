# Project Overview — Yadron

## What is Yadron?

Yadron is a multi-carrier shipping platform (paquetería multi-carrier) for Mexico, designed for international scale. It provides:

- **End-user module** — registration, multi-carrier quoting, label purchase (guía), shipment tracking, prepaid balance top-up, flexible CFDI invoicing, dashboard.
- **Backoffice** — carrier catalog, rate cards with validity windows, margin policies, per-user/group/account overrides, credit vs prepaid modality, reports, audit trail.
- **Account hierarchy** — unbounded tree of accounts (PostgreSQL `ltree`), sub-users, tax-data inheritance.

## Who uses it?

| Persona | Description |
|---------|-------------|
| End user (SMB shipper) | Quotes, purchases labels, tracks shipments, manages balance and invoices. |
| Backoffice operator | Manages carrier rates, margin policies, overrides, reports. |
| Account owner | Creates sub-accounts, invites sub-users, manages tax profiles and billing. |

## Architecture summary

- **Modular monolith** — NestJS modules with strict inter-module contracts. No microservices.
- **Backend**: NestJS 10 + Fastify + TypeScript strict mode.
- **Frontend**: Vue 3 + Vite + `<script setup>` + TypeScript.
- **Database**: PostgreSQL 16 (ltree, jsonb, tstzrange). ORM: Prisma 5.
- **Queue**: BullMQ (Redis-backed) for async processing.
- **Monorepo**: pnpm workspaces + Turborepo caching.
- **Shared types**: `packages/contracts` (OpenAPI types + domain types shared between FE/BE).
- **Design system**: `packages/ui` (Vue 3 components + design tokens).

## Key modules

```
apps/api/src/modules/
├── auth/          — login, refresh, password, MFA, CSRF
├── users/         — user CRUD, invitations, groups
├── accounts/      — hierarchy (ltree), tax profiles, settings
├── permissions/   — roles, grants, resolver, guards
├── carriers/      — adapter registry, FedEx/Estafeta/DHL/Redpack/manual
├── quoting/       — multi-carrier fan-out quote engine
├── rates/         — rate resolution, margin policies, overrides
├── shipments/     — purchase label, cancel, tracking
├── addresses/     — address book, postal code lookup
├── balance/       — movements, prepaid/credit modality
├── payments/      — Stripe, Mercado Pago, webhooks
├── invoicing/     — CFDI (Finkok/SW Sapien PAC adapters)
├── reports/       — cost/billing/movement reports
└── shopify/       — order sync (Phase 7)
```

## Deployment targets

| Phase | Compute | Database | Frontend |
|-------|---------|----------|----------|
| MVP (P0–P2) | Fly.io `qro` region | Fly Postgres (managed) | Cloudflare Pages |
| Production (P3+) | AWS Fargate | RDS PostgreSQL (multi-AZ) | Cloudflare Pages |

Redis: Upstash (Phase 1) → ElastiCache (Phase 3+).

## Core constraints

1. **Mexico-first, multi-country-ready.** Only `es-MX` + `MXN` populated at Phase 1; i18n infrastructure present from commit 1.
2. **Permission-based auth** — permissions are the source of truth; roles are convenience presets. See `permission-system-primer.md`.
3. **Solo developer + AI agent** is the permanent team. Every structural decision optimizes for minimal context loading.
4. **OWASP Top 10 coverage**, critical-action audit trail, least privilege everywhere.
5. **No floating-point money.** `Money = { amount: bigint (minor units), currency: ISO-4217 }`.

## MVP definition (Phase 0–1)

Phase 0 delivers: deployable API with auth, permission guard, observability, Kiro steering baseline.
Phase 1 delivers: account hierarchy, quoting, rate admin, address book, carrier abstraction.

## Canonical references

- Authoritative design: `.kiro/specs/yadron-platform/design.md`
- Requirements (EARS format): `.kiro/specs/yadron-platform/requirements.md`
- Domain glossary: `.kiro/steering/domain-glossary.md`
- Permission system: `.kiro/steering/permission-system-primer.md`
