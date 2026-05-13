# Skill: Database Migration Workflow

## When to activate
- Adding or modifying Prisma models
- Creating new database tables or indexes
- Running migrations locally or in CI
- Debugging Prisma P1000/P2002/P2003 errors on Windows

## Key files
- `apps/api/prisma/schema.prisma` — source of truth for the data model
- `apps/api/prisma/migrations/` — ordered migration SQL files
- `apps/api/prisma/.snapshots/` — schema snapshots per migration
- `apps/api/scripts/apply-migrations-via-psql.ps1` — Windows workaround

## Creating a new migration

1. Edit `schema.prisma` with the new model/field
2. Generate migration SQL:
   ```bash
   corepack pnpm -C apps/api exec prisma migrate dev --name <descriptive_name>
   ```
3. If Prisma CLI fails on Windows (P1000 bug), use the psql workaround:
   ```powershell
   .\apps\api\scripts\apply-migrations-via-psql.ps1
   ```
4. Verify the generated SQL in `prisma/migrations/<timestamp>_<name>/migration.sql`
5. Run tests: `corepack pnpm -C apps/api test`

## Windows Prisma P1000 workaround

Prisma CLI on Windows sometimes reports `credentials for '(not available)'`. This is a known bug. Bypass:
- Use `apps/api/scripts/apply-migrations-via-psql.ps1` to apply migrations directly via psql
- Use `apps/api/scripts/seed-raw.sql` for seeding
- The Docker container `yadron-postgres` (port 5432, creds: `yadron/yadron_dev_pwd`, DB: `yadron`) is the target

## Migration naming convention

Format: `<YYYYMMDDHHMMSS>_<descriptive_snake_case>`

Examples:
- `20260510222452_init_i18n_catalog`
- `20260510223524_permissions`
- `20260515090000_carriers`

## Rules

1. **Every FK must have a matching index** (hook `missing-index-on-foreign-key` enforces this)
2. **Never modify existing migration files** — create a new migration instead
3. **Use `ltree` via `Unsupported("ltree")` in Prisma** — query with `Prisma.sql` raw
4. **Seed data is idempotent** — use upsert patterns
5. **Test migrations on fresh DB** — integration tests use Testcontainers with migrations applied
6. **Snapshot after each migration** — copy schema state to `.snapshots/`

## Rollback strategy

Prisma doesn't support down migrations. For rollbacks:
1. Create a new migration that reverses the change
2. Name it `<timestamp>_revert_<original_name>`
3. Apply forward — never delete migration files from the history
