/**
 * `RateCardsController` — backoffice CRUD surface for
 * `CarrierRateCard` + `CarrierRateRow` (task 19.9).
 *
 * Design refs:
 *   - §6.10 — backoffice rate-management UI surface.
 *   - §3.3 — rate cards live in the `carriers` module; this
 *     controller routes HTTP traffic through
 *     `CarrierRateCardService`.
 *
 * Requirement refs:
 *   - 15.1 / 15.2 / 15.3 — CRUD for cards with validity windows
 *     and overlap detection (the service raises
 *     `RateCardOverlapError` on conflicts).
 *   - 17.1 — every mutation writes an audit row; the audit lives
 *     in this thin controller layer so the carriers module stays
 *     audit-agnostic.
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

import { AuditLoggerService } from '../../../audit/audit-logger.service';
import { PrismaService } from '../../../infra/prisma/prisma.service';
import {
  CarrierRateCardService,
  type CarrierRateCardRow,
  type CarrierRateRowEntry,
} from '../../carriers';
import {
  CurrentUser,
  RequirePermission,
  type UserContext,
} from '../../permissions';

import {
  CreateRateCardDto,
  CreateRateRowDto,
} from '../dto/rate-card.dto';
import { RateCacheService } from '../services/rate-cache.service';

@ApiTags('backoffice.rates.cards')
@Controller('backoffice/rates/cards')
export class RateCardsController {
  constructor(
    private readonly cards: CarrierRateCardService,
    private readonly audit: AuditLoggerService,
    private readonly prisma: PrismaService,
    private readonly cache: RateCacheService,
  ) {}

  /** `GET /backoffice/rates/cards?carrierCatalogId=…` */
  @Get()
  @RequirePermission('backoffice.rates.read')
  @ApiQuery({ name: 'carrierCatalogId', required: true })
  async list(
    @Query('carrierCatalogId', new ParseUUIDPipe()) carrierCatalogId: string,
  ): Promise<{ data: readonly CarrierRateCardRow[] }> {
    const data = await this.cards.listCards(carrierCatalogId);
    return { data };
  }

  /** `GET /backoffice/rates/cards/:id` */
  @Get(':id')
  @RequirePermission('backoffice.rates.read')
  @ApiParam({ name: 'id', format: 'uuid' })
  async findById(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<{ data: CarrierRateCardRow | null }> {
    const data = await this.cards.findCard(id);
    return { data };
  }

  /** `POST /backoffice/rates/cards` */
  @Post()
  @RequirePermission('backoffice.rates.edit')
  @ApiOperation({
    summary: 'Create a rate card',
    description:
      'Refuses proposals whose validity window overlaps an existing active card (requirement 15.3).',
  })
  async create(
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: CarrierRateCardRow }> {
    const input = CreateRateCardDto.parse(body);
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await this.cards.createCard(
        {
          carrierCatalogId: input.carrierCatalogId,
          name: input.name,
          currency: input.currency,
          validFrom: input.validFrom,
          validTo: input.validTo ?? null,
          active: input.active,
        },
        tx,
      );
      await this.audit.log(
        {
          action: 'backoffice.rates.card.create',
          targetType: 'CarrierRateCard',
          targetId: created.id,
          accountId: user.accountId,
          after: this.snapshot(created),
          actorUserId: user.userId,
        },
        tx,
      );
      return created;
    });
    await this.cache.bumpTenant(user.accountId);
    return { data: row };
  }

  /** `PATCH /backoffice/rates/cards/:id/active` */
  @Patch(':id/active')
  @RequirePermission('backoffice.rates.edit')
  @ApiParam({ name: 'id', format: 'uuid' })
  async setActive(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: { active: boolean },
    @CurrentUser() user: UserContext,
  ): Promise<{ data: CarrierRateCardRow }> {
    const before = await this.cards.findCard(id);
    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await this.cards.setCardActive(id, body.active, tx);
      await this.audit.log(
        {
          action: 'backoffice.rates.card.update',
          targetType: 'CarrierRateCard',
          targetId: id,
          accountId: user.accountId,
          before: before === null ? undefined : this.snapshot(before),
          after: this.snapshot(updated),
          actorUserId: user.userId,
        },
        tx,
      );
      return updated;
    });
    await this.cache.bumpTenant(user.accountId);
    return { data: row };
  }

  /** `DELETE /backoffice/rates/cards/:id` */
  @Delete(':id')
  @RequirePermission('backoffice.rates.edit')
  @HttpCode(204)
  @ApiParam({ name: 'id', format: 'uuid' })
  async remove(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: UserContext,
  ): Promise<void> {
    const before = await this.cards.findCard(id);
    await this.prisma.$transaction(async (tx) => {
      await this.cards.deleteCard(id, tx);
      await this.audit.log(
        {
          action: 'backoffice.rates.card.delete',
          targetType: 'CarrierRateCard',
          targetId: id,
          accountId: user.accountId,
          before: before === null ? undefined : this.snapshot(before),
          actorUserId: user.userId,
        },
        tx,
      );
    });
    await this.cache.bumpTenant(user.accountId);
  }

  // ---- Rate rows ---------------------------------------------------------

  /** `GET /backoffice/rates/cards/:id/rows` */
  @Get(':id/rows')
  @RequirePermission('backoffice.rates.read')
  @ApiParam({ name: 'id', format: 'uuid' })
  async listRows(
    @Param('id', new ParseUUIDPipe()) rateCardId: string,
  ): Promise<{ data: readonly CarrierRateRowEntry[] }> {
    const data = await this.cards.listRows(rateCardId);
    return { data };
  }

  /** `POST /backoffice/rates/cards/:id/rows` */
  @Post(':id/rows')
  @RequirePermission('backoffice.rates.edit')
  @ApiParam({ name: 'id', format: 'uuid' })
  async createRow(
    @Param('id', new ParseUUIDPipe()) rateCardId: string,
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: CarrierRateRowEntry }> {
    const input = CreateRateRowDto.parse(body);
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await this.cards.createRow(
        {
          rateCardId,
          fromCountry: input.fromCountry,
          fromZone: input.fromZone,
          toCountry: input.toCountry,
          toZone: input.toZone,
          weightMin: input.weightMin,
          weightMax: input.weightMax,
          price: input.price,
          minCharge: input.minCharge ?? null,
        },
        tx,
      );
      await this.audit.log(
        {
          action: 'backoffice.rates.row.create',
          targetType: 'CarrierRateRow',
          targetId: created.id,
          accountId: user.accountId,
          after: created,
          actorUserId: user.userId,
        },
        tx,
      );
      return created;
    });
    await this.cache.bumpTenant(user.accountId);
    return { data: row };
  }

  /** `DELETE /backoffice/rates/cards/:id/rows` — bulk remove all. */
  @Delete(':id/rows')
  @RequirePermission('backoffice.rates.edit')
  @HttpCode(204)
  @ApiParam({ name: 'id', format: 'uuid' })
  async deleteRows(
    @Param('id', new ParseUUIDPipe()) rateCardId: string,
    @CurrentUser() user: UserContext,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const count = await this.cards.deleteRowsForCard(rateCardId, tx);
      await this.audit.log(
        {
          action: 'backoffice.rates.rows.truncate',
          targetType: 'CarrierRateCard',
          targetId: rateCardId,
          accountId: user.accountId,
          after: { deletedCount: count },
          actorUserId: user.userId,
        },
        tx,
      );
    });
    await this.cache.bumpTenant(user.accountId);
  }

  private snapshot(card: CarrierRateCardRow): Record<string, unknown> {
    return {
      id: card.id,
      carrierCatalogId: card.carrierCatalogId,
      name: card.name,
      currency: card.currency,
      validFrom: card.validFrom.toISOString(),
      validTo: card.validTo?.toISOString() ?? null,
      active: card.active,
    };
  }
}
