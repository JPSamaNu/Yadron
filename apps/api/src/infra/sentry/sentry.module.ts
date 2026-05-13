/**
 * Sentry bootstrap + Nest module for the Yadron API.
 *
 * Design refs:
 *   - §1.16 — observability stack. Sentry layered on top of OpenTelemetry
 *     for ergonomic error tracking. Sentry failures must NEVER break the
 *     service — when no DSN is configured we skip init entirely, which is
 *     the simplest way to enforce that contract.
 *   - §4.2 — `infra/sentry` owns the SDK lifecycle and the global
 *     exception-tagging interceptor.
 *
 * Requirement 25.4 — uncaught exceptions and unhandled rejections are
 * captured to Sentry with `userId`/`accountId` tags when the request has an
 * authenticated user context (attached later by the auth interceptor in
 * task 8.4; the interceptor in this module reads the context optionally so
 * it works today for anonymous routes and upgrades automatically).
 *
 * Called from `main.ts` immediately AFTER `startTracing(bootstrapEnv)`:
 * Sentry's HTTP integration co-exists with OTEL's auto-instrumentation, and
 * initializing Sentry after OTEL lets both instrument the same transports
 * without fighting for monkey-patch slots. That composition-root call reads
 * the already-validated `Env` directly (same pattern as `startTracing`),
 * which is the one documented exception to the "every module reads
 * ConfigService" rule from task 2.2.
 */

import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import * as Sentry from '@sentry/node';

import type { Env } from '../config/env';

import { SentryInterceptor } from './sentry.interceptor';

/**
 * Release identifier attached to every captured event. Mirrors the
 * service-version resource attribute in `infra/otel/tracing.ts` so a single
 * release shows up under the same identifier across both telemetry stacks.
 * Hardcoded here because reading package.json from a bundled `dist/` tree
 * is unreliable; bump manually when the API version changes.
 */
const SENTRY_RELEASE = 'yadron-api@0.0.0';

let sentryInitialized = false;

/**
 * Handlers we register on the `process` object so we can unregister them
 * during graceful shutdown (and during tests). Kept at module scope because
 * Node's `process.on` has no scope/context beyond the handler function.
 */
let uncaughtExceptionHandler: ((err: Error) => void) | null = null;
let unhandledRejectionHandler:
  | ((reason: unknown, promise: Promise<unknown>) => void)
  | null = null;

/**
 * Initialize the Sentry SDK.
 *
 * When `env.SENTRY_DSN` is undefined this is a silent no-op — design §1.16
 * requires that a missing Sentry DSN must not crash the service.
 * Idempotent: calling `initSentry` twice in the same process is safe (the
 * second call is ignored) so unit tests that re-bootstrap the app don't
 * register duplicate process-level handlers.
 */
export function initSentry(env: Env): void {
  if (sentryInitialized) return;
  if (env.SENTRY_DSN === undefined) return;

  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.SENTRY_ENVIRONMENT,
    tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE,
    release: SENTRY_RELEASE,
    // Keep integrations minimal for now. The default Node integrations
    // (including `onUncaughtExceptionIntegration` and
    // `onUnhandledRejectionIntegration`) already cover the process-level
    // handlers; adding `httpIntegration` ensures outbound HTTP calls carry
    // Sentry trace headers and fault-attribution context alongside OTEL.
    integrations: [Sentry.httpIntegration(), Sentry.nodeContextIntegration()],
  });

  // Belt-and-braces: Sentry's default integrations register their own
  // uncaught/unhandled handlers, but we also register explicit ones so the
  // capture path is deterministic even if a future version changes the
  // default integration set. Duplicate captures are deduped by Sentry's
  // built-in `dedupeIntegration` downstream.
  uncaughtExceptionHandler = (err: Error): void => {
    try {
      Sentry.captureException(err);
    } catch {
      // Swallow — capturing failed and we don't want to mask the original
      // error (which Node will log + terminate on after rethrow).
    }
    // Rethrow on the next tick so Node's default termination flow runs
    // unchanged. Throwing synchronously would be absorbed by Node's
    // `uncaughtException` handler semantics.
    setImmediate(() => {
      throw err;
    });
  };

  unhandledRejectionHandler = (reason: unknown): void => {
    try {
      Sentry.captureException(reason);
    } catch {
      // See above — never mask the original failure.
    }
    // Node's default behavior for unhandled rejections in Node ≥ 15 is to
    // terminate the process; we do NOT rethrow so the runtime's configured
    // `--unhandled-rejections` policy wins.
  };

  process.on('uncaughtException', uncaughtExceptionHandler);
  process.on('unhandledRejection', unhandledRejectionHandler);

  sentryInitialized = true;
}

/**
 * Shut Sentry down, flushing buffered events. Safe to call when Sentry was
 * never initialized (no-op). `flush` timeout is 2 seconds — long enough to
 * drain a small buffer, short enough not to stall `beforeExit`.
 */
export async function closeSentry(): Promise<void> {
  if (uncaughtExceptionHandler !== null) {
    process.removeListener('uncaughtException', uncaughtExceptionHandler);
    uncaughtExceptionHandler = null;
  }
  if (unhandledRejectionHandler !== null) {
    process.removeListener('unhandledRejection', unhandledRejectionHandler);
    unhandledRejectionHandler = null;
  }
  if (!sentryInitialized) return;

  try {
    await Sentry.close(2000);
  } catch {
    // Shutdown failure must never block the service from exiting.
  } finally {
    sentryInitialized = false;
  }
}

/**
 * Test-only helper to reset the module-level init flag. Exported with a
 * double-underscore prefix to make it grep-hostile and discourage accidental
 * production use.
 *
 * @internal
 */
export function __resetSentryForTests(): void {
  uncaughtExceptionHandler = null;
  unhandledRejectionHandler = null;
  sentryInitialized = false;
}

/**
 * Nest module that wires {@link SentryInterceptor} as a global interceptor
 * via `APP_INTERCEPTOR`. Registering the interceptor here (rather than in
 * `AppModule` directly) keeps all Sentry wiring colocated under
 * `infra/sentry/`.
 */
@Module({
  providers: [
    {
      provide: APP_INTERCEPTOR,
      useClass: SentryInterceptor,
    },
  ],
})
export class SentryModule {}
