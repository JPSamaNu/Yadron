# Power: Postgres Performance Advisor

## Purpose

Scaffold for a future MCP server that runs `EXPLAIN (ANALYZE, BUFFERS)` on slow queries and surfaces optimization suggestions. Currently a placeholder — the full implementation lands when query performance becomes a concern (Phase 9).

## Keywords

postgres, performance, explain, analyze, query, index, slow, optimization, database, sql

## Inputs

| Input | Type | Required | Default | Description |
|-------|------|----------|---------|-------------|
| `query` | string | yes | — | The SQL query to analyze |
| `connectionString` | string | no | from env | PostgreSQL connection string |
| `threshold` | number | no | `100` | Execution time threshold in ms to flag as slow |

## Outputs

```jsonc
{
  "executionTimeMs": 245,
  "planningTimeMs": 2,
  "isSlow": true,
  "suggestions": [
    "Add index on shipment(account_id) — sequential scan on 50k rows",
    "Consider partial index on tracking_event(shipment_id) WHERE status != 'DELIVERED'"
  ],
  "plan": "... EXPLAIN ANALYZE output ..."
}
```

## Status

**Scaffold only.** No MCP server implementation yet. This file documents the intended interface so the power can be built incrementally.

## When to Invoke

- When a query takes > 100ms in development
- When adding a new repository method that queries large tables
- Before deploying migrations that add new query patterns
- During Phase 9 performance optimization work

## Safety

- Read-only: only runs EXPLAIN ANALYZE (no writes)
- Connection string from environment — never hardcoded
- Results stay local — no external transmission
