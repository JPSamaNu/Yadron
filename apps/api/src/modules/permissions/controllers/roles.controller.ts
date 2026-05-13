/**
 * `RolesController` — HTTP surface for role CRUD (task 22.1).
 *
 * Design refs:
 *   - §3.4 — every mutation is gated by `backoffice.roles.edit` and
 *     writes an audit row.
 *   - §6.10 (Admin Roles UI) — matches the admin UI's expectations
 *     for the list / detail / create / patch / delete workflow.
 *
 * Requirement refs:
 *   - 5.1 / 5.2 — roles carry `code` + `label` scoped by `(accountId,
 *     code)`.
 *   - 5.6 — delete blocks when the role still has assignments.
 *   - 20.1 — admin UI operates over these endpoints.
 *   - 17.1 — every mutation writes an audit row.
 *
 * Endpoint table:
 *
 * | Method | Path                  | Permission              |
 * | ------ | --------------------- | ----------------------- |
 * | GET    | `/admin/roles`        | `backoffice.roles.edit` |
 * | GET    | `/admin/roles/:id`    | `backoffice.roles.edit` |
 * | POST   | `/admin/roles`        | `backoffice.roles.edit` |
 * | PATCH  | `/admin/roles/:id`    | `backoffice.roles.edit` |
 * | DELETE | `/admin/roles/:id`    | `backoffice.roles.edit` |
 */

import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';

import { CurrentUser, type UserContext } from '../decorators/current-user.decorator';
import { RequirePermission } from '../decorators/require-permission.decorator';
import type {
  RoleSummary,
  RoleWithPermissions,
} from '../domain/admin-types';
import { CreateRoleDto, UpdateRoleDto } from '../dto/role.dto';
import { RoleService } from '../services/role.service';

@ApiTags('admin-roles')
@Controller('admin/roles')
export class RolesController {
  constructor(private readonly service: RoleService) {}

  /**
   * `GET /admin/roles` — list roles visible to the caller. System
   * roles (seeded, `accountId = null`) always appear alongside the
   * caller's own tenant roles.
   */
  @Get()
  @RequirePermission('backoffice.roles.edit')
  async list(
    @CurrentUser() user: UserContext,
  ): Promise<{ data: readonly RoleSummary[] }> {
    const actor = { userId: user.userId, accountId: user.accountId };
    const data = await this.service.list({ actor });
    return { data };
  }

  /** `GET /admin/roles/:id` — detail view including current grants. */
  @Get(':id')
  @RequirePermission('backoffice.roles.edit')
  @ApiParam({ name: 'id', format: 'uuid' })
  async findById(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: RoleWithPermissions }> {
    const actor = { userId: user.userId, accountId: user.accountId };
    const data = await this.service.findById({ actor, roleId: id });
    return { data };
  }

  /** `POST /admin/roles` — create a new tenant role. */
  @Post()
  @RequirePermission('backoffice.roles.edit')
  @ApiOperation({ summary: 'Create a new tenant role.' })
  async create(
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: RoleSummary }> {
    const input = CreateRoleDto.parse(body);
    const actor = { userId: user.userId, accountId: user.accountId };
    const data = await this.service.create({
      actor,
      accountId: input.accountId,
      code: input.code,
      label: input.label,
    });
    return { data };
  }

  /** `PATCH /admin/roles/:id` — partial update of `code` / `label`. */
  @Patch(':id')
  @RequirePermission('backoffice.roles.edit')
  @ApiParam({ name: 'id', format: 'uuid' })
  async update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: RoleSummary }> {
    const input = UpdateRoleDto.parse(body);
    const actor = { userId: user.userId, accountId: user.accountId };
    const patch: { code?: string; label?: string } = {};
    if (input.code !== undefined) patch.code = input.code;
    if (input.label !== undefined) patch.label = input.label;
    const data = await this.service.update({
      actor,
      roleId: id,
      patch,
    });
    return { data };
  }

  /**
   * `DELETE /admin/roles/:id` — delete a tenant role. Returns 204
   * on success. Rejects with 409 `ROLE_IN_USE` when any user still
   * carries the role (requirement 5.6).
   */
  @Delete(':id')
  @RequirePermission('backoffice.roles.edit')
  @HttpCode(204)
  @ApiParam({ name: 'id', format: 'uuid' })
  async remove(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: UserContext,
  ): Promise<void> {
    const actor = { userId: user.userId, accountId: user.accountId };
    await this.service.delete({ actor, roleId: id });
  }
}
