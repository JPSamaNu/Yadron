/**
 * `UsersController` — disable / re-enable + read surfaces for the
 * Users module (task 16.2).
 *
 * Design refs: §1.9 (every handler carries `@RequirePermission`),
 * §3.2 (Users module public API includes lifecycle actions).
 *
 * Requirement refs:
 *   - 4.3 — `POST /users/:id/disable` sets `disabledAt`, revokes
 *     refresh tokens, bumps `permVersion`. Gated by `user.disable`.
 *   - 4.4 — `POST /users/:id/enable` clears `disabledAt`, bumps
 *     `permVersion`, revokes any stale refresh tokens.
 *   - 5.8 / 5.9 — list / get reads are tenant-scoped through the
 *     resolved `DataScope`.
 */

import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import {
  CurrentUser,
  RequirePermission,
  type UserContext,
} from '../../permissions';

import type { UserSummary } from '../domain/user-types';
import { UsersModuleUserRepository } from '../repositories/user.repository';
import {
  UserLifecycleService,
  type UserLifecycleResult,
} from '../services/user-lifecycle.service';

/**
 * Optional `{ reason }` body for lifecycle endpoints. A short
 * free-form string gets persisted to the audit payload so operators
 * can correlate disable events with tickets.
 */
const LifecycleReasonSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .max(500, 'reason must be at most 500 characters')
      .optional(),
  })
  .optional();

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(
    private readonly lifecycle: UserLifecycleService,
    private readonly users: UsersModuleUserRepository,
  ) {}

  /**
   * `GET /users` — list users the caller is allowed to see. Tenant
   * scoping is enforced at the repository layer from the caller's
   * resolved `DataScope`.
   */
  @Get()
  @RequirePermission('user.invite')
  async list(
    @CurrentUser() user: UserContext,
  ): Promise<{ data: readonly UserSummary[] }> {
    const principal = {
      userId: user.userId,
      accountId: user.accountId,
      tenantRootId: user.accountId,
      dataScope: user.dataScope ?? 'OWN',
    };
    const data = await this.users.list(principal);
    return { data };
  }

  /**
   * `GET /users/:id` — fetch one user by id. Returns 404 when the
   * id lives outside the caller's tenant scope so cross-tenant
   * existence never leaks.
   */
  @Get(':id')
  @RequirePermission('user.invite')
  @ApiParam({ name: 'id', format: 'uuid' })
  async findById(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: UserSummary | null }> {
    const principal = {
      userId: user.userId,
      accountId: user.accountId,
      tenantRootId: user.accountId,
      dataScope: user.dataScope ?? 'OWN',
    };
    const data = await this.users.findById(id, principal);
    return { data };
  }

  /**
   * `POST /users/:id/disable` — disable a sub-user (requirement 4.3).
   * Revokes all refresh tokens, bumps `permVersion`, writes audit.
   */
  @Post(':id/disable')
  @RequirePermission('user.disable')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({ summary: 'Disable a user' })
  async disable(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: UserLifecycleResult }> {
    const parsed = LifecycleReasonSchema.parse(body ?? {});
    const actor = {
      userId: user.userId,
      accountId: user.accountId,
      tenantRootId: user.accountId,
    };
    const result = await this.lifecycle.disable({
      userId: id,
      actor,
      ...(parsed?.reason !== undefined ? { reason: parsed.reason } : {}),
    });
    return { data: result };
  }

  /**
   * `POST /users/:id/enable` — re-enable a previously disabled
   * user (requirement 4.4). Bumps `permVersion` and revokes any
   * stale refresh tokens so the user is forced back through the
   * login flow.
   */
  @Post(':id/enable')
  @RequirePermission('user.disable')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({ summary: 'Re-enable a disabled user' })
  async enable(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: UserLifecycleResult }> {
    const parsed = LifecycleReasonSchema.parse(body ?? {});
    const actor = {
      userId: user.userId,
      accountId: user.accountId,
      tenantRootId: user.accountId,
    };
    const result = await this.lifecycle.enable({
      userId: id,
      actor,
      ...(parsed?.reason !== undefined ? { reason: parsed.reason } : {}),
    });
    return { data: result };
  }
}
