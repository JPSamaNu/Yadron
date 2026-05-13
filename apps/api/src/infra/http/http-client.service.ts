/**
 * `HttpClientService` — outbound HTTP client with retries, backoff and
 * per-host circuit breaker (task 5.4).
 *
 * Design refs: §4.2 (`infra/http`). Requirement refs: 24.1 (graceful
 * degradation on adapter failure, bounded retry budget), 25.2 (every
 * outbound log line carries `traceId`).
 *
 * Ownership contract:
 *   - ALL outbound HTTP traffic (carrier adapters, PAC, payment
 *     gateways, Shopify, Postmark) must pass through this service. That
 *     is the only place timeouts, retries, breaker state and tracing
 *     headers are applied consistently.
 *   - Callers pass a minimal {@link HttpRequestOptions}; this service
 *     owns the rest (undici dispatcher config, trace-id propagation,
 *     structured logging).
 *
 * Retry semantics:
 *   - Idempotent methods (GET / HEAD / PUT / DELETE) always retry on
 *     network errors + retryable 5xx + 429 + Retry-After.
 *   - POST / PATCH only retry when the caller explicitly opts in via
 *     `idempotent: true` (e.g. when their payload carries an
 *     Idempotency-Key header).
 *   - Backoff: exponential with full jitter, capped at 10 seconds per
 *     delay. When the upstream sent a `Retry-After` header we honour
 *     that value instead (it is usually a tighter, upstream-informed
 *     bound than our generic jitter).
 *
 * Circuit breaker:
 *   - One {@link CircuitBreaker} per remote host, lazily created.
 *   - Threshold defaults: 5 consecutive failures inside a 60s window →
 *     OPEN; OPEN cool-down 30s; one probe allowed in HALF_OPEN.
 *   - An OPEN breaker rejects new requests immediately without opening
 *     a socket (the fast-fail that keeps slow upstreams from draining
 *     worker concurrency).
 */

import { Injectable, Logger } from '@nestjs/common';
import { request as undiciRequest } from 'undici';

import { ConfigService } from '../config/config.service';

import {
  CircuitBreaker,
  type CircuitBreakerState,
} from './circuit-breaker';
import type {
  HttpHeaders,
  HttpMethod,
  HttpRequestOptions,
  HttpResponse,
} from './http-client.types';
import { getTraceId } from './trace-context';

/** Methods that may be replayed safely without explicit opt-in. */
const SAFE_IDEMPOTENT_METHODS: ReadonlySet<HttpMethod> = new Set([
  'GET',
  'HEAD',
  'PUT',
  'DELETE',
]);

/**
 * Low-level error codes that always warrant a retry. We check both
 * `error.code` (Node's net errors) and `error.cause?.code` (what undici
 * nests network errors under) so either surface triggers the retry
 * path.
 */
const RETRYABLE_ERROR_CODES: ReadonlySet<string> = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EAI_AGAIN',
  'UND_ERR_SOCKET',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
]);

/** HTTP status codes we always retry (idempotent caller assumed). */
const RETRYABLE_STATUS: ReadonlySet<number> = new Set([502, 503, 504]);

/** Backoff configuration — full jitter. */
const BACKOFF_BASE_MS = 100;
const BACKOFF_MAX_MS = 10_000;

/** Circuit breaker defaults (per-host). */
const BREAKER_FAILURE_THRESHOLD = 5;
const BREAKER_FAILURE_WINDOW_MS = 60_000;
const BREAKER_OPEN_DURATION_MS = 30_000;

/**
 * `Error` thrown when the per-host breaker is OPEN. Surfaces the
 * structured `circuitBreakerState` field that carrier / PAC adapters
 * can branch on when deciding whether to fall back to a secondary
 * endpoint.
 */
export class CircuitBreakerOpenError extends Error {
  readonly code = 'CIRCUIT_BREAKER_OPEN';

  constructor(
    readonly host: string,
    readonly breakerState: CircuitBreakerState = 'OPEN',
  ) {
    super(`Circuit breaker is OPEN for host "${host}"; request rejected.`);
    this.name = 'CircuitBreakerOpenError';
  }
}

@Injectable()
export class HttpClientService {
  private readonly logger = new Logger(HttpClientService.name);
  private readonly breakers = new Map<string, CircuitBreaker>();

  constructor(private readonly config: ConfigService) {}

