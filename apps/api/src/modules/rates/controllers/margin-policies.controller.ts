/**
 * `MarginPoliciesController` — backoffice CRUD surface for the
 * `margin_policy` table (task 19.9).
 *
 * Design refs:
 *   - §6.10 — backoffice rate-management UI.
 *   - §3.3 — carrier-level margin policy is the resolution step
 *     after overrides.
 *
 * Requirement refs:
 *   - 15.6 — `PERCENT` / `FLAT` / `TIERED` formulas validated at
 *     the DTO layer.
 *   - 17.1 — every edit emits an audit entry (delegated to
 *     `MarginPolicyService`).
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
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';

import {
  CurrentUser,
  RequirePermission,
  type UserContext,
} from '../../permissions';

import {
  CreateMarginPolicyDto,
  UpdateMarginPolicyDto,
} from '../dto/margin-policy.dto';
import type { MarginPolicyRow } from '../repositories/margin-policy.repository';
import { MarginPolicyService } from '../services/margin-policy.service';

@ApiTags('backoffice.rates.margin-policies')
@Controller('backoffice/rates/margin-policies')
export class MarginPoliciesController {
  constructor(private readonly service: MarginPolicyService) {}

  /** `GET /backoffice/rates/margin-policies?carrierCatalogId=…` */
  @Get()
  @RequirePermission('backoffice.rates.read')
  @ApiQuery({ name: 'carrierCatalogId', required: true })
  async list(
    @Query('carrierCatalogId', new ParseUUIDPipe()) carrierCatalogId: string,
  ): Promise<{ data: readonly MarginPolicyRow[] }> {
    const data = await this.service.listByCarrier(carrierCatalogId);
    return { data };
  }

  /** `GET /backoffice/rates/margin-policies/:id` */
  @Get(':id')
  @RequirePermission('backoffice.rates.read')
  @ApiParam({ name: 'id', format: 'uuid' })
  async findById(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<{ data: MarginPolicyRow }> {
    const data = await this.service.findByIdOrThrow(id);
    return { data };
  }

  /** `POST /backoffice/rates/margin-policies` */
  @Post()
  @RequirePermission('backoffice.rates.edit')
  @ApiOperation({ summary: 'Create a carrier margin policy' })
  async create(
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: MarginPolicyRow }> {
    const input = CreateMarginPolicyDto.parse(body);
    const row = await this.service.create({
      carrierCatalogId: input.carrierCatalogId,
      kind: input.kind,
      percent: input.percent == null ? null : input.percent.toString(),
      flatAmount: input.flatAmount ?? null,
      flatCurrency: input.flatCurrency ?? null,
      tiers: input.tiers ?? null,
      validFrom: input.validFrom,
      validTo: input.validTo ?? null,
      active: input.active ?? true,
      tenantRootId: user.accountId,
      actorUserId: user.userId,
    });
    return { data: row };
  }

  /** `PATCH /backoffice/rates/margin-policies/:id` */
  @Patch(':id')
  @RequirePermission('backoffice.rates.edit')
  @ApiParam({ name: 'id', format: 'uuid' })
  async update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: MarginPolicyRow }> {
    const patch = UpdateMarginPolicyDto.parse(body);
    const row = await this.service.update(id, {
      patch: {
        ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
        ...(patch.percent !== undefined
          ? { percent: patch.percent == null ? null : patch.percent.toString() }
          : {}),
        ...(patch.flatAmount !== undefined
          ? { flatAmount: patch.flatAmount }
          : {}),
        ...(patch.flatCurrency !== undefined
          ? { flatCurrency: patch.flatCurrency }
          : {}),
        ...(patch.tiers !== undefined ? { tiers: patch.tiers ?? null } : {}),
        ...(patch.validFrom !== undefined ? { validFrom: patch.validFrom } : {}),
        ...(patch.validTo !== undefined ? { validTo: patch.validTo ?? null } : {}),
        ...(patch.active !== undefined ? { active: patch.active } : {}),
      },
      tenantRootId: user.accountId,
      actorUserId: user.userId,
    });
    return { data: row };
  }

  /** `DELETE /backoffice/rates/margin-policies/:id` */
  @Delete(':id')
  @RequirePermission('backoffice.rates.edit')
  @HttpCode(204)
  @ApiParam({ name: 'id', format: 'uuid' })
  async remove(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: UserContext,
  ): Promise<void> {
    await this.service.delete(id, user.accountId, user.userId);
  }
}
