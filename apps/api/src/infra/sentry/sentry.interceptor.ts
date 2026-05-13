/**
 * Global interceptor that tags caught exceptions with request-scoped context
 * before forwarding them to Sentry.
 *
 * Requirement 25.4 — thrown exceptions must reach Sentry with `userId` and
 * `accountId` attached as tags whenever the request carries an authenticated
 * user context. Additional tags (`traceId`, `path`, `method`) are included
 * to make failures easier to correlate with structured logs (requirement
 * 25.1) and OTEL traces (requirement 25.2).
 *
 * Design refs: §1.16 (observability), §4.2 (`infra/sentry`).
 */

import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import * as Sentry from '@sentry/node';
import { type Observable, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';

/**
 * Per-request user context set by the auth interceptor in task 8.4. Declared
 * as an optional property so this interceptor has no compile dependency on
 * the auth module (same approach the logger module takes in
 * `infra/logger/logger.config.ts`).
 */
interface UserContext {
  userId?: string;
  accountId?: string;
}

/**
 * Narrow shape of the incoming HTTP request we read from. Kept intentionally
 * small so this interceptor can attach tags without caring whether the
 * underlying transport is Fastify's native request, Nest's adapter wrapper,
 * or a test harness — only the fields used in the tag set need to be present.
 */
interface TaggedRequest {
  id?: unknown;
  url?: string;
  method?: string;
  userContext?: UserContext;
  // Fastify exposes the raw request url/method directly; when the Nest
  // Fastify adapter is in play `raw` still carries both, so we fall back to
  // it when the top-level properties are missing.
  raw?: {
    url?: string;
    method?: string;
  };
}

function readString(value: unknown): string | undefined {
  if (typeof value === 'string' && value.length > 0) return value;
  if (typeof value === 'number') return String(value);
  return undefined;
}

@Injectable()
export class SentryInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    return next.handle().pipe(
      catchError((err: unknown) => {
        this.captureWithContext(context, err);
        return throwError(() => err);
      }),
    );
  }

  /**
   * Capture the error with Sentry inside a fresh scope so tags added here
   * do not leak into unrelated events (the scope is popped when
   * `withScope` returns). Exposed as a method rather than inlined so tests
   * can assert the tag set independently of the RxJS pipeline.
   */
  private captureWithContext(context: ExecutionContext, err: unknown): void {
    // Non-HTTP contexts (RPC, WebSocket) don't expose `switchToHttp`
    // cleanly today; guard so a future microservice dispatch doesn't
    // throw from inside an exception handler.
    if (context.getType() !== 'http') {
      Sentry.captureException(err);
      return;
    }

    let req: TaggedRequest | undefined;
    try {
      req = context.switchToHttp().getRequest<TaggedRequest>();
    } catch {
      req = undefined;
    }

    Sentry.withScope((scope) => {
      if (req !== undefined) {
        const traceId = readString(req.id);
        const url = readString(req.url) ?? readString(req.raw?.url);
        const method =
          readString(req.method) ?? readString(req.raw?.method);

        if (traceId !== undefined) scope.setTag('traceId', traceId);
        if (url !== undefined) scope.setTag('path', url);
        if (method !== undefined) scope.setTag('method', method);

        const userCtx = req.userContext;
        if (userCtx !== undefined) {
          if (userCtx.userId !== undefined) {
            scope.setTag('userId', userCtx.userId);
          }
          if (userCtx.accountId !== undefined) {
            scope.setTag('accountId', userCtx.accountId);
          }
        }
      }

      Sentry.captureException(err);
    });
  }
}
