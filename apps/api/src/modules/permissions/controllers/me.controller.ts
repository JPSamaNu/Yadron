/**
 * `MeController` — surfaces the authenticated user's resolved
 * permission map (task 9.9).
 *
 * Design refs:
 *   - §3.4 "Permission map is loaded once per session (`GET
 *     /api/v1/me/permissions`), stored in a Pinia store,
 *     refreshed when `permVersion` in a subsequent response
 *     changes." This controller is the canonical producer.
 *   - §1.9 — the resolved map is the FE's view of the permission
 *     source of truth; routes are hidden / disabled via `useCan`
 *     and `v-can` against the same codes listed here.
 *
 * Requirement refs:
 *   - 5.6 — the endpoint is gated by `@RequireAuth()`; the guard
 *     validates `permVersion` against the live `User.permVersion`
 *     row, so a stale JWT hits the shared
 *     `AUTH_TOKEN_INVALID` / 401 path and the SPA refreshes
 *     automatically.
 *   - 5.7 — the response enumerates every `PERMISSION_CATALOG`
 *     entry so the FE store is keyed by every code it could
 *     ever call `useCan` on without a second lookup.
 *
 * Shape:
 *
 * ```json
 * {
 *   "userId": "...",
 *   "accountId": "...",
 *   "permVersion": 7,
 *   "permissions": [
 *     { "code": "shipment.quote.create", "effect": "ALLOW",
 *       "reason": "ROLE", "dataScope": "OWN", "isDangerous": false },
 *     { "code": "backoffice.rates.edit", "effect": "DENY",
 *       "reason": "NO_GRANT", "isDangerous": true }
 *   ]
 * }
 * ```
 *
 * One entry per catalog code is emitted so the FE does not need to
 * branch on "undefined means deny"; the explicit shape also lets
 * the UI render a "not granted" hint for DENYs without a second
 * round trip.
 */

import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { CurrentUser, type UserContext } from '../decorators/current-user.decorator';
import { RequireAuth } from '../decorators/require-auth.decorator';
import {
  PERMISSION_CATALOG,
  type DataScope,
  type PermissionCode,
} from '../domain/permission-catalog';
import type {
  PermissionEffect,
  PermissionReason,
} from '../domain/permission-resolver';
import { PermissionResolverService } from '../services/permission-resolver.service';

/**
 * Per-permission entry in the response body. `dataScope` is only
 * present on ALLOW decisions (matches the resolver's contract —
 * DENY has no data access, so no scope). `isDangerous` echoes the
 * catalog flag so the FE can gate destructive actions with a
 * confirmation step without re-fetching the catalog.
 */
export interface MePermissionEntry {
  readonly code: PermissionCode;
  readonly effect: PermissionEffect;
  readonly reason: PermissionReason;
  readonly dataScope?: DataScope;
  readonly isDangerous?: boolean;
}

/** Full `GET /me/permissions` response envelope. */
export interface MePermissionsResponse {
  readonly userId: string;
  readonly accountId: string;
  readonly permVersion: number;
  readonly permissions: readonly MePermissionEntry[];
}

@ApiTags('me')
@ApiBearerAuth()
@RequireAuth()
@Controller('me')
export class MeController {
  constructor(private readonly resolver: PermissionResolverService) {}

  @Get('permissions')
  @ApiOperation({
    summary: "Resolve the authenticated user's permission map",
    description:
      'Returns one entry per permission code in the catalog. The ' +
      'Pinia permissions store consumes this on login and after a ' +
      '401/AUTH_TOKEN_INVALID re-auth to refresh its cache. The ' +
      '`permVersion` field lets the FE skip re-fetching when the ' +
      'server-side version matches the cached value.',
  })
  @ApiOkResponse({
    description: 'Resolved permission map for the authenticated user.',
  })
  async getPermissions(
    @CurrentUser() user: UserContext,
  ): Promise<MePermissionsResponse> {
    // The resolver caches the materialised state per user, so
    // iterating every catalog code costs one Redis fetch + one
    // Prisma probe for the whole response (see
    // PermissionResolverService.loadState).
    const entries: MePermissionEntry[] = [];
    for (const catalogEntry of PERMISSION_CATALOG) {
      const code = catalogEntry.code;
      const decision = await this.resolver.resolve(user.userId, code);
      if (decision === null) {
        // A user vanishing between the guard's permVersion probe
        // and this enumeration is vanishingly unlikely but
        // possible; surface it as a NO_GRANT so the FE's model
        // stays total (every code has an entry).
        entries.push({
          code,
          effect: 'DENY',
          reason: 'NO_GRANT',
          isDangerous: catalogEntry.isDangerous,
        });
        continue;
      }
      entries.push({
        code,
        effect: decision.effect,
        reason: decision.reason,
        ...(decision.grantedDataScope !== undefined
          ? { dataScope: decision.grantedDataScope }
          : {}),
        ...(decision.isDangerous !== undefined
          ? { isDangerous: decision.isDangerous }
          : {}),
      });
    }

    return {
      userId: user.userId,
      accountId: user.accountId,
      permVersion: user.permVersion,
      permissions: entries,
    };
  }
}