  /**
   * Dispatch one HTTP request. Returns the parsed response on any
   * successful (2xx / 3xx) final attempt. Throws on final failure
   * (exhausted retries, breaker open, or non-retryable 4xx).
   */
  async request<T>(opts: HttpRequestOptions): Promise<HttpResponse<T>> {
    const { url, method } = opts;
    const { host, path } = parseUrl(url);

    const breaker = this.getBreaker(host);
    if (!breaker.allowRequest()) {
      this.logger.warn(
        this.logLine({
          method,
          host,
          path,
          attempt: 0,
          status: undefined,
          durationMs: 0,
          breakerState: breaker.getState(),
        }),
      );
      throw new CircuitBreakerOpenError(host, breaker.getState());
    }

    const maxRetries = opts.maxRetries ?? this.config.outboundHttpMaxRetries;
    const timeoutMs =
      opts.timeoutMs ?? this.config.outboundHttpDefaultTimeoutMs;
    const isIdempotent =
      SAFE_IDEMPOTENT_METHODS.has(method) || opts.idempotent === true;

    let lastError: unknown = undefined;
    // attempt=1 is the initial call; retries run up to attempt = 1+maxRetries.
    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
      const startedAt = Date.now();
      try {
        const response = await this.doRequest<T>(opts, timeoutMs);
        const durationMs = Date.now() - startedAt;

        if (response.status >= 200 && response.status < 400) {
          breaker.recordSuccess();
          this.logger.debug(
            this.logLine({
              method,
              host,
              path,
              attempt,
              status: response.status,
              durationMs,
              breakerState: breaker.getState(),
            }),
          );
          return { ...response, durationMs };
        }

        // Non-success: decide whether to retry.
        const retryable =
          RETRYABLE_STATUS.has(response.status) ||
          (response.status === 429 &&
            extractRetryAfterMs(response.headers) !== undefined);

        this.logger.warn(
          this.logLine({
            method,
            host,
            path,
            attempt,
            status: response.status,
            durationMs,
            breakerState: breaker.getState(),
          }),
        );

        if (!retryable || !isIdempotent || attempt > maxRetries) {
          // Either the status is not retryable, the method is not
          // idempotent, or we've used our retry budget. Record a
          // failure once for any retryable status (so the breaker can
          // trip on sustained outages) and return the response — the
          // caller decides how to handle the non-2xx status.
          if (retryable) {
            breaker.recordFailure();
          }
          return { ...response, durationMs };
        }

        breaker.recordFailure();
        const backoffMs =
          extractRetryAfterMs(response.headers) ?? computeBackoff(attempt);
        await sleep(backoffMs);
        continue;
      } catch (err) {
        const durationMs = Date.now() - startedAt;
        lastError = err;
        const errCode = extractErrCode(err);
        const retryable =
          errCode !== undefined && RETRYABLE_ERROR_CODES.has(errCode);

        this.logger.warn(
          this.logLine({
            method,
            host,
            path,
            attempt,
            status: undefined,
            durationMs,
            breakerState: breaker.getState(),
            errorCode: errCode,
          }),
        );

        breaker.recordFailure();

        if (!retryable || !isIdempotent || attempt > maxRetries) {
          throw err;
        }

        await sleep(computeBackoff(attempt));
        continue;
      }
    }

