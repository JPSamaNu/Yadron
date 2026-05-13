/**
 * `@CurrentUser()` — parameter decorator that extracts the
 * authenticated principal the {@link PermissionGuard} attaches to the
 * request (task 9.6).
 *
 * Design refs:
 *   - §3.4 — the guard populates `req.user` with `{ userId,
 *     accountId, permVersion, scope, dataScope }` after resolving
 *     the permission.
 *   - §1.9 — controllers never call `request.user` directly; they
 *     pull the typed principal through this decorator so the
 *     `userId`/`accountId`/`dataScope` contract is visible at the
 *     handler signature.
 *
 * Usage:
 *   ```ts
 *   @Post('purchase')
 *   @RequirePermission('shipment.label.purchase')
 *   async purchase(@CurrentUser() user: UserContext) { ... }
 *   ```
 *
 * The decorator is intentionally unsafe-by-default at the type level:
 * `UserContext` describes the value attached by a successful guard
 * run, but the runtime return is simply `request.user`. A handler
 * annotated with `@CurrentUser()` that is not actually behind the
 * guard receives `undefined`, which fails loudly on first dereference
 * — better than silently pretending a principal exists.
 */

import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

import type { DataScope } from '../domain/permission-catalog';

/**
 * Shape attached to `request.user` by {@link PermissionGuard} after
 * a successful resolution. Consumers treat it as read-only — mutating
 * it inside a handler is a violation of the "guard is authoritative"
 * invariant from §3.4.
 */
export interface UserContext {
  readonly userId: string;
  readonly accountId: string;
  readonly permVersion: number;
  /** Optional OAuth-style scope narrowing carried from the JWT claim. */
  readonly scope?: readonly string[];
  /**
   * Data scope resolved by the decision. Present only when the
   * decision was ALLOW — handlers that land here after a DENY would
   * never observe it because the guard throws before calling them.
   */
  readonly dataScope?: DataScope;
}

/**
 * Extractor function reused by {@link CurrentUser}. Exposed as a
 * named export purely so the unit test can drive it with synthetic
 * {@link ExecutionContext} stubs without booting Nest's DI tree.
 * Production callers should never invoke this directly — always go
 * through the decorator.
 *
 * @internal
 */
export function extractCurrentUser(
  _data: unknown,
  ctx: ExecutionContext,
): UserContext | undefined {
  if (ctx.getType() !== 'http') return undefined;
  const request = ctx.switchToHttp().getRequest<{
    user?: UserContext;
  }>();
  return request.user;
}

/**
 * Parameter decorator that returns `request.user`. Works under both
 * the HTTP and RPC contexts the guard supports today (HTTP only),
 * which keeps the decorator forward-compatible with future
 * microservice transports without a type-surface change.
 */
export const CurrentUser = createParamDecorator(extractCurrentUser);
