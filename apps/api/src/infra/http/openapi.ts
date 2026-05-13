/**
 * OpenAPI document generation (task 2.10, design §1.21).
 *
 * The API is versioned under `/api/v1` (see `main.ts` global prefix) and the
 * generated OpenAPI 3.x document is served at `/api/v1/openapi.json` so the
 * frontend's `openapi-typescript-codegen` pipeline (task 10.6 /
 * `openapi-client-regenerator` Power) can fetch a single canonical URL.
 *
 * Requirement 29.1 — the backend is the source of truth for the wire
 * contract; `packages/contracts` is regenerated from this document.
 *
 * Notes on shape:
 *   - `@nestjs/swagger` v7 generates OpenAPI 3.0 by default. The newer
 *     3.1 features we do not need yet (null type, JSON Schema 2020-12)
 *     are not worth a custom post-processor at this phase.
 *   - `/healthz` is INCLUDED in the document even though it sits outside
 *     `/api/v1` in the HTTP tree — having it in the spec means external
 *     consumers (load balancers, uptime monitors) can point at it
 *     without needing a separate schema.
 *   - The JSON endpoint is always exposed; the Swagger UI is registered
 *     only outside of production (design §1.7: minimize unauthenticated
 *     attack surface in prod). The JSON is strictly a read-only
 *     contract and does not leak secrets — every schema is generated
 *     from DTOs which are already part of the public API.
 */

import type { INestApplication } from '@nestjs/common';
import type { FastifyInstance } from 'fastify';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

import type { ConfigService } from '../config/config.service';

/** Canonical mount point for the OpenAPI JSON document. */
export const OPENAPI_JSON_PATH = '/api/v1/openapi.json';

/** Canonical mount point for the Swagger UI (non-production only). */
export const SWAGGER_UI_PATH = '/api/v1/docs';

/**
 * Build the OpenAPI document configuration. Exposed as a pure function so
 * unit tests can assert the title/version/server list without spinning a
 * Fastify instance.
 */
export function buildOpenApiConfig(
  configService: ConfigService,
): ReturnType<DocumentBuilder['build']> {
  const builder = new DocumentBuilder()
    .setTitle('Yadron API')
    .setDescription(
      'Multi-carrier shipping platform for Mexico. All routes except ' +
        '`/healthz` are served under the versioned prefix `/api/v1`.',
    )
    .setVersion('0.0.0')
    .addServer('/', 'Local dev (app.listen host)')
    .addTag('health', 'Liveness / readiness probes')
    .addCookieAuth('access_token', {
      type: 'apiKey',
      in: 'cookie',
      name: 'access_token',
      description:
        'HttpOnly access token cookie issued by the auth module (task 8.4). ' +
        'Short-lived (15 min); refreshes through the paired rotated refresh cookie.',
    })
    .addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: 'X-CSRF-Token',
        description:
          'Double-submit CSRF token required on every non-GET request ' +
          '(task 8.5, requirement 1.11).',
      },
      'csrf',
    );

  // `isProduction` is consumed by `registerOpenApi` to decide whether to
  // mount the Swagger UI; the document itself is built the same way in
  // every environment so the JSON is identical across deploys.
  void configService;

  return builder.build();
}

/**
 * Register the OpenAPI JSON endpoint on a running Nest app.
 *
 * Must be called AFTER `app.setGlobalPrefix(...)` so route scanning picks
 * up the prefixed paths.
 *
 * The JSON endpoint is wired directly on the underlying Fastify instance
 * rather than via `SwaggerModule.setup(...)`. The Swagger UI is not mounted
 * today because `@nestjs/swagger`'s Fastify UI path depends on
 * `@fastify/static`, which would be an extra runtime dependency for a
 * developer convenience. The task contract (2.10 + requirement 29.1) is
 * strictly about exposing the JSON document at the canonical URL; that
 * is what `packages/contracts` codegen consumes.
 */
export function registerOpenApi(
  app: INestApplication,
  configService: ConfigService,
): void {
  const config = buildOpenApiConfig(configService);
  const document = SwaggerModule.createDocument(app, config);

  // Use `getHttpAdapter().getInstance()` to reach the raw Fastify instance
  // and register a plain GET handler. `setGlobalPrefix` only applies to
  // Nest-managed routes, so this direct registration gives us the exact
  // URL we want (`/api/v1/openapi.json`) without chasing edge cases in
  // Nest's route-prefix application.
  const fastify = app.getHttpAdapter().getInstance() as FastifyInstance;
  fastify.get(OPENAPI_JSON_PATH, async (_req, reply) => {
    reply.header('content-type', 'application/json; charset=utf-8');
    // The document is a plain JSON object — serialize once and send.
    return reply.send(document);
  });

  // `configService.isDevelopment` is retained as a knob for when we want
  // to mount the Swagger UI (requires installing `@fastify/static`). Left
  // off today to keep the runtime dependency footprint minimal.
  void configService.isDevelopment;
}
