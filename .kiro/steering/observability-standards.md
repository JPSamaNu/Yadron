# Observability Standards

Logging, tracing, and metrics conventions for the Yadron platform.

## Structured Logging (Pino)

- Logger: **Pino** via `@nestjs/platform-fastify`
- Format: JSON in production, pretty-print in development
- Every log line includes: `traceId`, `spanId`, `service`, `timestamp`, `level`
- Sensitive fields (`password`, `token`, `rfc`) are redacted via Pino redact paths

### Log Levels

| Level | When |
|-------|------|
| `fatal` | Process cannot continue |
| `error` | Unexpected failure requiring investigation |
| `warn` | Degraded state (circuit open, retry exhausted, rate limit hit) |
| `info` | Business events (label purchased, payment received, user registered) |
| `debug` | Developer diagnostics (query timing, cache hit/miss, outbox cycle) |
| `trace` | Extremely verbose (full request/response bodies — never in production) |

### Logging Keys (standardized)

| Key | Type | Description |
|-----|------|-------------|
| `traceId` | string | W3C traceparent trace ID |
| `spanId` | string | Current span ID |
| `userId` | string | Authenticated user (never log email/RFC) |
| `accountId` | string | Tenant context |
| `action` | string | Business action (`shipment.label.purchase`) |
| `durationMs` | number | Operation wall-clock time |
| `carrierId` | string | Carrier identifier for carrier operations |
| `error.code` | string | DomainError code |
| `error.stack` | string | Stack trace (only on error/fatal) |

## Distributed Tracing (OpenTelemetry)

- Protocol: **OTLP/gRPC** to collector
- Propagation: **W3C `traceparent`** header (auto-injected by OTel SDK)
- Spans created for: HTTP requests, Prisma queries, Redis commands, outbox publish/drain, carrier adapter calls
- Span attributes follow OpenTelemetry semantic conventions
- Exporter: Grafana Tempo (via Grafana Cloud or self-hosted)

### Trace Propagation

```
Browser → Vite proxy → Fastify (creates root span)
  → Prisma (child span)
  → Redis (child span)
  → Carrier HTTP (child span, propagates traceparent to carrier)
  → BullMQ job (linked span via job metadata)
```

## Metrics

- Library: OpenTelemetry Metrics SDK
- Exporter: Prometheus (scraped by Grafana Cloud)
- Key metrics:
  - `http_request_duration_seconds` (histogram, by route + status)
  - `carrier_quote_duration_seconds` (histogram, by carrier)
  - `outbox_drain_batch_size` (histogram)
  - `permission_cache_hit_ratio` (gauge)
  - `balance_movement_total` (counter, by type)

## Error Capture (Sentry)

- SDK: `@sentry/node` with Fastify integration
- Capture: unhandled exceptions + explicit `Sentry.captureException`
- Context: `traceId`, `userId`, `accountId` attached as tags
- PII: never send email, RFC, or raw tokens to Sentry
- Source maps uploaded on deploy for stack trace deobfuscation

## Dashboards

| Dashboard | Purpose |
|-----------|---------|
| API Health | Request rate, error rate, p50/p95/p99 latency |
| Carrier Performance | Quote latency per carrier, failure rate, timeout rate |
| Outbox Health | Drain rate, retry count, dead-letter queue depth |
| Permission Cache | Hit ratio, version bump frequency |
| Balance & Payments | Movement volume, payment success rate |

## Alerting Rules

| Alert | Condition | Severity |
|-------|-----------|----------|
| High error rate | 5xx > 1% of traffic for 5 min | Critical |
| Carrier timeout spike | Timeout rate > 20% for any carrier over 10 min | Warning |
| Outbox backlog | Unclaimed events > 100 for 5 min | Warning |
| Database connection pool exhaustion | Available connections < 5 for 2 min | Critical |
| Redis connection failure | Connection errors > 0 for 1 min | Critical |
