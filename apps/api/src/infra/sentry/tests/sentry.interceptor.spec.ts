/**
 * Unit tests for `SentryInterceptor`.
 *
 * Requirement 25.4 — thrown exceptions reach Sentry with `userId` and
 * `accountId` tags when the request has an authenticated user context, plus
 * `traceId`, `path`, and `method` for correlation with logs and traces.
 *
 * Design refs: §1.16 (observability), §4.2 (`infra/sentry`).
 *
 * NOTE on mocking: we mock `@sentry/node` entirely so these tests exercise
 * the interceptor's behavior (scope usage, tag set, rethrow semantics)
 * without initializing the real SDK. A separate integration test against a
 * live DSN would cover the wire-level behavior once one is available.
 */

import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SentryInterceptor } from '../sentry.interceptor';

// Captured mock state — reset between tests.
const setTagMock = vi.fn();
const captureExceptionMock = vi.fn();
const withScopeMock = vi.fn(
  (fn: (scope: { setTag: (k: string, v: unknown) => void }) => void) => {
    fn({ setTag: setTagMock });
  },
);

vi.mock('@sentry/node', () => ({
  withScope: (fn: (scope: { setTag: (k: string, v: unknown) => void }) => void) =>
    withScopeMock(fn),
  captureException: (err: unknown) => captureExceptionMock(err),
}));

interface MockRequest {
  id?: unknown;
  url?: string;
  method?: string;
  userContext?: { userId?: string; accountId?: string };
  raw?: { url?: string; method?: string };
}

function makeHttpContext(req: MockRequest): ExecutionContext {
  return {
    getType: () => 'http',
    switchToHttp: () => ({
      getRequest: <T>(): T => req as T,
      getResponse: <T>(): T => ({}) as T,
      getNext: <T>(): T => ({}) as T,
    }),
    // The other context methods aren't exercised by the interceptor.
    getClass: () => class {},
    getHandler: () => (() => undefined) as unknown as Function,
    getArgs: () => [] as unknown[],
    getArgByIndex: () => undefined,
    switchToRpc: () => ({}) as never,
    switchToWs: () => ({}) as never,
  } as unknown as ExecutionContext;
}

function makeNonHttpContext(): ExecutionContext {
  return {
    getType: () => 'rpc',
    switchToHttp: () => {
      throw new Error('not http');
    },
    getClass: () => class {},
    getHandler: () => (() => undefined) as unknown as Function,
    getArgs: () => [] as unknown[],
    getArgByIndex: () => undefined,
    switchToRpc: () => ({}) as never,
    switchToWs: () => ({}) as never,
  } as unknown as ExecutionContext;
}

function makeCallHandler(err: unknown): CallHandler {
  return {
    handle: () => throwError(() => err),
  };
}

async function runInterceptor(
  interceptor: SentryInterceptor,
  context: ExecutionContext,
  handler: CallHandler,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    interceptor.intercept(context, handler).subscribe({
      next: (v) => resolve(v),
      error: (e) => reject(e),
      complete: () => resolve(undefined),
    });
  });
}

describe('SentryInterceptor', () => {
  let interceptor: SentryInterceptor;

  beforeEach(() => {
    setTagMock.mockClear();
    captureExceptionMock.mockClear();
    withScopeMock.mockClear();
    interceptor = new SentryInterceptor();
  });

  it('captures the thrown error with traceId, path, and method tags', async () => {
    const err = new Error('boom');
    const ctx = makeHttpContext({
      id: 'req-abc-123',
      url: '/api/v1/shipments',
      method: 'POST',
    });

    await expect(
      runInterceptor(interceptor, ctx, makeCallHandler(err)),
    ).rejects.toBe(err);

    expect(withScopeMock).toHaveBeenCalledTimes(1);
    expect(captureExceptionMock).toHaveBeenCalledTimes(1);
    expect(captureExceptionMock).toHaveBeenCalledWith(err);

    const tagCalls = setTagMock.mock.calls;
    const tagMap = Object.fromEntries(tagCalls);
    expect(tagMap).toMatchObject({
      traceId: 'req-abc-123',
      path: '/api/v1/shipments',
      method: 'POST',
    });
  });

  it('attaches userId and accountId tags when the request carries a userContext', async () => {
    const err = new Error('forbidden');
    const ctx = makeHttpContext({
      id: 'req-xyz',
      url: '/api/v1/rates',
      method: 'GET',
      userContext: {
        userId: 'user-42',
        accountId: 'acct-7',
      },
    });

    await expect(
      runInterceptor(interceptor, ctx, makeCallHandler(err)),
    ).rejects.toBe(err);

    const tagMap = Object.fromEntries(setTagMock.mock.calls);
    expect(tagMap.userId).toBe('user-42');
    expect(tagMap.accountId).toBe('acct-7');
    expect(tagMap.traceId).toBe('req-xyz');
  });

  it('omits userId/accountId tags when no userContext is present', async () => {
    const err = new Error('anon');
    const ctx = makeHttpContext({
      id: 'req-anon',
      url: '/healthz',
      method: 'GET',
    });

    await expect(
      runInterceptor(interceptor, ctx, makeCallHandler(err)),
    ).rejects.toBe(err);

    const tagMap = Object.fromEntries(setTagMock.mock.calls);
    expect(tagMap).not.toHaveProperty('userId');
    expect(tagMap).not.toHaveProperty('accountId');
    expect(captureExceptionMock).toHaveBeenCalledWith(err);
  });

  it('falls back to req.raw for url/method when top-level fields are missing', async () => {
    const err = new Error('fastify-native');
    const ctx = makeHttpContext({
      id: 'req-raw',
      raw: { url: '/raw-path', method: 'DELETE' },
    });

    await expect(
      runInterceptor(interceptor, ctx, makeCallHandler(err)),
    ).rejects.toBe(err);

    const tagMap = Object.fromEntries(setTagMock.mock.calls);
    expect(tagMap.path).toBe('/raw-path');
    expect(tagMap.method).toBe('DELETE');
  });

  it('rethrows the error so downstream filters still run', async () => {
    const err = new Error('bubble-up');
    const ctx = makeHttpContext({
      id: 'req-bubble',
      url: '/boom',
      method: 'POST',
    });

    await expect(
      runInterceptor(interceptor, ctx, makeCallHandler(err)),
    ).rejects.toBe(err);
  });

  it('captures without tags for non-HTTP execution contexts', async () => {
    const err = new Error('rpc-failure');
    const ctx = makeNonHttpContext();

    await expect(
      runInterceptor(interceptor, ctx, makeCallHandler(err)),
    ).rejects.toBe(err);

    expect(captureExceptionMock).toHaveBeenCalledWith(err);
    expect(withScopeMock).not.toHaveBeenCalled();
    expect(setTagMock).not.toHaveBeenCalled();
  });

  it('skips the missing userId tag while still attaching accountId', async () => {
    const err = new Error('partial');
    const ctx = makeHttpContext({
      id: 'req-partial',
      url: '/x',
      method: 'GET',
      userContext: { accountId: 'only-account' },
    });

    await expect(
      runInterceptor(interceptor, ctx, makeCallHandler(err)),
    ).rejects.toBe(err);

    const tagMap = Object.fromEntries(setTagMock.mock.calls);
    expect(tagMap.accountId).toBe('only-account');
    expect(tagMap).not.toHaveProperty('userId');
  });
});
