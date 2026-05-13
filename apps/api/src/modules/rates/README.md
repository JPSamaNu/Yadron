# `src/modules/rates`

The **rate-resolution + backoffice rate admin** module for the Yadron
API. Tasks 19.1 – 19.5, 19.9, 19.10 (`P1.5` in the spec). Owns the
resolver, the margin-policy + three override tables, the cache
versioning scheme, and the backoffice controllers operators use to
edit any of them.

## Responsibility

- Implement `resolveEffectiveRate(ctx)` — the deterministic,
  Money-safe function the quoting engine calls for every carrier
  quote. Returns an `EffectiveRate` stamping `basis` so the UI
  can answer "why this price?".
- Own the three override tables (`user_rate_override`,
  `group_rate_override`, `account_rate_override`) + the carrier-level
  `margin_policy` table.
- Provide a Redis-backed cache with per-user + per-tenant version
  bumps so edits invalidate stale entries on the next request
  (requirement 9.7).
- Expose `/backoffice/rates/*` endpoints gated by
  `backoffice.rates.edit` + `backoffice.rates.override.edit`. Every
  mutation writes its audit row inside the same `$transaction` and
  bumps the cache.
- Export `RateResolverService` as the `IRateResolver` port the
  `quoting` module consumes (design §3.3).

## What lives here

| File                                                        | Role                                                                        |
| ----------------------------------------------------------- | --------------------------------------------------------------------------- |
| `rates.module.ts`                                           | Nest module wiring. Registers repositories, services, controllers.          |
| `domain/margin-policy-types.ts`                             | `MarginPolicy`, `MarginTier`, `EffectiveRate`, `EffectiveRateBasis`.        |
| `domain/rate-override-types.ts`                             | Per-table override types + the discriminated `RateOverrideRecord`.          |
| `domain/apply-margin.ts`                                    | `applyMargin` / `computeMargin` / `passthroughMargin` — Money-safe, pure.   |
| `services/rate-resolver.service.ts`                         | The resolver. Walks USER → GROUP → ACCOUNT → POLICY_DEFAULT → ROLE.         |
| `services/rate-cache.service.ts`                            | Redis-backed cache with per-user + per-tenant version bumps.                |
| `services/margin-policy.service.ts`                         | CRUD orchestration for `margin_policy`. Audit + cache invalidation.        |
| `services/rate-override.service.ts`                         | CRUD orchestration for all three override tables.                           |
| `repositories/margin-policy.repository.ts`                  | Prisma wrapper over `margin_policy`.                                        |
| `repositories/rate-override.repository.ts`                  | Prisma wrapper routing `target` to the right table.                         |
| `controllers/rate-cards.controller.ts`                      | `/backoffice/rates/cards` CRUD (delegates to `CarrierRateCardService`).     |
| `controllers/margin-policies.controller.ts`                 | `/backoffice/rates/margin-policies` CRUD.                                   |
| `controllers/rate-overrides.controller.ts`                  | `/backoffice/rates/overrides/:target` CRUD.                                 |
| `dto/*.ts`                                                  | Zod-driven request validation.                                              |
| `tests/unit/*.spec.ts`                                      | Vitest unit tests for apply-margin, cache, resolver.                        |
| `index.ts`                                                  | Public barrel — every consumer imports through this file.                   |
| `CONTRACT.md`                                               | Changelog of breaking changes to the barrel.                                |

Persistence lives in `prisma/schema.prisma::MarginPolicy /
UserRateOverride / GroupRateOverride / AccountRateOverride`; the
migration `prisma/migrations/20260516090000_rate_overrides/
migration.sql` creates:

- The `margin_policy_kind` enum (`PERCENT | FLAT | TIERED`).
- `margin_policy` with indexes on `(carrier_catalog_id, active)` +
  `valid_from`.
- `user_rate_override` / `group_rate_override` /
  `account_rate_override` with the shared column layout + indexes
  per target id + validity range.

## Resolution order (requirement 9.1)

```
USER_OVERRIDE → GROUP_OVERRIDE → ACCOUNT_OVERRIDE (ltree ancestors)
             → POLICY_DEFAULT → ROLE (pass-through)
```

At each step the resolver calls a repository method that filters by
`active = true` + validity-window containment + optional `service_code`
match.

## Invariants

