# `src/modules/rates` — public contract

This is the surface the rest of the API depends on. Anything *not*
listed here is internal and can change without notice. Breaking
changes land as a new entry under [Changelog](#changelog).

## Exports (via `./index.ts`)

```ts
// Module
export { RatesModule } from './rates.module';

// Domain value types
export type {
  EffectiveRate,
  EffectiveRateBasis,
  MarginPolicy,
  MarginPolicyKind,
  MarginTier,
  AccountRateOverride,
  GroupRateOverride,
  RateOverrideBase,
  RateOverrideRecord,
  RateOverrideTarget,
  TierRowShape,
  UserRateOverride,
  CreateOverrideBase,
  CreateOverrideInput,
  UpdateOverridePatch,
} from './domain/*';

// Pure-function helpers
export {
  applyMargin,
  computeMargin,
  passthroughMargin,
  EmptyTiersError,
  TierNotFoundError,
} from './domain/apply-margin';

// Services
export {
  RateResolverService,
  type ResolveEffectiveRateInput,
} from './services/rate-resolver.service';
export {
  RateCacheService,
  RATE_CACHE_KEY_PREFIX,
  RATE_CACHE_TTL_SECONDS,
  weightBracketKey,
} from './services/rate-cache.service';
export {
  MarginPolicyService,
  type CreateMarginPolicyServiceInput,
  type UpdateMarginPolicyServiceInput,
} from './services/margin-policy.service';
export {
  RateOverrideService,
  type CreateOverrideServiceInput,
  type DeleteOverrideServiceInput,
  type UpdateOverrideServiceInput,
} from './services/rate-override.service';

// Repositories
export {
  MarginPolicyRepository,
  type CreateMarginPolicyInput,
  type MarginPolicyRow,
  type UpdateMarginPolicyPatch,
} from './repositories/margin-policy.repository';
export { RateOverrideRepository } from './repositories/rate-override.repository';

// DTO schemas + classes
export * from './dto/margin-policy.dto';
export * from './dto/rate-override.dto';
export * from './dto/rate-card.dto';
export * from './dto/margin-shape.schema';

// Controllers (exported for test scaffolding only)
export { RateCardsController } from './controllers/rate-cards.controller';
export { MarginPoliciesController } from './controllers/margin-policies.controller';
export { RateOverridesController } from './controllers/rate-overrides.controller';
```

## `RateResolverService`

```ts
interface ResolveEffectiveRateInput {
  readonly userId: string;
  readonly accountId: string;
  readonly tenantRootId: string;
  readonly carrierCode: string;
  readonly serviceCode: string | null;
  readonly baseRate: Money;
  readonly weightKg: number;
  readonly at?: Date;
}

class RateResolverService {
  resolveEffectiveRate(input: ResolveEffectiveRateInput): Promise<EffectiveRate>;
}
```

### Resolution order (requirement 9.1)

1. **`USER_OVERRIDE`** — direct `UserRateOverride` active at `at` for
   `(userId, carrierCatalogId, serviceCode?)`.
2. **`GROUP_OVERRIDE`** — `GroupRateOverride` active for any group the
   user belongs to. Tie-break: most-recently-created wins.
3. **`ACCOUNT_OVERRIDE`** — `AccountRateOverride` walking the user's
   account hierarchy ancestors nearest-first.
4. **`POLICY_DEFAULT`** — the carrier's `MarginPolicy` active at `at`.
5. **`ROLE`** — pass-through: `margin = 0`, `finalPrice = baseRate`.

### Invariants

- **Deterministic** (requirement 9.2): same `input` + same DB state →
  same `EffectiveRate`.
- **Total** (requirement 9.3): `finalPrice = baseRate + margin` in one
  currency.
- **Money-safe** (requirement 9.4): every arithmetic step goes through
  `Money.add` / `Money.mul`; mixed currencies throw
  `MixedCurrencyError`.
- **Non-negative margin ⇒ non-decreasing price** (requirement 9.5).
- **Ancestor walk is nearest-first** (requirement 9.6).
- **Cache-aware** (requirement 9.7): reads consult `RateCacheService`;
  writes through `MarginPolicyService` / `RateOverrideService` /
  backoffice card CRUD bump the version so stale entries drop off.

## `RateCacheService`

```ts
class RateCacheService {
  get(args): Promise<EffectiveRate | null>;
  set(args, rate: EffectiveRate): Promise<void>;
  getVersion(userId, tenantRootId): Promise<number>;
  bumpUser(userId): Promise<void>;
  bumpUsers(userIds): Promise<void>;
  bumpTenant(tenantRootId): Promise<void>;
}
```

### Cache key

```
rate:<userId>:v<version>:<carrierCode>:<serviceCode|*>:<weightBracket>
```

- `version = userVersion + tenantVersion`. Bumps of either produce a
  new key; the old key stays reachable for its 60-second TTL but is
  never read.
- `weightBracket` = `weightBracketKey(weightKg)` → `0.1`, `1`, `5`,
  `10`, `25`, or `gt25`. Matches the canonical rate-card brackets.

## `MarginPolicyService`

```ts
class MarginPolicyService {
  findById(id): Promise<MarginPolicyRow | null>;
  findByIdOrThrow(id): Promise<MarginPolicyRow>;
  listByCarrier(carrierCatalogId): Promise<readonly MarginPolicyRow[]>;
  create(input: CreateMarginPolicyServiceInput): Promise<MarginPolicyRow>;
  update(id, input: UpdateMarginPolicyServiceInput): Promise<MarginPolicyRow>;
  delete(id, tenantRootId, actorUserId?): Promise<void>;
}
```

- Every mutation writes an `audit_log` row inside the same
  `$transaction`.
- Every mutation bumps the tenant-wide cache marker so the resolver
  invalidates affected users on the next request.

## `RateOverrideService`

```ts
class RateOverrideService {
  findById(target, id): Promise<RateOverrideRecord | null>;
  findByIdOrThrow(target, id): Promise<RateOverrideRecord>;
  listByTarget(target, targetId): Promise<readonly RateOverrideRecord[]>;
  create(input: CreateOverrideServiceInput): Promise<RateOverrideRecord>;
  update(id, input: UpdateOverrideServiceInput): Promise<RateOverrideRecord>;
  delete(id, input: DeleteOverrideServiceInput): Promise<void>;
}
```

- `target` discriminates between `USER`, `GROUP`, `ACCOUNT`.
- Cache invalidation fans out per target:
  - `USER` → `bumpUser(userId)`.
  - `GROUP` → resolve membership, `bumpUsers(userIds)`.
  - `ACCOUNT` → `bumpTenant(tenantRootId)`.
- Every mutation emits an audit entry.

## HTTP surface

| Method + route                                                     | Required permission              |
| ------------------------------------------------------------------ | -------------------------------- |
| `GET    /backoffice/rates/cards?carrierCatalogId=…`                | `backoffice.rates.read`          |
| `GET    /backoffice/rates/cards/:id`                               | `backoffice.rates.read`          |
| `POST   /backoffice/rates/cards`                                   | `backoffice.rates.edit`          |
| `PATCH  /backoffice/rates/cards/:id/active`                        | `backoffice.rates.edit`          |
| `DELETE /backoffice/rates/cards/:id`                               | `backoffice.rates.edit`          |
| `GET    /backoffice/rates/cards/:id/rows`                          | `backoffice.rates.read`          |
| `POST   /backoffice/rates/cards/:id/rows`                          | `backoffice.rates.edit`          |
| `DELETE /backoffice/rates/cards/:id/rows`                          | `backoffice.rates.edit`          |
| `GET    /backoffice/rates/margin-policies?carrierCatalogId=…`      | `backoffice.rates.read`          |
| `GET    /backoffice/rates/margin-policies/:id`                     | `backoffice.rates.read`          |
| `POST   /backoffice/rates/margin-policies`                         | `backoffice.rates.edit`          |
| `PATCH  /backoffice/rates/margin-policies/:id`                     | `backoffice.rates.edit`          |
| `DELETE /backoffice/rates/margin-policies/:id`                     | `backoffice.rates.edit`          |
| `GET    /backoffice/rates/overrides/:target?targetId=…`            | `backoffice.rates.override.edit` |
| `GET    /backoffice/rates/overrides/:target/:id`                   | `backoffice.rates.override.edit` |
| `POST   /backoffice/rates/overrides`                               | `backoffice.rates.override.edit` |
| `PATCH  /backoffice/rates/overrides/:target/:id`                   | `backoffice.rates.override.edit` |
| `DELETE /backoffice/rates/overrides/:target/:id`                   | `backoffice.rates.override.edit` |

## Audit actions

| Action                                          | Written by                         |
| ----------------------------------------------- | ---------------------------------- |
| `backoffice.rates.card.create`                  | `RateCardsController.create`       |
| `backoffice.rates.card.update`                  | `RateCardsController.setActive`    |
| `backoffice.rates.card.delete`                  | `RateCardsController.remove`       |
| `backoffice.rates.row.create`                   | `RateCardsController.createRow`    |
| `backoffice.rates.rows.truncate`                | `RateCardsController.deleteRows`   |
| `backoffice.rates.margin_policy.{create|update|delete}` | `MarginPolicyService`              |
| `backoffice.rates.user_override.{create|update|delete}` | `RateOverrideService` (USER)       |
| `backoffice.rates.group_override.{create|update|delete}` | `RateOverrideService` (GROUP)     |
| `backoffice.rates.account_override.{create|update|delete}` | `RateOverrideService` (ACCOUNT) |

## Error contract

| Scenario                                            | Exception                 | HTTP | Code                |
| --------------------------------------------------- | ------------------------- | ---- | ------------------- |
| Override / policy id not found                      | `NotFoundError`           | 404  | `NOT_FOUND`         |
| TIERED policy with no tier covering the weight      | `TierNotFoundError`       | 500  | `INTERNAL_ERROR`    |
| TIERED policy with empty `tiers[]`                  | `EmptyTiersError`         | 500  | `INTERNAL_ERROR`    |
| `FLAT` amount in a currency other than base rate    | `MixedCurrencyError`      | 500  | `INTERNAL_ERROR`    |
| Invalid DTO                                         | `ValidationError`         | 400  | `VALIDATION_FAILED` |
| Rate-card window overlap (from `CarriersModule`)    | `RateCardOverlapError`    | 409  | `CONFLICT`          |

## Stability

Additive changes — new optional DTO fields, new `EffectiveRate`
basis values, new override targets — are backward compatible.

Breaking changes include: renaming / removing any exported symbol,
changing an error's `code`, changing a required permission code,
changing the audit action string for an existing mutation.

## Changelog

- **2026-05-16** — Initial public contract.
  - Barrel: `RatesModule`, `RateResolverService`, `RateCacheService`,
    `MarginPolicyService`, `RateOverrideService`, their repositories,
    DTOs, and controllers.
  - Domain: `MarginPolicy`, `EffectiveRate`, `RateOverrideRecord`.
  - Pure helpers: `applyMargin`, `computeMargin`, `passthroughMargin`.
  - HTTP:
    - `POST|GET|PATCH|DELETE /backoffice/rates/cards(/:id(/active|/rows))?`
    - `POST|GET|PATCH|DELETE /backoffice/rates/margin-policies(/:id)?`
    - `POST|GET|PATCH|DELETE /backoffice/rates/overrides(/:target(/:id)?)?`
  - DB: `margin_policy`, `user_rate_override`, `group_rate_override`,
    `account_rate_override` tables + `margin_policy_kind` enum.
