# Skill: Account Hierarchy Logic

## When to activate
- Creating or moving accounts in the hierarchy
- Implementing subtree queries or ancestor lookups
- Working with tenant isolation (DataScope SUBTREE)
- Debugging ltree path issues

## Key files
- `apps/api/src/modules/accounts/services/account.service.ts` — create, move, ancestors, subtree
- `apps/api/src/modules/accounts/domain/hierarchy.ts` — pure path helpers
- `apps/api/prisma/migrations/20260510222920_account_hierarchy/migration.sql` — ltree setup
- `apps/api/src/modules/permissions/repositories/tenant-scoped.repository.ts` — SUBTREE filter

## Hierarchy model

- PostgreSQL `ltree` column `path` on `Account`
- Root accounts: path = `<accountId-label>`
- Children: path = `<parent.path>.<childId-label>`
- `tenantRootId` on every account points to the top of its tenant tree

## Key operations

### Create child account
```sql
INSERT INTO account (id, path, parent_account_id, tenant_root_id, ...)
VALUES ($id, $parentPath || '.' || $label, $parentId, $tenantRootId, ...);
```

### Subtree query
```sql
SELECT * FROM account WHERE path <@ $rootPath;
```

### Ancestors query
```sql
SELECT * FROM account WHERE $childPath <@ path ORDER BY nlevel(path);
```

### Move subtree
1. Compute new prefix for the moved node
2. Update all descendants: `path = $newPrefix || subpath(path, nlevel($oldPrefix))`
3. Update `tenantRootId` if crossing tenant boundaries (rejected in current phase)

## Invariants (PBT Property 8)
- Every account's path starts with its ancestor chain
- `ancestors(x)` returns nodes in root-to-leaf order
- Moving a subtree preserves the relative structure of descendants
- Cycles are impossible (ltree is acyclic by construction)

## Tenant isolation
- `DataScope.SUBTREE` resolves to all account IDs under the user's tenant root
- `TenantScopedRepository` uses `accountId IN (subtreeIds)` filter
- Cross-tenant access is always rejected with a generic "not found" error
