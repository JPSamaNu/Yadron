/**
 * `UserRolesController` — grant / revoke roles on a user
 * (task 22.3).
 *
 * Design refs:
 *   - §3.4 — role membership drives the resolver's step-4 input.
 *     Every mutation bumps `User.permVersion` in the same
 *     transaction so cached decisions invalidate on the next read.
 *
 * Requirement refs:
 *   - 5.6 — same-tx `permVersion` bump.
 *   - 20.1 — admin UI grants + revokes by id.
 *   - 17.1 — every mutation writes an audit row.
 *
 * Endpoint table:
 *
 * | Method | Path                                  | Permission              |
 * | ------ | ------------------------------------- | ----------------------- |
 * | GET    | `/admin/users/:id/roles`              | `backoffice.roles.edit` |
 * | POST   | `/admin/users/:id/roles`              | `backoffice.roles.edit` |
 * | DELETE | `/admin/users/:id/roles/:roleId`      | `backoffice.roles.edit` |
 */

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';

import { CurrentUser, type UserContext } from '../decorators/current-user.decorator';
import { RequirePermission } from '../decorators/require-permission.decorator';
import type { UserRoleAssignment } from '../domain/admin-types';
import { AssignUserRoleDto } from '../dto/user-role.dto';
import { UserRolesService } from '../services/user-roles.service';

@ApiTags('admin-user-roles')
@Controller('admin/users')
export class UserRolesController {
  constructor(private readonly service: UserRolesService) {}

  /**
   * `GET /admin/users/:id/roles` — list the roles currently
   * assigned to a user (joined with role metadata so the admin UI
   * renders labels without a second round trip).
   */
  @Get(':id/roles')
  @RequirePermission('backoffice.roles.edit')
  @ApiParam({ name: 'id', format: 'uuid' })
  async listForUser(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: readonly UserRoleAssignment[] }> {
    const actor = { userId: user.userId, accountId: user.accountId };
    const data = await this.service.listForUser({ actor, userId: id });
    return { data };
  }

  /**
   * `POST /admin/users/:id/roles` — grant a role to a user.
   * Idempotent; a repeat call returns the existing assignment.
   */
  @Post(':id/roles')
  @RequirePermission('backoffice.roles.edit')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({ summary: 'Grant a role to a user.' })
  async assign(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: UserRoleAssignment }> {
    const input = AssignUserRoleDto.parse(body);
    const actor = { userId: user.userId, accountId: user.accountId };
    const data = await this.service.assign({
      actor,
      userId: id,
      roleId: input.roleId,
    });
    return { data };
  }

  /**
   * `DELETE /admin/users/:id/roles/:roleId` — revoke a role. Returns
   * 204 on success. Idempotent: revoking an already-absent role is
   * a no-op (still returns 204).
   */
  @Delete(':id/roles/:roleId')
  @RequirePermission('backoffice.roles.edit')
  @HttpCode(204)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'roleId', format: 'uuid' })
  async revoke(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('roleId', new ParseUUIDPipe()) roleId: string,
    @CurrentUser() user: UserContext,
  ): Promise<void> {
    const actor = { userId: user.userId, accountId: user.accountId };
    await this.service.revoke({ actor, userId: id, roleId });
  }
}
