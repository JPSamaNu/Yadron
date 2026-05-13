/**
 * Per-request trace context carried through async work (task 5.4).
 *
 * Every log line emitted by the API includes a `traceId` derived from the
 * inbound `X-Request-Id` header (or a generated UUID when absent) —
 * requirement 25.1 / 25.2. The inbound HTTP path wires that id onto the
 * Fastify request via `resolveTraceId` (see `infra/logger/logger.config.ts`),
 * which makes it available in pino's per-request child logger.
 *
 * Outbound HTTP calls dispatched through {@link HttpClientService} run
 * deeper in the call stack — usually inside a service method that has
 * no handle on the Fastify request — so we need a way to propagate the
 * same id without threading it through every signature. Node's
 * {@link AsyncLocalStorage} keeps the id stable across `await`
 * boundaries, which is exactly the guarantee we want.
 *
 * Usage:
 *   - Middleware / interceptors call `runWithTraceId(traceId, fn)` to
 *     run the remainder of the request inside the store.
 *   - Deep code (e.g. carrier adapters) calls `getTraceId()` to tag a
 *     log line with the active id, or `undefined` when the call was
 *     made outside a traced context (cron, worker boot).
 *
 * Requirement 25.2 — every outbound HTTP log includes the `traceId`.
 */

import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Request-scoped values stored for the lifetime of an HTTP request or
 * BullMQ job. Kept intentionally minimal; feature-specific context
 * (userId, accountId) lives on the request object where the auth
 * interceptor already attaches it.
 */
export interface TraceContextStore {
  traceId: string;
}

/**
 * Process-wide async-local storage keyed by the current request. Using a
 * module-level singleton (rather than a Nest provider) keeps deep code
 * paths from having to inject anything just to read the id, matching
 * the pattern the OpenTelemetry `context` API uses.
 */
const traceContextStorage = new AsyncLocalStorage<TraceContextStore>();

/**
 * Read the `traceId` associated with the current async execution, or
 * `undefined` when the call is happening outside a request-scoped
 * context (job boot, eager module init, unit test without a wrapper).
 */
export function getTraceId(): string | undefined {
  return traceContextStorage.getStore()?.traceId;
}

/**
 * Execute `fn` with `traceId` bound to the current async context. Any
 * awaited work inside `fn` sees the same id via {@link getTraceId}.
 *
 * Returns whatever `fn` returns, including rejections — the ALS wrapper
 * is completely transparent to error propagation.
 */
export function runWithTraceId<T>(
  traceId: string,
  fn: () => T | Promise<T>,
): T | Promise<T> {
  return traceContextStorage.run({ traceId }, fn);
}

/**
 * Direct access to the underlying {@link AsyncLocalStorage} instance for
 * callers that need to plumb it into a framework-level hook (Fastify
 * `onRequest`, OTEL context propagation). Most code should prefer the
 * {@link getTraceId} / {@link runWithTraceId} helpers above.
 *
 * @internal
 */
export const __traceContextStorage = traceContextStorage;
