/**
 * `RateOverridesController` — backoffice CRUD surface for the
 * three rate-override tables (task 19.9).
 *
 * Design refs:
 *   - §6.10 — backoffice rate-management UI tabs: "Overrides por
 *     cuenta", "Overrides por usuario/grupo".
 *   - §3.3 — the three override tables share shape + semantics.
 *
 * Requirement refs:
 *   - 9.1 / 15.7 — per-user, per-group, per-account overrides.
 *   - 9.7 — edits invalidate cache (delegated to
 *     `RateOverrideService`).
 *   - 17.1 — edits emit audit entries.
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

import { ValidationError } from '../../../errors/domain-error';
import {
  CurrentUser,
  RequirePermission,
  type UserContext,
} from '../../permissions';

import type {
  RateOverrideRecord,
  RateOverrideTarget,
} from '../domain/rate-override-types';
import {
  CreateRateOverrideDto,
  UpdateRateOverrideDto,
} from '../dto/rate-override.dto';
import { RateOverrideService } from '../services/rate-override.service';

const VALID_TARGETS = new Set<RateOverrideTarget>(['USER', 'GROUP', 'ACCOUNT']);

function parseTarget(value: string): RateOverrideTarget {
  const upper = value.toUpperCase();
  if (!VALID_TARGETS.has(upper as RateOverrideTarget)) {
    throw new ValidationError(
      `Unknown override target "${value}". Expected USER | GROUP | ACCOUNT.`,
    );
  }
  return upper as RateOverrideTarget;
}

@ApiTags('backoffice.rates.overrides')
@Controller('backoffice/rates/overrides')
export class RateOverridesController {
  constructor(private readonly service: RateOverrideService) {}

  /**
   * `GET /backoffice/rates/overrides/:target?targetId=…` —
   * list overrides for a specific user / group / account.
   */
  @Get(':target')
  @RequirePermission('backoffice.rates.override.edit')
  @ApiParam({ name: 'target', enum: ['USER', 'GROUP', 'ACCOUNT'] })
  @ApiQuery({ name: 'targetId', required: true })
  async list(
    @Param('target') target: string,
    @Query('targetId', new ParseUUIDPipe()) targetId: string,
  ): Promise<{ data: readonly RateOverrideRecord[] }> {
    const data = await this.service.listByTarget(parseTarget(target), targetId);
    return { data };
  }

  /**
   * `GET /backoffice/rates/overrides/:target/:id` — fetch a single
   * override by id.
   */
  @Get(':target/:id')
  @RequirePermission('backoffice.rates.override.edit')
  @ApiParam({ name: 'target', enum: ['USER', 'GROUP', 'ACCOUNT'] })
  @ApiParam({ name: 'id', format: 'uuid' })
  async findById(
    @Param('target') target: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<{ data: RateOverrideRecord }> {
    const data = await this.service.findByIdOrThrow(parseTarget(target), id);
    return { data };
  }

  /** `POST /backoffice/rates/overrides` — create a new override. */
  @Post()
  @RequirePermission('backoffice.rates.override.edit')
  @ApiOperation({ summary: 'Create a rate override (USER / GROUP / ACCOUNT)' })
  async create(
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: RateOverrideRecord }> {
    const input = CreateRateOverrideDto.parse(body);
    const common = {
      carrierCatalogId: input.carrierCatalogId,
      serviceCode: input.serviceCode ?? null,
      kind: input.kind,
      percent: input.percent?.toString() ?? null,
      flatAmount: input.flatAmount ?? null,
      flatCurrency: input.flatCurrency ?? null,
      tiers: input.tiers ?? null,
      validFrom: input.validFrom,
      validTo: input.validTo ?? null,
      active: input.active ?? true,
    };
    const createInput =
      input.target === 'USER'
        ? { target: 'USER' as const, userId: input.userId, ...common }
        : input.target === 'GROUP'
          ? { target: 'GROUP' as const, userGroupId: input.userGroupId, ...common }
          : { target: 'ACCOUNT' as const, accountId: input.accountId, ...common };

    const data = await this.service.create({
      ...createInput,
      tenantRootId: user.accountId,
      actorUserId: user.userId,
    });
    return { data };
  }

  /** `PATCH /backoffice/rates/overrides/:target/:id` */
  @Patch(':target/:id')
  @RequirePermission('backoffice.rates.override.edit')
  @ApiParam({ name: 'target', enum: ['USER', 'GROUP', 'ACCOUNT'] })
  @ApiParam({ name: 'id', format: 'uuid' })
  async update(
    @Param('target') target: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: RateOverrideRecord }> {
    const patch = UpdateRateOverrideDto.parse(body);
    const data = await this.service.update(id, {
      target: parseTarget(target),
      patch: {
        ...(patch.serviceCode !== undefined
          ? { serviceCode: patch.serviceCode ?? null }
          : {}),
        ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
        ...(patch.percent !== undefined
          ? { percent: patch.percent?.toString() ?? null }
          : {}),
        ...(patch.flatAmount !== undefined
          ? { flatAmount: patch.flatAmount ?? null }
          : {}),
        ...(patch.flatCurrency !== undefined
          ? { flatCurrency: patch.flatCurrency ?? null }
          : {}),
        ...(patch.tiers !== undefined ? { tiers: patch.tiers ?? null } : {}),
        ...(patch.validFrom !== undefined ? { validFrom: patch.validFrom } : {}),
        ...(patch.validTo !== undefined
          ? { validTo: patch.validTo ?? null }
          : {}),
        ...(patch.active !== undefined ? { active: patch.active } : {}),
      },
      tenantRootId: user.accountId,
      actorUserId: user.userId,
    });
    return { data };
  }

  /** `DELETE /backoffice/rates/overrides/:target/:id` */
  @Delete(':target/:id')
  @RequirePermission('backoffice.rates.override.edit')
  @HttpCode(204)
  @ApiParam({ name: 'target', enum: ['USER', 'GROUP', 'ACCOUNT'] })
  @ApiParam({ name: 'id', format: 'uuid' })
  async remove(
    @Param('target') target: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: UserContext,
  ): Promise<void> {
    await this.service.delete(id, {
      target: parseTarget(target),
      tenantRootId: user.accountId,
      actorUserId: user.userId,
    });
  }
}
