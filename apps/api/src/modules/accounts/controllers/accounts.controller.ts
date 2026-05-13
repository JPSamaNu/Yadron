/**
 * `AccountsController` — HTTP surface for the accounts module
 * (tasks 15.1, 15.2, 15.4, 15.6).
 *
 * Design refs:
 *   - §1.9 — every handler carries `@RequirePermission` metadata so
 *     the global guard enforces authorization before the service is
 *     reached.
 *   - §3.2 — `accounts` module public API: create, ancestors,
 *     subtree, move, settings.
 *   - §4.2 — controllers are thin: validate, delegate, respond.
 *
 * Requirement refs: 2.1 (create), 2.5–2.7 (move), 2.8 / 2.9
 * (walk), 2.10 (settings).
 */

import {
  Body,
  Controller,
  Get,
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

import type { Account, AccountSettings } from '../domain/account-types';
import { CreateAccountDto } from '../dto/create-account.dto';
import { MoveSubtreeDto } from '../dto/move-subtree.dto';
import { UpdateAccountSettingsDto } from '../dto/update-account-settings.dto';
import { AccountService } from '../services/account.service';

@ApiTags('accounts')
@Controller('accounts')
export class AccountsController {
  constructor(private readonly service: AccountService) {}

  /**
   * `POST /accounts` — create a root or child account.
   *
   * Permission: `account.hierarchy.manage` — creating a new sub-
   * account is a hierarchy-level operation. Creating a root account
   * typically happens during registration (not through this
   * endpoint), but the guard still gates the path.
   */
  @Post()
  @RequirePermission('account.hierarchy.manage')
  @ApiOperation({
    summary: 'Create a root or child account',
    description:
      'Pass parentAccountId=null to create a new tenant root, or a UUID to create a child account under that parent.',
  })
  async create(
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{
    data: { account: Account };
    meta?: { warning: { code: string; softLimit: number; actualDepth: number } };
  }> {
    const input = CreateAccountDto.parse(body);
    const { account, warning } = await this.service.create({
      parentAccountId: input.parentAccountId,
      name: input.name,
      countryCode: input.countryCode,
      defaultCurrencyCode: input.defaultCurrencyCode,
      ...(input.taxDataSharingPolicy !== undefined
        ? { taxDataSharingPolicy: input.taxDataSharingPolicy }
        : {}),
      ...(input.billingModality !== undefined
        ? { billingModality: input.billingModality }
        : {}),
      ...(input.creditLimit !== undefined
        ? { creditLimit: input.creditLimit }
        : {}),
      ...(input.invoiceFrequency !== undefined
        ? { invoiceFrequency: input.invoiceFrequency }
        : {}),
      actorUserId: user.userId,
    });

    return warning !== undefined
      ? { data: { account }, meta: { warning } }
      : { data: { account } };
  }

  /**
   * `GET /accounts/:id/ancestors` — walk from self → root
   * (requirement 2.8).
   */
  @Get(':id/ancestors')
  @RequirePermission('account.hierarchy.manage')
  @ApiParam({ name: 'id', format: 'uuid' })
  async ancestors(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<{ data: Account[] }> {
    const data = await this.service.ancestorsOf(id);
    return { data };
  }

  /**
   * `GET /accounts/:id/subtree` — every descendant (inclusive)
   * ordered shallowest → deepest (requirement 2.9).
   */
  @Get(':id/subtree')
  @RequirePermission('account.hierarchy.manage')
  @ApiParam({ name: 'id', format: 'uuid' })
  async subtree(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<{ data: Account[] }> {
    const data = await this.service.subtreeOf(id);
    return { data };
  }

  /**
   * `POST /accounts/:id/move` — reparent a subtree
   * (requirements 2.5, 2.6, 2.7).
   */
  @Post(':id/move')
  @RequirePermission('account.hierarchy.manage')
  @ApiParam({ name: 'id', format: 'uuid' })
  async move(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{
    data: { account: Account; affectedAccountIds: readonly string[] };
  }> {
    const input = MoveSubtreeDto.parse(body);
    const { account, affectedAccountIds } = await this.service.moveSubtree({
      sourceAccountId: id,
      newParentAccountId: input.newParentAccountId,
      actorUserId: user.userId,
    });
    return { data: { account, affectedAccountIds } };
  }

  /**
   * `GET /accounts/:id/settings` — read per-account settings
   * (requirement 2.10).
   */
  @Get(':id/settings')
  @RequirePermission('account.settings.edit')
  @ApiParam({ name: 'id', format: 'uuid' })
  async getSettings(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<{ data: AccountSettings }> {
    const data = await this.service.getSettings(id);
    return { data };
  }

  /**
   * `PATCH /accounts/:id/settings` — partial update of settings
   * (requirement 2.10).
   */
  @Patch(':id/settings')
  @RequirePermission('account.settings.edit')
  @ApiParam({ name: 'id', format: 'uuid' })
  async updateSettings(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: AccountSettings }> {
    const input = UpdateAccountSettingsDto.parse(body);
    const data = await this.service.updateSettings(id, input, user.userId);
    return { data };
  }
}
