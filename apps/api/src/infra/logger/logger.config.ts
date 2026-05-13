/**
 * Pino logger configuration for the Yadron API.
 *
 * Builds the `nestjs-pino` `Params` object at boot time from the validated
 * `ConfigService`. Every request produces a single JSON log line containing
 * the fields requirement 25.1 mandates: `traceId`, `spanId`, `userId`,
 * `accountId`, `method`, `path`, `statusCode`, `durationMs`.
 *
 *   - `traceId` is the Fastify request id. We also expose {@link resolveTraceId}
 *     so the Fastify adapter in `main.ts` can honor an inbound `X-Request-Id`
 *     header (with a UUID fallback) and set `req.id` before pino-http sees
 *     the request. Pino-http then reuses `req.id` verbatim.
 *   - `spanId` is emitted by the OpenTelemetry tracing layer (task 2.5) via
 *     log correlation; it is not injected here so that the two infra pieces
 *     stay decoupled.
 *   - `userId` and `accountId` are populated by the auth interceptor/middleware
 *     added in task 8.4. Until then they read as `undefined` and pino drops
 *     them from the JSON output, so the keys are wired in code today and
 *     materialize automatically once the middleware attaches a user context
 *     to the request.
 *
 * Security:
 *   - The `req` serializer only emits `traceId`, `method`, `path`, and
 *     `remoteAddress`. The `authorization` header, every `Cookie`, and the
 *     request body never reach the log sink — requirement 23.7 (PII/secrets
 *     must not leak into telemetry).
 *   - The `res` serializer only emits `statusCode`.
 *
 * Transport:
 *   - Development uses the `pino-pretty` transport so `pnpm start:dev` output
 *     stays readable.
 *   - Production and test stream pure JSON to `stdout`, which is what the
 *     platform's log shipper (Grafana Cloud via OTEL) expects.
 *
 * Design refs: §1.16 (observability stack), §4.2 (`infra/logger`).
 */

import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

import type { Params } from 'nestjs-pino';

import type { ConfigService } from '../config/config.service';

/**
 * Per-request context set by the auth interceptor (task 8.4). The logger
 * reads it through an optional property so the logger module has no compile
 * dependency on the auth module.
 */
export interface LoggerRequestContext {
  userId?: string;
  accountId?: string;
}

/**
 * Narrow type that augments the Node request with the request-scoped context.
 * The auth interceptor (task 8.4) attaches `userContext` to the raw request;
 * the logger reads it optionally so request-id and basic fields still log
 * before auth runs (e.g. on `/healthz`, `/auth/*`).
 *
 * `id` is already declared on `IncomingMessage` by `pino-http`'s module
 * augmentation (`ReqId = number | string | object`), so we intentionally
 * leave it off this alias — callers read `req.id` directly.
 */
type RequestWithContext = IncomingMessage & {
  userContext?: LoggerRequestContext;
};

const REQUEST_COMPLETED_MSG = 'request completed';

/**
 * The minimal shape {@link resolveTraceId} cares about. We intentionally
 * keep it narrower than `IncomingMessage` so the same function can serve
 * both the pino-http middleware (which passes `IncomingMessage`) and the
 * Fastify adapter (whose request type covers HTTP/1.1 + HTTP/2).
 */
export interface RequestWithHeaders {
  headers: Record<string, string | string[] | undefined>;
}

/**
 * Read the inbound `X-Request-Id` header if present, otherwise mint a UUID.
 * Exported so the Fastify adapter in `main.ts` can use it as its `genReqId`
 * to set `req.id` before pino-http runs. Accepts an array header
 * (IncomingMessage allows it) but only uses the first non-empty value.
 */
export function resolveTraceId(req: RequestWithHeaders): string {
  const raw = req.headers['x-request-id'];
  if (typeof raw === 'string' && raw.length > 0) {
    return raw;
  }
  if (Array.isArray(raw) && raw.length > 0) {
    const first = raw[0];
    if (typeof first === 'string' && first.length > 0) {
      return first;
    }
  }
  return randomUUID();
}

