# Permission System Primer

The spine of Yadron's authorization. Permissions are the source of truth; roles are convenience presets.

## Core Concepts

| Concept | Definition |
|---------|-----------|
| **Permission** | A flat dotted string (`module.resource.action`) representing a single capability. |
| **Role** | A named preset that bundles permissions. Roles are cosmetic groupings — the resolver never checks "has role X", only "has permission Y". |
| **UserPermission** | An explicit per-user override (ALLOW or DENY) that trumps role grants. The escape hatch. |
| **DataScope** | The breadth of data a permission grant covers: `OWN`, `ACCOUNT`, `SUBTREE`, `GLOBAL`. |
| **permVersion** | A monotonically-increasing counter on each user, bumped on any permission change. Used for cache/JWT invalidation. |

## Resolution Order (5 Steps)

Given `resolve(userId, permissionCode, now)`:

```
Step 1: Is user disabled?
  → YES: return { effect: DENY, reason: USER_DISABLED }

Step 2: Does a non-expired UserPermission with effect=DENY exist for this code?
  → YES: return { effect: DENY, reason: USER_OVERRIDE }

Step 3: Does a non-expired UserPermission with effect=ALLOW exist for this code?
  → YES: return { effect: ALLOW, scope: that row's dataScope, reason: USER_OVERRIDE }

Step 4: Union of RolePermission rows across all assigned roles — does any grant this code?
  → YES: return { effect: ALLOW, scope: widest granted scope, reason: ROLE }

Step 5: No grant found.
  → return { effect: DENY, reason: NO_GRANT }
```

**Key invariants:**
- USER DENY always wins (step 2 before step 3).
- USER ALLOW trumps any role grant (step 3 before step 4).
- Role grants are additive — if any assigned role grants the permission, it's allowed.
- Scope from roles: pick the **widest** among all granting roles (OWN < ACCOUNT < SUBTREE < GLOBAL).
- The function is **total** (never undefined), **deterministic** (same inputs → same output), and **pure** (no side effects).

### Worked Example

User "Ana" has:
- Roles: `operator` (grants `shipment.label.purchase` with scope `OWN`)
- Roles: `admin` (grants `shipment.label.purchase` with scope `SUBTREE`)
- UserPermission: DENY on `backoffice.rates.edit`

| Query | Resolution |
|-------|-----------|
| `resolve(ana, 'shipment.label.purchase')` | Step 4 → ALLOW, scope=SUBTREE (widest from roles) |
| `resolve(ana, 'backoffice.rates.edit')` | Step 2 → DENY, reason=USER_OVERRIDE |
| `resolve(ana, 'audit.log.read')` | Step 5 → DENY, reason=NO_GRANT (neither role grants it) |

### Worked Example: Time-bounded override

User "Carlos" has:
- Role: `read_only`
- UserPermission: ALLOW on `shipment.label.purchase`, expiresAt=2025-06-01

| Query (now=May 15) | Resolution |
|---------------------|-----------|
| `resolve(carlos, 'shipment.label.purchase')` | Step 3 → ALLOW (override not expired) |

| Query (now=June 2) | Resolution |
|---------------------|-----------|
| `resolve(carlos, 'shipment.label.purchase')` | Step 4 → check roles → `read_only` doesn't grant it → Step 5 → DENY |

## Permission Catalog Structure

Permissions are defined in `apps/api/src/modules/permissions/domain/permission-catalog.ts`:

```typescript
export interface PermissionCatalogEntry {
  readonly code: string;           // 'shipment.label.purchase'
  readonly label: string;          // 'Contratar guías' (human-readable, i18n key)
  readonly category: string;       // 'shipment' | 'backoffice' | 'billing' | ...
  readonly defaultDataScope: DataScope;  // scope applied when role grants without specifying
  readonly isDangerous: boolean;   // UI shows extra confirmation gate
}
```

**Naming convention:** `<module>.<resource>.<action>`

Categories: `shipment`, `account`, `user`, `backoffice`, `billing`, `cfdi`, `audit`, `reports`.

### Adding a new permission

1. Add entry to `PERMISSION_CATALOG` array in `permission-catalog.ts`.
2. Run `pnpm prisma db seed` (idempotent upsert).
3. Add `@RequirePermission('new.code')` to the controller method.
4. Update frontend route `meta.permission` if it's a new view.
5. Update Pinia permissions store type (auto from OpenAPI codegen).
6. Add to relevant system role if appropriate.

