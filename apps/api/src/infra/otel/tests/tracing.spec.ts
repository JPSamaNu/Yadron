/**
 * Unit tests for the OpenTelemetry bootstrap at `infra/otel/tracing.ts`.
 *
 * Requirement 25.2 — tracing is wired via OTLP/HTTP when configured.
 * Design §1.16 — OTEL failures must never break the service, which is why
 * `startTracing` must: (a) return `null` when disabled without throwing,
 * (b) return a real `NodeSDK` when enabled without throwing even if the
 * exporter endpoint turns out to be unreachable (the exporter fails
 * asynchronously in flight), and (c) shut down cleanly.
 *
 * NOTE on test isolation: `NodeSDK.start()` registers global trace, context,
 * and propagation providers on `@opentelemetry/api`. We tear those down in
 * `afterEach` so a second `startTracing` in the same process doesn't fight
 * the SDK's "already registered" guard — the guard only logs an error, but
 * the stderr spam would swamp the test output otherwise.
 */

import { context, propagation, trace } from '@opentelemetry/api';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { afterEach, describe, expect, it } from 'vitest';

import { loadEnv } from '../../config/env';
import { startTracing, stopTracing } from '../tracing';

const started: (NodeSDK | null)[] = [];

afterEach(async () => {
  while (started.length > 0) {
    const sdk = started.pop() ?? null;
    await stopTracing(sdk);
  }
  // Unregister globals so the next test's `sdk.start()` can re-register them
  // without tripping OTEL's duplicate-registration guard. These calls are
  // no-ops when nothing is registered.
  trace.disable();
  context.disable();
  propagation.disable();
});

function track(sdk: NodeSDK | null): NodeSDK | null {
  started.push(sdk);
  return sdk;
}

describe('startTracing', () => {
  it('returns null when OTEL_ENABLED is false', () => {
    const env = loadEnv({ NODE_ENV: 'development', OTEL_ENABLED: 'false' });
    const sdk = track(startTracing(env));
    expect(sdk).toBeNull();
  });

  it('defaults OTEL to disabled in test environments', () => {
    // `NODE_ENV=test` + no explicit OTEL_ENABLED → disabled, per the
    // transform in env.ts. That keeps vitest workers from spinning up
    // the SDK on every suite.
    const env = loadEnv({ NODE_ENV: 'test' });
    expect(env.OTEL_ENABLED).toBe(false);
    const sdk = track(startTracing(env));
    expect(sdk).toBeNull();
  });

  it('returns a NodeSDK when enabled with an OTLP endpoint', () => {
    const env = loadEnv({
      NODE_ENV: 'development',
      OTEL_ENABLED: 'true',
      OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318/v1/traces',
    });
    const sdk = track(startTracing(env));
    expect(sdk).not.toBeNull();
    expect(sdk).toBeInstanceOf(NodeSDK);
  });

  it('boots even when no OTLP endpoint is configured (spans go nowhere)', () => {
    // Design §1.16: missing infra must not break the service. The SDK
    // must still construct so auto-instrumentation runs.
    const env = loadEnv({
      NODE_ENV: 'development',
      OTEL_ENABLED: 'true',
    });
    const sdk = track(startTracing(env));
    expect(sdk).toBeInstanceOf(NodeSDK);
  });

  it('accepts headers for authenticated collectors without crashing', () => {
    // The exporter takes the headers verbatim; we just need the SDK to
    // boot. Auth failures surface as async WARN lines via diag, not
    // synchronous throws.
    const env = loadEnv({
      NODE_ENV: 'development',
      OTEL_ENABLED: 'true',
      OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318/v1/traces',
      OTEL_EXPORTER_OTLP_HEADERS: 'authorization=Basic dXNlcjpzZWNyZXQ=',
    });
    const sdk = track(startTracing(env));
    expect(sdk).toBeInstanceOf(NodeSDK);
  });
});

describe('stopTracing', () => {
  it('resolves silently when given null', async () => {
    await expect(stopTracing(null)).resolves.toBeUndefined();
  });

  it('shuts down a live SDK cleanly', async () => {
    const env = loadEnv({
      NODE_ENV: 'development',
      OTEL_ENABLED: 'true',
      OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318/v1/traces',
    });
    const sdk = startTracing(env);
    expect(sdk).not.toBeNull();
    // Own the shutdown in this case — the tracker isn't needed.
    await expect(stopTracing(sdk)).resolves.toBeUndefined();
  });
});
