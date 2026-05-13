# ops/pgbouncer

PgBouncer connection pooler deployed as a sidecar alongside the NestJS API on Fly.io.

**Design refs**: §1.5 (Prisma + PgBouncer decision), §1.13 (Fly.io deployment target)

---

## Why PgBouncer?

Prisma's connection pool is per-process. On Fly.io with multiple machines or during scaling events, each instance opens its own pool against Postgres. Without a pooler, connection counts grow linearly with instances and can exhaust the managed Postgres connection limit (typically 100–300 depending on plan).

PgBouncer sits between the API and Postgres, multiplexing many client connections over a smaller set of server connections.

---

## Configuration Summary

| Parameter | Value | Rationale |
|---|---|---|
| `pool_mode` | `transaction` | Prisma uses prepared statements within transactions but no session-level state between requests. Transaction mode returns connections after each transaction completes. |
| `max_client_conn` | `100` | Maximum client connections PgBouncer accepts. Sized for 2–4 API instances each opening ~20 connections. |
| `default_pool_size` | `20` | Server connections per user/database pair. Matches Prisma's default connection limit. |
| `reserve_pool_size` | `5` | Extra connections when the pool is exhausted and clients are waiting. |
| `server_lifetime` | `3600` | Recycle server connections after 1 hour to prevent stale connections. |
| `auth_type` | `md5` | Standard password authentication between clients and PgBouncer. |
| `listen_port` | `6432` | Standard PgBouncer port. The API's `DATABASE_URL` points here instead of directly to Postgres. |

---

## Files

```
ops/pgbouncer/
├── pgbouncer.ini    # PgBouncer configuration (env-templated)
├── Dockerfile       # Lightweight container based on edoburu/pgbouncer
└── README.md        # This file
```

---

## Environment Variables

The configuration uses environment variable substitution at container startup:

| Variable | Required | Description |
|---|---|---|
| `PGBOUNCER_UPSTREAM_HOST` | Yes | Hostname of the upstream Postgres (Fly internal address) |
| `PGBOUNCER_UPSTREAM_PORT` | No | Upstream port (default: `5432`) |
| `PGBOUNCER_UPSTREAM_DB` | No | Database name (default: `yadron`) |
| `DB_USER` | Yes | Database user for the userlist.txt generation |
| `DB_PASSWORD` | Yes | Database password for the userlist.txt generation |

---

## Local Development

For local development, the API connects directly to the Postgres container in `docker-compose.dev.yml`. PgBouncer is not required locally unless you're testing pooling behavior.

To test locally:

```bash
cd ops/pgbouncer
docker build -t yadron-pgbouncer .
docker run -d \
  -e PGBOUNCER_UPSTREAM_HOST=host.docker.internal \
  -e PGBOUNCER_UPSTREAM_PORT=5432 \
  -e PGBOUNCER_UPSTREAM_DB=yadron \
  -e DB_USER=yadron \
  -e DB_PASSWORD=yadron \
  -p 6432:6432 \
  yadron-pgbouncer
```

Then point your `DATABASE_URL` to `postgresql://yadron:yadron@localhost:6432/yadron`.

---

## Fly.io Deployment

PgBouncer runs as a sidecar process on the same Fly machine as the API. This avoids network hops and keeps latency minimal.

In `fly.toml`, add a process group or use Fly's multi-process support:

```toml
[processes]
  app = "node dist/main.js"
  pgbouncer = "/entrypoint.sh"
```

Set secrets via Fly CLI:

```bash
fly secrets set PGBOUNCER_UPSTREAM_HOST=<fly-pg-internal-address>
fly secrets set DB_USER=yadron
fly secrets set DB_PASSWORD=<password>
```

Update the API's `DATABASE_URL` to route through the local PgBouncer:

```bash
fly secrets set DATABASE_URL="postgresql://yadron:<password>@localhost:6432/yadron"
```

---

## Tuning Guide

### When to increase `default_pool_size`

- If you see `no more connections allowed` errors in PgBouncer logs
- If query latency increases due to clients waiting for a server connection
- Rule of thumb: `default_pool_size` should be ≤ Postgres `max_connections / number_of_pgbouncer_instances`

### When to increase `max_client_conn`

- If you scale to more API instances or increase Prisma's `connection_limit`
- Each API instance with Prisma defaults to ~10 connections; multiply by instance count

### When to adjust `server_lifetime`

- Lower it if you're seeing stale connection issues after Postgres failovers
- Higher values reduce connection churn but may hold onto connections that Postgres has already closed

### Transaction mode limitations

Transaction mode does not support:
- `SET` statements that persist across transactions
- `LISTEN` / `NOTIFY` (use a dedicated non-pooled connection for this)
- `PREPARE` outside of a transaction block (Prisma handles this correctly)
- Advisory locks held across transactions

These limitations are acceptable for Prisma's usage pattern. If you need session-level features for a specific use case (e.g., `LISTEN/NOTIFY` for real-time tracking), use a separate direct connection that bypasses PgBouncer.

---

## Health Checks

The Dockerfile includes a health check that queries PgBouncer's admin console:

```
SHOW VERSION;
```

For Fly.io, configure an internal health check on port 6432.

---

## Monitoring

Connect to the PgBouncer admin console to inspect pool state:

```bash
psql -h 127.0.0.1 -p 6432 -U pgbouncer_admin pgbouncer
```

Useful commands:
- `SHOW POOLS;` — active/waiting connections per pool
- `SHOW STATS;` — request counts, bytes, timing
- `SHOW CLIENTS;` — connected client details
- `SHOW SERVERS;` — backend server connection details
