import 'reflect-metadata';

// ---------------------------------------------------------------------------
// OpenTelemetry MUST be initialized BEFORE any module that carries traced
// transport code (fastify, @nestjs/core, pino) is loaded — otherwise the
// auto-instrumentation cannot monkey-patch them. These two imports and the
// `startTracing()` call therefore appear above every other import in this
// file; re-ordering them would silently disable HTTP / Fastify tracing.
//
// This is also the one documented exception to the "everything reads
// ConfigService" rule from task 2.2: `main.ts` is the composition root, it
// loads the env directly via `loadEnv()`, and `ConfigModule` re-parses the
// same env on boot. The schema is pure so the two parses are idempotent.
//
// Design refs: §1.16 (observability), §1.20 (secrets management).
// ---------------------------------------------------------------------------
import { loadEnv } from './infra/config/env';
import { startTracing, stopTracing } from './infra/otel/tracing';
import { closeSentry, initSentry } from './infra/sentry/sentry.module';

const bootstrapEnv = loadEnv();
const otelSdk = startTracing(bootstrapEnv);
// Sentry inits AFTER OTEL so both instrumentations can co-exist on the
// same HTTP transports (design §1.16). `initSentry` is a silent no-op when
// no DSN is configured, so laptop/CI boots are unaffected.
initSentry(bootstrapEnv);

import type { IncomingMessage } from 'node:http';

import fastifyCookie from '@fastify/cookie';
import fastifyHelmet from '@fastify/helmet';
import fastifyRateLimit from '@fastify/rate-limit';
import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Logger } from 'nestjs-pino';

import { AppModule } from './app.module';
import { HttpExceptionFilter } from './errors/http-exception.filter';
import { ConfigService } from './infra/config/config.service';
import { registerOpenApi } from './infra/http/openapi';
import { buildRateLimitOptions } from './infra/http/rate-limit';
import { buildHelmetOptions } from './infra/http/security';
import { resolveTraceId } from './infra/logger/logger.config';

/**
 * Bootstrap the Yadron API.
 *
 * Design refs: §1.3 (NestJS + Fastify), §1.16 (pino structured logging and
 * OTEL tracing), §1.21 (API versioning under `/api/v1`), §1.7 (cookie-based
 * auth — secret sourced from `ConfigService`, task 2.2).
 *
 * Requirement 25.1 — every request produces a JSON log line with trace and
 * user context (see `infra/logger/logger.config.ts`).
 * Requirement 25.2 — OpenTelemetry traces are exported via OTLP/HTTP when
 * configured (see `infra/otel/tracing.ts`).
 * Requirement 25.3 — `/healthz` is exposed outside the API prefix for
 * external liveness probes.
 */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({
      // Compute the Fastify request id from the inbound `X-Request-Id`
      // header (or a fresh UUID). pino-http reads `req.id` on every
      // request, so assigning it here makes that value surface as
      // `traceId` in every log line — requirement 25.1.
      //
      // Fastify's default generic covers both HTTP/1.1 + HTTP/2 request
      // types; `resolveTraceId` only touches `req.headers`, which is
      // shared between both, so the cast is safe.
      genReqId: (req: IncomingMessage): string => resolveTraceId(req),
    } as ConstructorParameters<typeof FastifyAdapter>[0]),
    // Buffer logs emitted before our pino logger is resolved so they are
    // replayed through the same sink (requirement 25.1).
    { bufferLogs: true },
  );

  // Route every Nest log through pino — without this the default Nest
  // ConsoleLogger would write non-JSON lines alongside our structured output.
  app.useLogger(app.get(Logger));

  // Global HTTP exception filter (task 2.7). Wired manually after
  // `useLogger` rather than via `APP_FILTER` so the filter owns its logger
  // reference explicitly and testers can substitute a mock without
  // reaching into Nest's DI container. The filter maps `DomainError`,
  // `HttpException`, and unknown throws into the `ApiError` envelope and
  // is the single place where 5xx stack traces land in the structured log
  // (requirement 25.1).
  app.useGlobalFilters(new HttpExceptionFilter(app.get(Logger)));

  const configService = app.get(ConfigService);
  const logger = app.get(Logger);

  // OWASP-aligned security headers (task 2.8, design §1.7 / §8.1). CSP and
  // HSTS knobs are sourced from `ConfigService` so operators can ship a
  // stricter per-environment policy without a code change.
  await app.register(fastifyHelmet, buildHelmetOptions(configService));

  // Global rate limiter (task 2.9, requirement 23.2). Tighter buckets for
  // auth + webhook routes are applied per-route at the controller layer.
  await app.register(
    fastifyRateLimit,
    buildRateLimitOptions(configService),
  );

  // Cookie parser — secret sourced from the validated env (task 2.2).
  await app.register(fastifyCookie, {
    secret: configService.cookieSecret,
  });

  // All app routes live under `/api/v1`; `/healthz` + `/healthz/redis`
  // stay at the root so platform healthcheckers don't need to know about
  // versioning. The Redis sub-probe is listed explicitly because Nest's
  // `exclude` matches controller paths exactly, not prefixes.
  app.setGlobalPrefix('api/v1', {
    exclude: ['healthz', 'healthz/redis'],
  });

  // OpenAPI JSON (and, outside production, Swagger UI) wired after the
  // global prefix so route scanning picks up the `/api/v1/*` paths.
  // Task 2.10 / requirement 29.1 — the backend is the source of truth for
  // the wire contract.
  registerOpenApi(app, configService);

  // Flush OTEL spans on Nest shutdown so the exporter has a chance to drain
  // before the process exits. `stopTracing` is null-safe.
  app.enableShutdownHooks();
  process.once('beforeExit', () => {
    void stopTracing(otelSdk);
    void closeSentry();
  });

  await app.listen(configService.port, configService.host);

  logger.log(
    `ready on http://${configService.host}:${configService.port}`,
    'Bootstrap',
  );
}

void bootstrap();
