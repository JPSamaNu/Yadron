# Upstash Redis — Provisioning & Configuration

> Task 12.7 · Design refs: §1.14, §1.15 · Requirement: 28.1

Yadron uses **Upstash Redis** as the managed Redis provider for staging and production environments. Local development uses a plain Redis 7 container via `ops/docker/docker-compose.dev.yml`.

---

## Why Upstash

- Serverless Redis with per-request pricing — no idle cost during low-traffic phases.
- Built-in TLS (mandatory `rediss://` scheme) — no extra cert management.
- REST API compatible — useful for edge functions or environments where raw TCP is unavailable.
- Durable by default (disk persistence enabled) — mitigates the "Redis is not durable" trade-off noted in design §1.14.
- Regional deployment options including `us-east-1` (latency-acceptable for MX, per design §1.13 / Q11).

---

## Creating a Database via Upstash Console

1. Sign in at [console.upstash.com](https://console.upstash.com).
2. Click **Create Database**.
3. Configure:
   - **Name**: `yadron-redis` (or `yadron-redis-staging` for non-prod).
   - **Region**: `us-east-1` (closest to Fly.io `qro`/`mia` and future AWS target).
   - **Type**: Regional (Global is unnecessary for a single-region deploy).
   - **TLS**: Enabled (default — cannot be disabled on Upstash).
   - **Eviction**: Disabled (see Recommended Settings below).
4. After creation, copy the connection details from the **Details** tab.

---

## Required Environment Variables

| Variable | Description | Example |
|----------|-------------|---------|
| `REDIS_URL` | Full connection URL with TLS scheme, auth, host, and port | `rediss://default:abc123token@us1-mango-12345.upstash.io:6379` |
| `REDIS_TOKEN` | REST API token (for `@upstash/redis` HTTP client if needed) | `AXabcDEF123...` |

### Setting in Fly.io

```bash
fly secrets set REDIS_URL="rediss://default:<password>@<host>:6379" --app yadron-api
fly secrets set REDIS_TOKEN="<rest-api-token>" --app yadron-api
```

### Local Development (no Upstash needed)

Local dev uses the plain Redis container from docker-compose:

```env
REDIS_URL=redis://127.0.0.1:6379
```

No `REDIS_TOKEN` is needed locally — the REST API is an Upstash-specific feature not used by the ioredis client.

---

## Connection String Format for ioredis

The `RedisService` (at `apps/api/src/infra/redis/redis.service.ts`) parses the URL directly via ioredis. The `rediss://` scheme automatically enables TLS with SNI — no extra options required.

```
rediss://default:<password>@<host>:<port>
```

Breakdown:
- `rediss://` — TLS-enabled Redis protocol (note the double `s`).
- `default` — Upstash uses `default` as the username for AUTH.
- `<password>` — the database password from the Upstash console.
- `<host>` — e.g. `us1-mango-12345.upstash.io`.
- `<port>` — typically `6379` (Upstash uses standard port over TLS).

ioredis handles TLS negotiation, SNI, and AUTH automatically from this URL format. The `RedisService` passes `lazyConnect: true` and connects explicitly during `onModuleInit`.

---

## Recommended Settings

| Setting | Value | Rationale |
|---------|-------|-----------|
| **Eviction policy** | `noeviction` | BullMQ job metadata and permission cache keys must not be silently dropped. A full Redis should surface as an error, not silent data loss. |
| **Max memory** | 256 MB (free tier) or 1 GB (Pro) | Sufficient for BullMQ queues + permission cache (`perm:<userId>:v<permVersion>:<code>`) + rate-limit counters. Monitor via Upstash dashboard. |
| **TLS** | Always on | Upstash enforces TLS by default. Never use `redis://` (plaintext) against Upstash. |
| **Persistence** | Enabled (default) | Ensures BullMQ jobs survive Redis restarts. Design §1.14 relies on this for at-least-once delivery. |
| **Max connections** | Default (1000) | ioredis multiplexes commands over a single TCP connection per process. Multiple Fly.io machines each hold one connection. |

---

## What Uses Redis

| Consumer | Key pattern | TTL | Notes |
|----------|-------------|-----|-------|
| BullMQ queues | `bull:*` (configurable via `QUEUE_PREFIX`) | Varies per job | Outbox drainer, carrier jobs, CFDI, notifications |
| Permission cache | `perm:<userId>:v<permVersion>:<code>` | ≤ 1 hour | Invalidated by `permVersion` bump (design §1.9) |
| Rate limiting | `rl:<ip>:<bucket>` | Per bucket window | `@fastify/rate-limit` store |
| Idempotency keys | `idem:<key>` | 24 hours | Prevents duplicate balance movements |

---

## Troubleshooting

- **`ECONNREFUSED` on boot**: Ensure `REDIS_URL` uses `rediss://` (not `redis://`) for Upstash.
- **`NOAUTH` error**: The password in the URL is incorrect or the database was recreated.
- **`OOM command not allowed`**: Redis is full. Scale up max memory in Upstash console or review key TTLs.
- **High latency (>50ms PING)**: Check if the database region matches your compute region. Both should be `us-east-1`.

---

## See Also

- `apps/api/src/infra/redis/` — ioredis client module (task 5.1)
- `apps/api/src/infra/queue/` — BullMQ queue registration (task 5.2)
- `ops/docker/docker-compose.dev.yml` — local Redis container
- `.env.example` — env var documentation