## @RequirePermission Decorator

```typescript
@Controller('shipments')
export class ShipmentsController {
  @Post('purchase')
  @RequirePermission('shipment.label.purchase')
  async purchase(@Body() dto: PurchaseLabelDto, @CurrentUser() user: UserContext) { ... }
}
```

- **Every controller method MUST have this decorator.** No exceptions.
- A method missing the decorator causes the application to **fail at startup** (boot-time validation in `PermissionGuard.onModuleInit`).
- This prevents "forgot to protect a route" by construction.

## TenantScopedRepository & DataScope

Once a permission is resolved with `effect: ALLOW`, the attached `dataScope` determines what data the user can see:

| Scope | Filter applied | Meaning |
|-------|---------------|---------|
| `OWN` | `WHERE accountId = user.accountId` | Only the user's own account data |
| `ACCOUNT` | `WHERE accountId = user.accountId` | Same account (includes other users in same account) |
| `SUBTREE` | `WHERE accountId IN (subtreeIds)` | User's account + all descendants in the hierarchy |
| `GLOBAL` | No filter | All data (platform admin) |

The `TenantScopedRepository` base class injects this filter automatically:

```typescript
abstract class TenantScopedRepository<TEntity> {
  protected scopedFindMany(scope: DataScopeContext, filters: Filters): Promise<TEntity[]> {
    const accountIds = scope.kind === 'OWN' ? [scope.ownerAccountId]
                      : scope.kind === 'ACCOUNT' ? [scope.accountId]
                      : scope.kind === 'SUBTREE' ? scope.subtreeIds
                      : /* GLOBAL */ null;
    return this.prisma.$model.findMany({
      where: { ...(accountIds ? { accountId: { in: accountIds } } : {}), ...filters },
    });
  }
}
```

**Bypassing this base class to access a tenant-scoped table directly is a lint error.**

## permVersion Cache Invalidation

### How it works

1. Any change to `UserPermission`, `UserRole`, `RolePermission`, or role membership **increments `user.permVersion`** in the same transaction.
2. The access JWT carries `permVersion` as a claim.
3. On every request, the `PermissionGuard` compares `jwt.permVersion` vs the user's current `permVersion` in DB/cache.
4. If `jwt.permVersion < current`, the guard rejects the request with a signal to refresh the access token.
5. The client refreshes → gets a new JWT with the updated `permVersion` → retries.

### Cache keys

Permission decisions are cached in Redis:

```
Key:   perm:<userId>:v<permVersion>:<permissionCode>
TTL:   1 hour max
Value: serialized PermissionDecision
```

When `permVersion` bumps, old cache keys naturally become unreachable (new requests use the new version in the key). No explicit eviction needed — TTL handles cleanup.

### What triggers a permVersion bump

- Assigning/removing a role from a user
- Creating/updating/deleting a UserPermission override
- Modifying a RolePermission (bumps all users with that role)
- Disabling/enabling a user
- Password reset (revokes all refresh tokens)

## Role Hierarchy (System Roles)

System roles are seeded at bootstrap. Tenants can clone and customize them.

| Role | Permissions | Notes |
|------|------------|-------|
| `owner` | ALL permissions | Full access to tenant. Cannot be deleted. |
| `admin` | All except `backoffice.rates.edit`, `backoffice.rates.override.edit`, `balance.adjustment` | Day-to-day administration. |
| `operator` | Shipping operations: quote, purchase, cancel, read, tracking, balance read, CFDI read, reports read | Operational staff. |
| `read_only` | Read-only: label read, tracking, balance, CFDI, audit, reports | View-only access. |

- Roles are **per-tenant** (scoped to an account). System roles have `accountId = NULL`.
- A user can have **multiple roles** — permissions are unioned (step 4 picks widest scope).
- Roles never deny — only UserPermission overrides can deny.

## Enforcement Points (Three Layers)

### 1. Route guard (backend — PermissionGuard)

Global NestJS guard. Reads `@RequirePermission` metadata, calls resolver. Rejects with 403 if DENY.

### 2. Service guard (defensive)

Critical services additionally call `permissionResolver.assert(userId, code)` before destructive operations. Catches bypasses from internal callers (queue workers, cron).

### 3. Frontend (UX only)

- Route `meta.permission` → `beforeEach` guard redirects to `/403`.
- `useCan(code)` composable → conditionally renders UI elements.
- `v-can` directive → quick element visibility toggle.
- **Frontend guards are never security** — backend always remains the authority.
