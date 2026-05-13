/**
 * `EffectivePermissionsService` — preview the resolved permission
 * map for any user (task 22.5).
 *
 * Design refs:
 *   - §3.4 — the admin UI uses the full resolved map to preview
 *     role edits and per-user overrides before committing. Under
 *     the hood we reuse {@link PermissionResolverService} so the
 *     preview output matches production decisions byte-for-byte.
 *
 * Requirement refs:
 *   - 20.3 — `GET /admin/users/:id/permissions/effective` returns
 *     `code → decision` for every catalog entry.
 *   - 5.3 / 5.4 — resolver output is the source of truth; the
 *     preview is a side-effect-free read.
 *
 * This service performs no writes; it's listed separately from
 * {@link PermissionResolverService} so the admin surface has a
 * clean boundary (the admin controller never talks to the resolver
 * directly).
 */

import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../../infra/prisma/prisma.service';

import type { EffectivePermissionsResponse } from '../domain/admin-types';
import {
  PERMISSION_CATALOG,
  type PermissionCode,
} from '../domain/permission-catalog';
import { UserNotFoundError } from '../../users/domain/errors';

import { PermissionResolverService } from './permission-resolver.service';

import type { RoleActor } from './role.service';

@Injectable()
export class EffectivePermissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly resolver: PermissionResolverService,
  ) {}

  /**
   * Resolve every catalog code for `userId`. Returns `null` when
   * the user does not exist; callers surface the usual 404.
   */
  async previewForUser(input: {
    actor: RoleActor;
    userId: string;
  }): Promise<EffectivePermissionsResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: input.userId },
      select: {
        id: true,
        accountId: true,
        tenantRootId: true,
        permVersion: true,
      },
    });
    if (user === null) {
      throw new UserNotFoundError(`User ${input.userId} not found.`, {
        userId: input.userId,
      });
    }
    // Tenant isolation — callers can only preview users in their
    // own tenant. Sub-account admin scope tightens in a later phase.
    if (
      user.accountId !== input.actor.accountId &&
      user.tenantRootId !== input.actor.accountId
    ) {
      throw new UserNotFoundError(`User ${input.userId} not found.`, {
        userId: input.userId,
      });
    }

    const permissions: EffectivePermissionsResponse['permissions'] =
      await Promise.all(
        PERMISSION_CATALOG.map(async (entry) => {
          const code = entry.code as PermissionCode;
          const decision = await this.resolver.resolve(user.id, code);
          if (decision === null) {
            // User vanished between the probe and the resolve —
            // treat as a total NO_GRANT so the response shape stays
            // total (every code has an entry).
            return {
              code,
              effect: 'DENY',
              reason: 'NO_GRANT',
              isDangerous: entry.isDangerous,
            } as const;
          }
          return {
            code,
            effect: decision.effect,
            reason: decision.reason,
            ...(decision.grantedDataScope !== undefined
              ? { dataScope: decision.grantedDataScope }
              : {}),
            ...(decision.isDangerous !== undefined
              ? { isDangerous: decision.isDangerous }
              : { isDangerous: entry.isDangerous }),
          };
        }),
      );

    return {
      userId: user.id,
      accountId: user.accountId,
      permVersion: user.permVersion,
      permissions,
    };
  }
}
