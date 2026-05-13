/**
 * `UserPermissionsController` — per-user permission override CRUD
 * (task 22.4).
 *
 * Design refs:
 *   - §3.4 — overrides trump role grants; DENY overrides always
 *     win. Every edit bumps `permVersion` so cached decisions
 *     invalidate immediately.
 *   - §2.4 — `UserPermission` is uniquely keyed by
 *     `(userId, permissionCode)` so the PUT path is an upsert and
 *     the DELETE is keyed by both path params.
 *
 * Requirement refs:
 *   - 5.3.2 / 5.3.3 — override carries effect + optional scope +
 *     optional expiry.
 *   - 20.2 / 20.4 — gated by `permission.override.edit`, a
 *     dangerous permission. The admin UI renders an additional
 *     confirmation step in front of every call.
 *   - 17.1 — every mutation writes an audit row.
 *
 * Endpoint table:
 *
 * | Method | Path                                              | Permission                  |
 * | ------ | ------------------------------------------------- | --------------------------- |
 * | GET    | `/admin/users/:id/permissions`                    | `permission.override.edit` |
 * | POST   | `/admin/users/:id/permissions`                    | `permission.override.edit` |
 * | PUT    | `/admin/users/:id/permissions/:code`              | `permission.override.edit` |
 * | DELETE | `/admin/users/:id/permissions/:code`              | `permission.override.edit` |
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
  Put,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';

import { CurrentUser, type UserContext } from '../decorators/current-user.decorator';
import { RequirePermission } from '../decorators/require-permission.decorator';
import type { UserPermissionOverride } from '../domain/admin-types';
import {
  CreateUserPermissionDto,
  UpsertUserPermissionDto,
} from '../dto/user-permission.dto';
import { UserPermissionsService } from '../services/user-permissions.service';

@ApiTags('admin-user-permissions')
@Controller('admin/users')
export class UserPermissionsController {
  constructor(private readonly service: UserPermissionsService) {}

  /**
   * `GET /admin/users/:id/permissions` — list the per-user
   * overrides currently attached to the target user. Useful for
   * the admin override editor so operators see every override the
   * user carries (role grants are not included — the effective
   * preview endpoint composes the full map).
   */
  @Get(':id/permissions')
  @RequirePermission('permission.override.edit')
  @ApiParam({ name: 'id', format: 'uuid' })
  async listForUser(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: readonly UserPermissionOverride[] }> {
    const actor = { userId: user.userId, accountId: user.accountId };
    const data = await this.service.listForUser({ actor, userId: id });
    return { data };
  }

  /**
   * `POST /admin/users/:id/permissions` — create / upsert an override.
   *
   * Accepts the permission code + override payload in the body. Semantically
   * equivalent to `PUT /:code` but preferred by the admin UI's "add new
   * override" workflow because the code is not known until the operator
   * picks it from the catalog. An existing override is replaced in full
   * (the service emits `user_permission.updated` when a row already exists
   * and `user_permission.created` otherwise).
   *
   * Rejects with:
   *   - `PERMISSION_CODE_UNKNOWN` (HTTP 400) when the code is not in the
   *     canonical catalog. `details.unknownCodes` lists the offender.
   *   - `USER_PERMISSION_EXPIRY_INVALID` (HTTP 400) when `expiresAt` is
   *     in the past.
   *   - `USER_NOT_FOUND` (HTTP 404) when the target user lives outside
   *     the caller's tenant.
   */
  @Post(':id/permissions')
  @RequirePermission('permission.override.edit')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Create a per-user permission override (code in body).',
  })
  async create(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: UserPermissionOverride }> {
    const input = CreateUserPermissionDto.parse(body);
    const actor = { userId: user.userId, accountId: user.accountId };
    const data = await this.service.upsert({
      actor,
      userId: id,
      permissionCode: input.permissionCode,
      effect: input.effect,
      dataScope: input.dataScope,
      expiresAt: input.expiresAt,
    });
    return { data };
  }

  /**
   * `PUT /admin/users/:id/permissions/:code` — upsert an override.
   * Body carries `{ effect, dataScope?, expiresAt? }`. An existing
   * row is replaced in full (the admin UI always submits the
   * complete desired state for the override).
   */
  @Put(':id/permissions/:code')
  @RequirePermission('permission.override.edit')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'code', description: 'Permission code (catalog).' })
  @ApiOperation({
    summary: 'Create or replace a per-user permission override.',
  })
  async upsert(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('code') code: string,
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: UserPermissionOverride }> {
    const input = UpsertUserPermissionDto.parse(body);
    const actor = { userId: user.userId, accountId: user.accountId };
    const data = await this.service.upsert({
      actor,
      userId: id,
      permissionCode: code,
      effect: input.effect,
      dataScope: input.dataScope,
      expiresAt: input.expiresAt,
    });
    return { data };
  }

  /**
   * `DELETE /admin/users/:id/permissions/:code` — drop the
   * override. Returns 204 on success, 404 when the override does
   * not exist (preferred to a silent 204 so the admin UI notices
   * state drift).
   */
  @Delete(':id/permissions/:code')
  @RequirePermission('permission.override.edit')
  @HttpCode(204)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'code', description: 'Permission code (catalog).' })
  async remove(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('code') code: string,
    @CurrentUser() user: UserContext,
  ): Promise<void> {
    const actor = { userId: user.userId, accountId: user.accountId };
    await this.service.delete({
      actor,
      userId: id,
      permissionCode: code,
    });
  }
}
