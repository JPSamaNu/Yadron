/**
 * OpenTelemetry bootstrap for the Yadron API.
 *
 * Design refs:
 *   - §1.16 — observability stack: OTEL (traces) → Grafana Cloud. OTEL
 *     failures must NEVER break the service.
 *   - §4.2 — `infra/otel` owns SDK lifecycle.
 *
 * Requirement 25.2 — traces are exported via the OTLP/HTTP protocol. Auto
 * instrumentation covers HTTP and Fastify today; Prisma, Redis, and BullMQ
 * are enabled as those modules land in later phases (tasks 3.x, 5.1, 5.2).
 *
 * Called from `main.ts` BEFORE `NestFactory.create(...)` so the Node SDK can
 * monkey-patch the `http` module before Fastify binds to it — this is the
 * documented OTEL contract and the reason tracing can't live inside a Nest
 * module. That composition-root call is the only place allowed to bypass
 * `ConfigService` (see task 2.2): we read the already-validated `Env`
 * directly, so no new `process.env` readers are introduced.
 */

import { diag, DiagConsoleLogger, DiagLogLevel } from '@opentelemetry/api';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { Resource } from '@opentelemetry/resources';
import { NodeSDK } from '@opentelemetry/sdk-node';
import {
  ATTR_SERVICE_NAME,
  ATTR_SERVICE_VERSION,
} from '@opentelemetry/semantic-conventions';

import type { Env } from '../config/env';

/**
 * Parse the raw `OTEL_EXPORTER_OTLP_HEADERS` env string (the `key=value,k2=v2`
 * shape the OTEL collector spec uses) into the plain object the exporter
 * expects. Invalid entries are dropped silently — misconfigured headers
 * should never crash the service (design §1.16).
 *
 * Kept local to this module so the tracing bootstrap has no dependency on
 * the Nest DI container or `ConfigService`; `main.ts` calls `startTracing`
 * with the raw env before Nest exists.
 */
function parseHeaders(raw: string | undefined): Record<string, string> | undefined {
  if (raw === undefined || raw.trim() === '') return undefined;
  const out: Record<string, string> = {};
  for (const entry of raw.split(',')) {
    const eq = entry.indexOf('=');
    if (eq <= 0) continue;
    const key = entry.slice(0, eq).trim();
    const value = entry.slice(eq + 1).trim();
    if (key === '') continue;
    out[key] = value;
  }
  return Object.keys(out).length === 0 ? undefined : out;
}

/**
 * Spin up the OTEL Node SDK.
 *
 * Returns the live `NodeSDK` instance so tests (and eventually graceful
 * shutdown code) can call {@link stopTracing}. Returns `null` when
 * `OTEL_ENABLED=false`, which is the expected test/CI path.
 *
 * The function is deliberately side-effect-ful (calls `sdk.start()` and
 * registers a `SIGTERM` handler) because OTEL works by monkey-patching
 * core modules at load time; there is no deferred-start variant.
 */
export function startTracing(env: Env): NodeSDK | null {
  if (env.OTEL_ENABLED === false) return null;

  // Route OTEL's internal diagnostics through the console at WARN by default
  // so noisy DEBUG chatter doesn't clutter the pino log stream. Exporter
  // failures show up as WARN/ERROR lines — which is exactly what design
  // §1.16 wants surfaced without crashing the process.
  diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.WARN);

  const resource = new Resource({
    [ATTR_SERVICE_NAME]: env.OTEL_SERVICE_NAME,
    // Matches apps/api/package.json#version. Hardcoded here because reading
    // package.json from a bundled `dist/` tree is unreliable; we bump this
    // manually when the API version changes.
    [ATTR_SERVICE_VERSION]: '0.0.0',
  });

  const endpoint = env.OTEL_EXPORTER_OTLP_ENDPOINT;
  const headers = parseHeaders(env.OTEL_EXPORTER_OTLP_HEADERS);

  // When no endpoint is configured we still boot the SDK so auto-instrumentation
  // runs and tests can observe spans — the default batch processor simply
  // drops them. When an endpoint IS set we wire the OTLP/HTTP exporter.
  //
  // The exporter's `sendBeacon`/`http` transport is fully async and catches
  // its own failures; a bogus endpoint produces WARN lines via `diag` but
  // never throws out of `sdk.start()` (design §1.16).
  const traceExporter = endpoint
    ? new OTLPTraceExporter({
        url: endpoint,
        ...(headers ? { headers } : {}),
      })
    : undefined;

  const sdk = new NodeSDK({
    resource,
    ...(traceExporter ? { traceExporter } : {}),
    instrumentations: [
      getNodeAutoInstrumentations({
        // fs auto-instrumentation is extraordinarily noisy and of no value
        // for an HTTP API — the documented OTEL Node recommendation is to
        // disable it by default.
        '@opentelemetry/instrumentation-fs': { enabled: false },
      }),
    ],
  });

  sdk.start();

  // Graceful shutdown: flush pending spans on SIGTERM. We DON'T throw from
  // this handler — a broken exporter must not prevent the service from
  // exiting (design §1.16). The process continues its own shutdown flow
  // after we resolve (main.ts drives app.close() separately).
  const onSigterm = (): void => {
    void sdk
      .shutdown()
      .catch((err: unknown) => {
        diag.error(
          'OTEL SDK shutdown failed',
          err instanceof Error ? err.message : String(err),
        );
      })
      .finally(() => {
        process.removeListener('SIGTERM', onSigterm);
      });
  };
  process.once('SIGTERM', onSigterm);

  return sdk;
}

/**
 * Stop the tracing SDK, flushing any buffered spans. Safe to call with
 * `null` (the no-op result of `startTracing` when OTEL is disabled) so
 * callers can write `await stopTracing(sdk)` without branching.
 *
 * Exported primarily for unit tests and graceful-shutdown hooks.
 */
export async function stopTracing(sdk: NodeSDK | null): Promise<void> {
  if (sdk === null) return;
  try {
    await sdk.shutdown();
  } catch (err) {
    diag.error(
      'OTEL SDK shutdown failed',
      err instanceof Error ? err.message : String(err),
    );
  }
}