- **Deterministic.** Same `(userId, accountId, carrierCode,
  serviceCode, baseRate, weightKg, at)` + same DB state → same
  `EffectiveRate`.
- **Total.** `finalPrice = baseRate + margin` in one currency.
- **Money-safe.** No intermediate floats; `Money.mul({ numerator,
  denominator })` handles percent margins without IEEE-754 drift.
- **Mixed-currency safe.** `applyMargin` throws `MixedCurrencyError`
  when FLAT / TIERED rows use a currency different from the base
  rate (requirement 9.8).
- **Non-negative margin ⇒ non-decreasing price.** DTO layer enforces
  `percent >= 0` + `flatAmount >= 0`; `applyMargin` propagates to
  `finalPrice >= baseRate` (requirement 9.5).
- **Cache keys carry the version.** Version bumps make old keys
  unreachable without requiring a delete sweep.
- **Writes bump the cache.** Every mutation in `MarginPolicyService`
  / `RateOverrideService` bumps the cache marker for the affected
  users / tenant.

## Usage

### Resolve an effective rate

```ts
import { RateResolverService, type EffectiveRate } from '@/modules/rates';
import { Money } from '@/core/money/money';

constructor(private readonly resolver: RateResolverService) {}

async quoteOne(carrierQuote: CarrierQuote, ctx: QuoteContext): Promise<EffectiveRate> {
  return this.resolver.resolveEffectiveRate({
    userId: ctx.userId,
    accountId: ctx.accountId,
    tenantRootId: ctx.tenantRootId,
    carrierCode: carrierQuote.carrierCode,
    serviceCode: carrierQuote.serviceCode,
    baseRate: carrierQuote.cost, // Money
    weightKg: ctx.totalWeightKg,
  });
}
```

### Create a user-level override

```ts
import { RateOverrideService } from '@/modules/rates';

await rateOverrides.create({
  target: 'USER',
  userId: user.id,
  carrierCatalogId,
  serviceCode: null,
  kind: 'PERCENT',
  percent: '7.5',
  flatAmount: null,
  flatCurrency: null,
  tiers: null,
  validFrom: new Date(),
  validTo: null,
  active: true,
  tenantRootId: tenantRoot,
  actorUserId: actor.id,
});
```

### Create a tiered margin policy

```ts
await marginPolicies.create({
  carrierCatalogId,
  kind: 'TIERED',
  percent: null,
  flatAmount: null,
  flatCurrency: null,
  tiers: [
    { weightMaxKg: 1, amount: '10.00', currency: 'MXN' },
    { weightMaxKg: 5, amount: '25.00', currency: 'MXN' },
    { weightMaxKg: 25, amount: '50.00', currency: 'MXN' },
  ],
  validFrom: new Date(),
  validTo: null,
  active: true,
  tenantRootId: tenantRoot,
  actorUserId: actor.id,
});
```

## Permissions

| Resource                     | Permission                       |
| ---------------------------- | -------------------------------- |
| Rate cards read              | `backoffice.rates.read`          |
| Rate cards / rows write      | `backoffice.rates.edit`          |
| Margin policies read         | `backoffice.rates.read`          |
| Margin policies write        | `backoffice.rates.edit`          |
| Overrides read / write       | `backoffice.rates.override.edit` |

## Mexican-Spanish vocabulary

- **Tarifa** surfaces as `CarrierRateCard` / `CarrierRateRow` (in
  the `carriers` module) and `EffectiveRate` (this module).
- **Margen / política de margen** → `MarginPolicy`.
- **Override por usuario / grupo / cuenta** → `UserRateOverride` /
  `GroupRateOverride` / `AccountRateOverride`.

## Non-goals

- **Rate card CSV import.** The `CarriersModule` owns the rate-row
  shape; a CSV import endpoint lands with the backoffice UI work.
- **Property-based tests (tasks 19.6 – 19.8).** Marked optional in
  the spec and postponed until the PBT test harness is on the
  roadmap; the existing unit tests cover the invariants qualitatively.
- **Rate-card overlap warning toast.** The service raises
  `RateCardOverlapError` on create; the UI-side warn-before-save
  surfaces with the backoffice editor.
- **Dimensional weight.** Resolution keys off `weightKg` only.
  Volumetric weight is a P3 concern once real API carriers ship
  their rate shapes.
