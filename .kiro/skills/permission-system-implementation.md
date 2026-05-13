# Skill: Permission System Implementation

## When to activate
- Adding a new permission code to the catalog
- Creating or modifying a controller endpoint
- Working on role/override admin surfaces
- Debugging permission resolution issues

## Key files
- `apps/api/src/modules/permissions/domain/permission-catalog.ts` — canonical catalog
- `apps/api/src/modules/permissions/domain/permission-resolver.ts` — pure resolver function
- `apps/api/src/modules/permissions/services/permission-resolver.service.ts` — orchestrator with cache
- `apps/api/src/modules/permissions/services/permission-cache.service.ts` — Redis cache layer
- `apps/api/src/modules/permissions/guards/permission.guard.ts` — global NestJS guard
- `apps/api/src/modules/permissions/decorators/require-permission.decorator.ts`
- `apps/api/src/modules/permissions/repositories/tenant-scoped.repository.ts`

## Adding a new permission

1. Add entry to `PERMISSION_CATALOG` in `permission-catalog.ts`
2. Add the code to `ErrorCodes` if it needs a custom error
3. Decorate the controller method: `@RequirePermission('module.resource.action')`
4. Update frontend route `meta.requiredPermission` if it gates a view
5. Add to relevant system role seeds if appropriate
6. Run `corepack pnpm -C apps/api test` to verify guard coverage

## Resolution algorithm (5 steps)

```
1. User disabled? → DENY (USER_DISABLED)
2. UserPermission DENY exists (non-expired)? → DENY (USER_OVERRIDE)
3. UserPermission ALLOW exists (non-expired)? → ALLOW (USER_OVERRIDE)
4. Any role grants the code? → ALLOW (ROLE), scope = widest
5. No grant → DENY (NO_GRANT)
```

## Cache invalidation

- Key pattern: `perm:<userId>:v<permVersion>:<code>`
- TTL: 1 hour max
- Bump triggers: role assignment/revocation, override create/update/delete, role permission edit
- On bump: old keys become unreachable (new version in key); TTL handles cleanup

## Testing patterns

- Unit test the pure resolver with crafted inputs (no DI needed)
- PBT: determinism (same input → same output), DENY dominance, totality
- Integration: real Prisma + Redis via Testcontainers