/**
 * Request-scoped bindings that are stable for the lifetime of a request.
 * Exported for unit testing.
 *
 * Only IMMUTABLE values go here — pino concatenates child bindings as strings,
 * so values that change between request-start and response (e.g. `statusCode`)
 * cause visible duplication in the final log line. Mutable per-response
 * fields belong in {@link buildSuccessObject}.
 */
export function reqCustomProps(
  req: IncomingMessage,
  _res: ServerResponse,
): Record<string, unknown> {
  const ctx = (req as RequestWithContext).userContext;
  return {
    // `req.id` is set by Fastify's `genReqId` in `main.ts` (which delegates to
    // {@link resolveTraceId}) — this is the traceId we expose in structured
    // logs. pino-http carries it through the request's child logger.
    traceId: (req as RequestWithContext & { id?: unknown }).id,
    // These two remain `undefined` until task 8.4 wires the auth context.
    // Pino drops undefined values from JSON output, which keeps the shape
    // stable without polluting logs with null placeholders.
    userId: ctx?.userId,
    accountId: ctx?.accountId,
  };
}

/**
 * Assemble the top-level object for the "request completed" log line.
 *
 * `customSuccessObject` / `customErrorObject` are the only hook pino-http
 * gives us to merge keys onto the final message rather than into the request
 * child's chindings, so this is where the mutable fields from requirement
 * 25.1 (`method`, `path`, `statusCode`, `durationMs`) land. The `res` object
 * and the already-renamed `durationMs` are passed in via `base` and we keep
 * them so the `res` serializer still runs.
 */
export function buildSuccessObject(
  req: IncomingMessage,
  res: ServerResponse,
  base: Record<string, unknown>,
): Record<string, unknown> {
  return {
    ...base,
    method: req.method,
    path: req.url,
    statusCode: res.statusCode,
  };
}

/**
 * Same shape as {@link buildSuccessObject} but matches pino-http's
 * `customErrorObject` signature (which carries the error as its third
 * argument). The error itself is already surfaced by pino-http on the `err`
 * key so we just merge the finished-request projection.
 */
export function buildErrorObject(
  req: IncomingMessage,
  res: ServerResponse,
  _error: Error,
  base: Record<string, unknown>,
): Record<string, unknown> {
  return buildSuccessObject(req, res, base);
}

/**
 * Build the `nestjs-pino` configuration.
 *
 * Requirement 25.1 — structured JSON logs with request context. The resulting
 * params are consumed by {@link LoggerModule.forRootAsync} so every request
 * gets a per-request child logger bound to the computed `traceId`.
 */
export function buildLoggerOptions(configService: ConfigService): Params {
  const level = configService.logLevel;

  // Dev uses `pino-pretty` for human-readable local output; prod/test stream
  // pure JSON to stdout so the log shipper can ingest it verbatim.
  const transport = configService.isDevelopment
    ? {
        target: 'pino-pretty',
        options: {
          singleLine: false,
          colorize: true,
          translateTime: 'SYS:HH:MM:ss.l',
          ignore: 'pid,hostname',
        },
      }
    : undefined;

  return {
    pinoHttp: {
      level,
      // Fallback in case `req.id` was not already set by the Fastify adapter
      // (e.g. in a non-HTTP context or a unit test harness). When Fastify
      // sets the id first — see `main.ts` — pino-http keeps it unchanged.
      genReqId: resolveTraceId,
      customProps: reqCustomProps,
      // Rename pino-http's built-in `responseTime` attribute so the finished
      // request line reads `durationMs` — part of requirement 25.1.
      customAttributeKeys: {
        responseTime: 'durationMs',
      },
      customSuccessObject: buildSuccessObject,
      customErrorObject: buildErrorObject,
      customSuccessMessage: () => REQUEST_COMPLETED_MSG,
      customErrorMessage: () => REQUEST_COMPLETED_MSG,
      serializers: {
        // Minimal request serializer — intentionally excludes headers and
        // body so `authorization`, cookies, and any PII never hit the log.
        req(req: IncomingMessage) {
          return {
            traceId: (req as { id?: unknown }).id,
            method: req.method,
            path: req.url,
            remoteAddress: req.socket?.remoteAddress,
          };
        },
        res(res: ServerResponse) {
          return { statusCode: res.statusCode };
        },
      },
      ...(transport ? { transport } : {}),
    },
  };
}
