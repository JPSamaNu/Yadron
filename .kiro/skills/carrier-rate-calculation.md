# Skill: Carrier Rate Calculation

## When to activate
- Working on the rates module (margin policies, overrides)
- Implementing or debugging the quoting fanout
- Adding a new carrier adapter
- Modifying rate resolution logic

## Key files
- `apps/api/src/modules/rates/services/rate-resolver.service.ts` — 5-layer resolution
- `apps/api/src/modules/rates/domain/margin-policy.ts` — PERCENT, FLAT, TIERED
- `apps/api/src/modules/rates/services/rate-cache.service.ts` — per-user/tenant cache
- `apps/api/src/modules/rates/repositories/` — override CRUD
- `apps/api/src/modules/quoting/services/quoting.service.ts` — fanout orchestrator

## Rate resolution order (5 layers)

```
1. UserRateOverride    — per-user override for (carrier, service, zone pair)
2. GroupRateOverride   — per-group override
3. AccountRateOverride — per-account override
4. MarginPolicy        — default policy (PERCENT/FLAT/TIERED)
5. CarrierRateRow      — raw carrier cost (base rate)
```

First match wins. Each layer can override the margin applied to the base rate.

## Effective rate formula

```
effectiveRate = baseRate + margin
margin = applyPolicy(policy, baseRate, weight, declaredValue)
```

### Policy types
- **PERCENT**: `margin = baseRate * percentage / 100`
- **FLAT**: `margin = flatAmount` (fixed Money value)
- **TIERED**: lookup by weight bracket → percentage or flat per tier

## Money arithmetic rules
- All calculations use `bigint` minor units (centavos)
- Division returns `{ quotient, remainder }` — never loses centavos
- Cross-currency arithmetic is forbidden without explicit FX record
- Non-negative margin invariant: `effectiveRate >= baseRate` (PBT Property 5)

## Cache invalidation
- Rate cache keys: `rate:<userId>:<carrierId>:<serviceId>:<zoneHash>:v<version>`
- Version bumps on: override create/update/delete, policy change, rate card edit
- Fan-out: editing a policy bumps all users in the affected account subtree

## Quoting fanout
1. `EligibilityService` filters carriers by coverage (country + zone)
2. `QuotingService.quote` fans out to eligible adapters via `Promise.allSettled`
3. Each adapter has a 5-second `AbortController` timeout
4. Failed/timed-out carriers are excluded (logged, not thrown)
5. Each successful quote option gets `resolveEffectiveRate` applied
6. Results persisted as `Quote` + `QuoteOption[]` with 15-min expiry
