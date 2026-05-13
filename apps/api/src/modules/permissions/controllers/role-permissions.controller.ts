/**
 * `RolePermissionsController` — replace a role's grant set in one
 * call (task 22.2).
 *
 * Design refs: §3.4 — permission grants for a role form the
 * resolver's step-4 union. A PUT here bumps `permVersion` for every
 * user currently carrying the role.
 *
 * Requirement refs:
 *   - 5.6 — same-transaction `permVersion` bump for every affected
 *     user.
 *   - 20.1 — admin UI submits the full desired grant set; server
 *     diffs against the current rows.
 *   - 17.1 — the service writes a `role.permissions.replaced`
 *     audit entry with before/after snapshots.
 *
 * Unknown permission codes surface as HTTP 400
 * (`PERMISSION_CODE_UNKNOWN`) with `details.unknownCodes` listing
 * every offender.
 */

import { Body, Controller, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';

import { CurrentUser, type UserContext } from '../decorators/current-user.decorator';
import { RequirePermission } from '../decorators/require-permission.decorator';
import type { RoleWithPermissions } from '../domain/admin-types';
import { SetRolePermissionsDto } from '../dto/role.dto';
import { RolePermissionsService } from '../services/role-permissions.service';

@ApiTags('admin-roles')
@Controller('admin/roles')
export class RolePermissionsController {
  constructor(private readonly service: RolePermissionsService) {}

  /**
   * `PUT /admin/roles/:id/permissions` — replace the role's entire
   * permission set. Idempotent; resubmitting the same set produces
   * no additional writes (other than a single audit row).
   */
  @Put(':id/permissions')
  @RequirePermission('backoffice.roles.edit')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: "Replace a role's permission grants.",
    description:
      'Submit the full desired permission set. The server diffs ' +
      'against the existing grants and bumps `permVersion` for ' +
      'every user currently carrying the role in the same transaction.',
  })
  async replace(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: RoleWithPermissions }> {
    const input = SetRolePermissionsDto.parse(body);
    const actor = { userId: user.userId, accountId: user.accountId };
    const data = await this.service.replace({
      actor,
      roleId: id,
      permissions: input.permissions,
    });
    return { data };
  }
}