    // Defensive — the loop above always returns or throws.
    throw lastError instanceof Error
      ? lastError
      : new Error('HttpClientService: retry budget exhausted');
  }

  // ------------------------------------------------------------------
  // Internals
  // ------------------------------------------------------------------

  private getBreaker(host: string): CircuitBreaker {
    let breaker = this.breakers.get(host);
    if (breaker === undefined) {
      breaker = new CircuitBreaker({
        failureThreshold: BREAKER_FAILURE_THRESHOLD,
        failureWindowMs: BREAKER_FAILURE_WINDOW_MS,
        openDurationMs: BREAKER_OPEN_DURATION_MS,
        now: () => Date.now(),
      });
      this.breakers.set(host, breaker);
    }
    return breaker;
  }

  /**
   * Single undici round-trip. Returns the parsed response body without
   * touching breaker state or retry logic — that is the caller's job.
   */
  private async doRequest<T>(
    opts: HttpRequestOptions,
    timeoutMs: number,
  ): Promise<HttpResponse<T>> {
    const headers = this.buildHeaders(opts);
    const body = this.buildBody(opts, headers);

    const undiciOptions: Parameters<typeof undiciRequest>[1] = {
      method: opts.method,
      headers: headers as Record<string, string | string[]>,
      headersTimeout: timeoutMs,
      bodyTimeout: timeoutMs,
    };
    if (body !== undefined) {
      (undiciOptions as { body?: unknown })['body'] = body;
    }

    const { statusCode, headers: resHeaders, body: resBody } =
      await undiciRequest(opts.url, undiciOptions);

    const rawText = await resBody.text();
    const contentType = readHeader(resHeaders, 'content-type') ?? '';
    let parsed: unknown;
    if (
      rawText.length > 0 &&
      contentType.toLowerCase().includes('application/json')
    ) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = rawText;
      }
    } else {
      parsed = rawText;
    }

    return {
      status: statusCode,
      headers: resHeaders as HttpHeaders,
      body: parsed as T,
      durationMs: 0,
    };
  }

  private buildHeaders(opts: HttpRequestOptions): HttpHeaders {
    const headers: HttpHeaders = { ...(opts.headers ?? {}) };

    // Propagate trace id for downstream correlation (requirement 25.2).
    const traceId = getTraceId();
    if (traceId !== undefined && headers['x-request-id'] === undefined) {
      headers['x-request-id'] = traceId;
    }

    return headers;
  }

  private buildBody(
    opts: HttpRequestOptions,
    headers: HttpHeaders,
  ): string | Buffer | Uint8Array | undefined {
    if (opts.body === undefined || opts.body === null) return undefined;
    if (typeof opts.body === 'string') return opts.body;
    if (opts.body instanceof Buffer || opts.body instanceof Uint8Array) {
      return opts.body;
    }
    // Serialize any other object shape as JSON and default Content-Type.
    if (headers['content-type'] === undefined) {
      headers['content-type'] = 'application/json; charset=utf-8';
    }
    return JSON.stringify(opts.body);
  }

  private logLine(fields: {
    method: HttpMethod;
    host: string;
    path: string;
    attempt: number;
    status: number | undefined;
    durationMs: number;
    breakerState: CircuitBreakerState;
    errorCode?: string | undefined;
  }): string {
    const traceId = getTraceId() ?? '-';
    const status = fields.status ?? '-';
    const err = fields.errorCode ?? '-';
    return (
      `outbound_http method=${fields.method} host=${fields.host} path=${fields.path} ` +
      `traceId=${traceId} attempt=${fields.attempt} status=${status} ` +
      `durationMs=${fields.durationMs} breakerState=${fields.breakerState} error=${err}`
    );
  }
}

// ---------------------------------------------------------------------------
// Helpers (pure, unit-testable)
// ---------------------------------------------------------------------------

function parseUrl(raw: string): { host: string; path: string } {
  const u = new URL(raw);
  return { host: u.host, path: `${u.pathname}${u.search}` };
}

function readHeader(
  headers: Record<string, unknown>,
  name: string,
): string | undefined {
  const v = headers[name] ?? headers[name.toLowerCase()];
  if (v === undefined || v === null) return undefined;
  if (Array.isArray(v)) return v[0] as string;
  return String(v);
}

/**
 * Extract a Retry-After header in milliseconds. Accepts the spec's two
 * forms: `Retry-After: 120` (seconds) and `Retry-After: <HTTP-date>`.
 * Returns `undefined` when the header is absent or unparseable.
 */
export function extractRetryAfterMs(
  headers: HttpHeaders | Record<string, unknown>,
): number | undefined {
  const raw = readHeader(headers as Record<string, unknown>, 'retry-after');
  if (raw === undefined || raw === '') return undefined;
  const asSeconds = Number(raw);
  if (Number.isFinite(asSeconds) && asSeconds >= 0) {
    return Math.round(asSeconds * 1000);
  }
  const asDate = Date.parse(raw);
  if (!Number.isNaN(asDate)) {
    return Math.max(0, asDate - Date.now());
  }
  return undefined;
}

function extractErrCode(err: unknown): string | undefined {
  if (err === null || typeof err !== 'object') return undefined;
  const maybe = err as { code?: unknown; cause?: { code?: unknown } };
  if (typeof maybe.code === 'string') return maybe.code;
  if (maybe.cause && typeof maybe.cause.code === 'string') {
    return maybe.cause.code;
  }
  return undefined;
}

/** Exponential backoff with full jitter: [0, min(max, base * 2^attempt)). */
export function computeBackoff(
  attempt: number,
  base = BACKOFF_BASE_MS,
  max = BACKOFF_MAX_MS,
): number {
  const cap = Math.min(max, base * 2 ** Math.max(0, attempt - 1));
  return Math.floor(Math.random() * cap);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
