/**
 * `EffectivePermissionsController` — preview the full resolved
 * permission map for any user (task 22.5).
 *
 * Design refs: §3.4 — the admin UI uses this preview to review the
 * impact of a pending role / override edit before committing. The
 * response mirrors the `/me/permissions` envelope so the same
 * renderer can present both.
 *
 * Requirement refs:
 *   - 20.3 — `GET /admin/users/:id/permissions/effective` returns
 *     one entry per catalog code.
 *   - 5.3 / 5.4 — resolver output is the source of truth.
 */

import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';

import { CurrentUser, type UserContext } from '../decorators/current-user.decorator';
import { RequirePermission } from '../decorators/require-permission.decorator';
import type { EffectivePermissionsResponse } from '../domain/admin-types';
import { EffectivePermissionsService } from '../services/effective-permissions.service';

@ApiTags('admin-user-permissions')
@Controller('admin/users')
export class EffectivePermissionsController {
  constructor(private readonly service: EffectivePermissionsService) {}

  /**
   * `GET /admin/users/:id/permissions/effective` — resolve every
   * catalog code for the target user. Reads only — no side effects.
   *
   * Gated by `backoffice.roles.edit` because the preview is the
   * companion read for the role / override admin flows; operators
   * that hold either admin capability can see the preview.
   */
  @Get(':id/permissions/effective')
  @RequirePermission('backoffice.roles.edit')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Preview the resolved permission map for a user.',
    description:
      'Returns one entry per catalog code. Output matches ' +
      '`PermissionResolverService.resolve` byte-for-byte so the ' +
      'admin UI can reuse the `/me/permissions` renderer.',
  })
  async effective(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: EffectivePermissionsResponse }> {
    const actor = { userId: user.userId, accountId: user.accountId };
    const data = await this.service.previewForUser({
      actor,
      userId: id,
    });
    return { data };
  }
}
