/**
 * Global HTTP exception filter — maps every error thrown by a controller,
 * interceptor, or guard into the `ApiError` envelope consumed by the
 * frontend and external clients.
 *
 * --- Envelope shape note ---------------------------------------------------
 * requirements.md §5.5 documents the error envelope as:
 *
 *     type ApiError = { error: { code, message, details?, traceId } };
 *
 * tasks.md §2.7 specifies the same envelope with an additional top-level
 * `ok: false` discriminator:
 *
 *     { ok: false, error: { code, message, context? } }
 *
 * We harmonize by emitting BOTH keys — `ok: false` at the top level AND the
 * `error: { … }` object directly below it. The wire format is a strict
 * *superset* of the requirements spec, so any consumer written against
 * §5.5 sees exactly the keys they expect; consumers that also read `ok` get
 * a boolean discriminator matching the `{ok:true,data}` success envelope
 * used elsewhere in the platform. This intentional superset is safe to
 * consume under either contract.
 * --------------------------------------------------------------------------
 *
 * Requirements:
 *   - 25.1 — every 5xx log line carries the stack and `traceId`; 4xx logs
 *     are emitted at `warn` without a stack.
 *   - 27.3 — the envelope is the single cross-language error contract.
 *   - 39.1 — unknown exceptions never leak raw messages to the client.
 *
 * Design refs: §4.2 (`errors/http-exception.filter.ts`), §1.17 (backend
 * never localizes strings; the `message` stays in the original
 * developer-facing form and the frontend maps `code` to a localized
 * string).
 *
 * Lifecycle:
 *   - `SentryInterceptor` (task 2.6) runs upstream in the Nest request
 *     pipeline and has already captured the exception before control
 *     reaches this filter. The filter therefore MUST NOT re-throw —
 *     doing so would surface a second capture and break the reply.
 */

import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Logger } from 'nestjs-pino';

import { DomainError } from './domain-error';
import type { ErrorCode } from './error-codes';
import { ErrorCodes } from './error-codes';

/**
 * Body of an `ApiError` response. `details` and `traceId` remain optional at
 * the type level — the filter always attaches `traceId` in practice, but
 * keeping it optional lets non-HTTP pathways reuse the shape without
 * pretending a trace id exists.
 */
interface ApiErrorBody {
  ok: false;
  error: {
    code: ErrorCode;
    message: string;
    details?: Record<string, unknown>;
    traceId?: string;
  };
}

/**
 * Map an HTTP status code emitted by a Nest built-in exception (or any
 * third-party `HttpException` subclass) to one of our canonical error codes.
 * Anything outside this list — including 5xx from `InternalServerError` —
 * collapses to `INTERNAL_ERROR`.
 */
function statusToErrorCode(status: number): ErrorCode {
  switch (status) {
    case 400:
      return ErrorCodes.VALIDATION_FAILED;
    case 401:
      return ErrorCodes.UNAUTHENTICATED;
    case 403:
      return ErrorCodes.FORBIDDEN;
    case 404:
      return ErrorCodes.NOT_FOUND;
    case 409:
      return ErrorCodes.CONFLICT;
    case 429:
      return ErrorCodes.RATE_LIMITED;
    default:
      return ErrorCodes.INTERNAL_ERROR;
  }
}

/**
 * Safely read a `details` payload from a Nest `HttpException` response. Nest
 * lets handlers pass either a string or an arbitrary object to the
 * `HttpException` constructor; only the object branch can carry a
 * structured `details` field that we want to surface to the client.
 */
function extractNestDetails(
  exception: HttpException,
): Record<string, unknown> | undefined {
  const response = exception.getResponse();
  if (response === null || typeof response !== 'object') return undefined;

  const asRecord = response as Record<string, unknown>;
  const details = asRecord['details'];
  if (details === null || details === undefined) return undefined;
  if (typeof details !== 'object') return undefined;
  // Arrays are objects in JS but they make poor "details" payloads — normalize
  // into a keyed shape to stay consistent with domain errors.
  if (Array.isArray(details)) {
    return { items: details };
  }
  return details as Record<string, unknown>;
}

/**
 * Narrow accessor for `request.id` — Fastify's generic request type
 * declares it as a non-optional `string`, but our unit tests build
 * minimal fakes where it may be absent, so we treat it as optional and
 * coerce to a string.
 */
function readTraceId(req: FastifyRequest | undefined): string | undefined {
  if (req === undefined) return undefined;
  const raw: unknown = (req as { id?: unknown }).id;
  if (typeof raw === 'string' && raw.length > 0) return raw;
  if (typeof raw === 'number') return String(raw);
  return undefined;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    // Only HTTP contexts are exercised by this filter. A future microservice
    // dispatch would fall through to Nest's default exception handler; we
    // still emit a log line so such cases are observable.
    if (host.getType() !== 'http') {
      this.logger.error(
        { err: exception },
        'unhandled exception in non-http context',
      );
      return;
    }

    const http = host.switchToHttp();
    const reply = http.getResponse<FastifyReply>();
    const request = http.getRequest<FastifyRequest | undefined>();
    const traceId = readTraceId(request);

    const { status, code, message, details } = this.resolveEnvelope(exception);
    const body: ApiErrorBody = {
      ok: false,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
        ...(traceId !== undefined ? { traceId } : {}),
      },
    };

    // Requirement 25.1 — stack with `traceId` for 5xx; `warn` without stack
    // for 4xx. Pass the raw `err` so pino's default `err` serializer lays
    // out name/message/stack/cause.
    if (status >= 500) {
      this.logger.error({ err: exception, traceId }, 'unhandled exception');
    } else {
      this.logger.warn({ code, traceId }, 'handled exception');
    }

    // Fastify's `FastifyReply#status` returns the reply for chaining; we
    // call it separately so a mock reply with `status: vi.fn()` works
    // regardless of whether the mock returns `this`.
    reply.status(status);
    void reply.send(body);
  }

  /**
   * Split out so the branching logic is reachable from unit tests without
   * constructing a full `ArgumentsHost`. Returns the envelope fields needed
   * to build the response body and the log line.
   */
  private resolveEnvelope(exception: unknown): {
    status: number;
    code: ErrorCode;
    message: string;
    details: Record<string, unknown> | undefined;
  } {
    if (exception instanceof DomainError) {
      return {
        status: exception.httpStatus,
        code: exception.code,
        message: exception.message,
        details: exception.details,
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      return {
        status,
        code: statusToErrorCode(status),
        message: exception.message,
        details: extractNestDetails(exception),
      };
    }

    // Unknown — requirement 39.1 forbids leaking the raw message. The log
    // line above still carries the full `err` so operators can debug from
    // structured logs; the client only sees a generic `INTERNAL_ERROR`.
    return {
      status: 500,
      code: ErrorCodes.INTERNAL_ERROR,
      message: 'Internal server error',
      details: undefined,
    };
  }
}
