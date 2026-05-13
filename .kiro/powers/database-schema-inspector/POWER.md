# Power: Database Schema Inspector

## Purpose

Read-only introspection of the Yadron PostgreSQL database. The agent can list tables, columns, indexes, foreign keys, and run `EXPLAIN` plans without leaving the IDE. Primary uses:

- Verify a Prisma migration produced the expected live schema.
- Generate an ERD or a Markdown summary of a module's tables.
- Suggest missing indexes on foreign-key columns (PG does not auto-index FKs).
- Confirm the deployed schema before writing a migration that depends on current state.

The power connects through `psql` (or an equivalent read-only client) against the URL in `DATABASE_URL`. Every query runs inside a `READ ONLY` transaction — no DDL, no DML, ever.

## Keywords

database, schema, prisma, postgres, migration, tables, columns, indexes, constraints, explain, query-plan, foreign-keys, erd

## Inputs

| Input | Type | Required | Default | Description |
|-------|------|----------|---------|-------------|
| `table` | string | no | — | Unqualified table name. If omitted, every table in the schema is listed. |
| `schema` | string | no | `public` | PostgreSQL schema name. |
| `include` | `columns` \| `indexes` \| `foreignKeys` \| `all` | no | `all` | Which introspection sections to produce. |
| `query` | string | no (only for `explain`) | — | A `SELECT` statement to analyze. Non-`SELECT` statements are rejected. |
| `databaseUrl` | string | no | `DATABASE_URL` from `apps/api/.env` | Connection string. Must point to a role with read access only. |

## Outputs

A single Markdown document containing, depending on `include`:

- **Table list** — name, estimated row count, comment.
- **Columns** — Markdown table: `name | type | nullable | default | comment`.
- **Indexes** — Markdown table: `name | columns | unique | method | predicate`.
- **Foreign keys** — Markdown table: `column | references | on_delete | on_update | indexed`.
- **EXPLAIN** — the raw plan plus a short commentary highlighting sequential scans on large tables and missing-index candidates.

All `bigint` counts and interval types are rendered as strings to avoid precision loss when the output is piped to the agent.

## Example Usage

**Describe the `users` table (all sections):**

```
power: database-schema-inspector
input:
  table: users
  schema: public
  include: all
```

Returns something like:

```markdown
## public.users (≈ 1 240 rows)

### Columns
| name | type | nullable | default | comment |
|------|------|----------|---------|---------|
| id | uuid | NO | gen_random_uuid() | Primary key |
| email | citext | NO | — | Case-insensitive unique email |
| perm_version | integer | NO | 0 | Bumps on any permission change |
…

### Indexes
| name | columns | unique | method |
|------|---------|--------|--------|
| users_pkey | (id) | YES | btree |
| users_email_unique | (email) | YES | btree |

### Foreign Keys
| column | references | on_delete | indexed |
|--------|-----------|-----------|---------|
| account_id | accounts(id) | RESTRICT | YES |
```

**Analyze a slow query:**

```
power: database-schema-inspector
action: explain
input:
  query: |
    SELECT s.id, s.created_at FROM shipments s
    WHERE s.account_id = $1
    ORDER BY s.created_at DESC LIMIT 50
```

Returns the plan plus a short note such as `Seq Scan on shipments (cost=…) — consider an index on (account_id, created_at DESC).`

## When to Invoke

- After creating or editing a Prisma migration, to verify the live schema matches `schema.prisma`.
- Before writing a new migration that depends on the current schema state (column types, existing indexes, FK actions).
- When a query is slow in dev or staging — run `EXPLAIN ANALYZE` to confirm index usage before changing code.
- When reviewing a PR that modifies `schema.prisma` — compare declared vs deployed.
- When generating documentation or an ERD for a module's tables.

Do **not** invoke for:

- Production queries with real PII — this power is wired to dev/staging only.
- Anything that mutates data — use a migration instead.

## Safety

- Connection runs `SET default_transaction_read_only = on` before every query.
- The `explain` action rejects anything that is not a single `SELECT` statement (no `WITH … INSERT`, no `UPDATE … RETURNING`).
- Credentials come from `DATABASE_URL` in `apps/api/.env` — the POWER file itself contains no secrets.
- When available, the power prefers a dedicated read-only Postgres role (`yadron_readonly`).

## Required Context

- Steering: `nestjs-standards.md` (Prisma and SQL rules)
- Skill (when available): `db-migration-workflow.md`
