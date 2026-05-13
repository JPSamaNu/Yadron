/**
 * `UserGroupsController` — HTTP surface for account-scoped groups
 * (task 16.3).
 *
 * Design refs: §1.9 (every handler carries `@RequirePermission`),
 * §3.2 (Users module owns group lifecycle).
 *
 * Requirement refs:
 *   - 4.6 — CRUD + membership endpoints operate on
 *     `(accountId, name)`-unique rows; the service emits
 *     `USER_GROUP_NAME_CONFLICT` / `USER_GROUP_NOT_FOUND` /
 *     `USER_CROSS_ACCOUNT_FORBIDDEN` for the documented negative
 *     paths.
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

import {
  CurrentUser,
  RequirePermission,
  type UserContext,
} from '../../permissions';

import type {
  UserGroup,
  UserGroupMember,
  UserGroupWithMembers,
} from '../domain/user-types';
import {
  CreateUserGroupDto,
  UpdateUserGroupDto,
  UserGroupMembershipDto,
} from '../dto/user-group.dto';
import { UserGroupRepository } from '../repositories/user-group.repository';
import { UserGroupService } from '../services/user-group.service';

@ApiTags('user-groups')
@Controller('user-groups')
export class UserGroupsController {
  constructor(
    private readonly service: UserGroupService,
    private readonly groups: UserGroupRepository,
  ) {}

  /**
   * `GET /user-groups` — list every group the caller can see.
   * Tenant scoping is applied at the repository layer from the
   * caller's resolved `DataScope`.
   */
  @Get()
  @RequirePermission('user.group.manage')
  async list(
    @CurrentUser() user: UserContext,
  ): Promise<{ data: readonly UserGroup[] }> {
    const principal = {
      userId: user.userId,
      accountId: user.accountId,
      tenantRootId: user.accountId,
      dataScope: user.dataScope ?? 'OWN',
    };
    const data = await this.groups.list(principal);
    return { data };
  }

  /**
   * `GET /user-groups/:id` — fetch one group with members.
   */
  @Get(':id')
  @RequirePermission('user.group.manage')
  @ApiParam({ name: 'id', format: 'uuid' })
  async findById(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<{ data: UserGroupWithMembers }> {
    const data = await this.service.findById({ groupId: id });
    return { data };
  }

  /**
   * `POST /user-groups` — create a new group.
   */
  @Post()
  @RequirePermission('user.group.manage')
  @ApiOperation({ summary: 'Create an account-scoped user group' })
  async create(
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: UserGroup }> {
    const input = CreateUserGroupDto.parse(body);
    const actor = {
      userId: user.userId,
      accountId: user.accountId,
      tenantRootId: user.accountId,
    };
    const data = await this.service.create({
      actor,
      accountId: input.accountId,
      name: input.name,
      description: input.description,
    });
    return { data };
  }

  /**
   * `PATCH /user-groups/:id` — partial update of name / description.
   */
  @Patch(':id')
  @RequirePermission('user.group.manage')
  @ApiParam({ name: 'id', format: 'uuid' })
  async update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: UserGroup }> {
    const input = UpdateUserGroupDto.parse(body);
    const actor = {
      userId: user.userId,
      accountId: user.accountId,
      tenantRootId: user.accountId,
    };
    const patch: { name?: string; description?: string | null } = {};
    if (input.name !== undefined) patch.name = input.name;
    if (input.description !== undefined) {
      patch.description = input.description;
    }
    const data = await this.service.update({
      actor,
      groupId: id,
      patch,
    });
    return { data };
  }

  /**
   * `DELETE /user-groups/:id` — remove a group (cascades members).
   */
  @Delete(':id')
  @RequirePermission('user.group.manage')
  @HttpCode(204)
  @ApiParam({ name: 'id', format: 'uuid' })
  async remove(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: UserContext,
  ): Promise<void> {
    const actor = {
      userId: user.userId,
      accountId: user.accountId,
      tenantRootId: user.accountId,
    };
    await this.service.delete({ actor, groupId: id });
  }

  /**
   * `POST /user-groups/:id/members` — attach a user to the group.
   */
  @Post(':id/members')
  @RequirePermission('user.group.manage')
  @ApiParam({ name: 'id', format: 'uuid' })
  async addMember(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: UserGroupMember }> {
    const input = UserGroupMembershipDto.parse(body);
    const actor = {
      userId: user.userId,
      accountId: user.accountId,
      tenantRootId: user.accountId,
    };
    const data = await this.service.addMember({
      actor,
      groupId: id,
      userId: input.userId,
    });
    return { data };
  }

  /**
   * `DELETE /user-groups/:id/members/:userId` — detach a user.
   */
  @Delete(':id/members/:userId')
  @RequirePermission('user.group.manage')
  @HttpCode(204)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'userId', format: 'uuid' })
  async removeMember(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @CurrentUser() user: UserContext,
  ): Promise<void> {
    const actor = {
      userId: user.userId,
      accountId: user.accountId,
      tenantRootId: user.accountId,
    };
    await this.service.removeMember({ actor, groupId: id, userId });
  }
}
