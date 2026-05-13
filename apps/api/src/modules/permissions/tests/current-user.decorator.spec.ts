/**
 * Unit tests for {@link CurrentUser} (task 9.6).
 *
 * `createParamDecorator` emits an opaque decorator factory at runtime,
 * so the shippable way to test our extractor is to drive the named
 * {@link extractCurrentUser} function directly — exported for that
 * purpose only. Every test builds a synthetic {@link ExecutionContext}
 * that exposes the same surface the Nest framework would at runtime.
 */

import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import {
  extractCurrentUser,
  type UserContext,
} from '../decorators/current-user.decorator';

interface BuildContextInput {
  user?: UserContext | undefined;
  type?: 'http' | 'rpc' | 'ws';
}

function buildContext(input: BuildContextInput = {}): ExecutionContext {
  const request = { user: input.user };
  return {
    getType: () => input.type ?? 'http',
    switchToHttp: () => ({
      getRequest: <T>() => request as unknown as T,
      getResponse: <T>() => ({}) as T,
      getNext: <T>() => (() => undefined) as unknown as T,
    }),
    getHandler: () => (() => undefined) as unknown as () => unknown,
    getClass: () => class {} as unknown as new (...args: unknown[]) => unknown,
    switchToRpc: () => {
      throw new Error('not used');
    },
    switchToWs: () => {
      throw new Error('not used');
    },
    getArgs: <T extends unknown[]>() => [] as unknown as T,
    getArgByIndex: <T>() => undefined as unknown as T,
  } as unknown as ExecutionContext;
}

describe('@CurrentUser extractor', () => {
  it('returns the attached user on an HTTP request', () => {
    const principal: UserContext = {
      userId: '00000000-0000-0000-0000-000000000001',
      accountId: '00000000-0000-0000-0000-0000000000a1',
      permVersion: 3,
      dataScope: 'OWN',
    };
    const ctx = buildContext({ user: principal });

    expect(extractCurrentUser(undefined, ctx)).toEqual(principal);
  });

  it('returns undefined when no user has been attached', () => {
    const ctx = buildContext({ user: undefined });

    expect(extractCurrentUser(undefined, ctx)).toBeUndefined();
  });

  it('returns undefined for non-HTTP execution contexts', () => {
    // Non-HTTP transports (RPC / WS) go through their own auth layer,
    // so the decorator refuses to assume `req.user` exists there.
    const ctx = buildContext({
      type: 'rpc',
      user: {
        userId: 'u',
        accountId: 'a',
        permVersion: 0,
      },
    });

    expect(extractCurrentUser(undefined, ctx)).toBeUndefined();
  });
});
