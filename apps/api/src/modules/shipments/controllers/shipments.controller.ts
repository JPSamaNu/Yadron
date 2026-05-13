/**
 * `ShipmentsController` — HTTP surface for the shipments module
 * (task 21.8).
 *
 * Design refs:
 *   - §3.3 — REST surface for label purchase, read, and cancel.
 *   - §1.9 — every handler carries `@RequirePermission`. The
 *     global guard enforces authorization before the service is
 *     reached.
 *   - §4.2 — controllers are thin: validate, delegate, respond.
 *     The `Money` values emitted on the wire are rendered as the
 *     platform-standard `{ amount, currency, scale }` decimal-
 *     string trio (requirement 27.8).
 *
 * Requirement refs:
 *   - 10.2 — `POST /shipments` materialises a label against a
 *     `QuoteOption`; body validated by {@link PurchaseLabelDto}.
 *   - 10.6 — `POST /shipments/:id/cancel` runs the FSM-gated
 *     cancellation flow; a shipment past `LABEL_READY` refuses
 *     with `SHIPMENT_CANCEL_FORBIDDEN`.
 *   - 5.7 / 5.9 — `@RequirePermission('shipment.label.*')` on
 *     every handler; the global guard rejects unprotected routes
 *     at boot.
 *   - 27.8 — `Money` on the wire is a decimal-string trio.
 */

import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';

import type { MoneyJson } from '../../../core/money/money';
import {
  CurrentUser,
  RequirePermission,
  type DataScopedPrincipal,
  type UserContext,
} from '../../permissions';

import { CancelShipmentDto } from '../dto/cancel-shipment.dto';
import { PurchaseLabelDto } from '../dto/purchase-label.dto';
import type { Shipment, ShipmentStatus } from '../domain/shipment-types';
import { ShipmentService } from '../services/shipment.service';

/**
 * Wire shape for a shipment. Narrower than the domain row so
 * frontend clients don't have to parse JSONB blobs (`packages`,
 * `fromAddress`, `toAddress`) they don't render on the list view —
 * detailed fields are available through a future `GET
 * /shipments/:id` expand once the UI needs them.
 */
interface ShipmentResponse {
  readonly id: string;
  readonly accountId: string;
  readonly userId: string;
  readonly status: ShipmentStatus;
  readonly quoteOptionId: string | null;
  readonly carrierCode: string;
  readonly carrierCatalogId: string;
  readonly serviceCode: string;
  readonly cost: MoneyJson;
  readonly declaredValue: MoneyJson;
  readonly trackingNumber: string | null;
  readonly failureReason: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

@ApiTags('shipments')
@Controller('shipments')
export class ShipmentsController {
  constructor(private readonly service: ShipmentService) {}

  /**
   * Build the repository-layer principal from the authenticated
   * `UserContext`. `tenantRootId` falls back to `accountId` until
   * the permission guard carries the denormalised tenant root on
   * `req.user` — matches the pattern used across the other
   * modules in this phase.
   */
  private principalOf(user: UserContext): DataScopedPrincipal {
    return {
      userId: user.userId,
      accountId: user.accountId,
      tenantRootId: user.accountId,
      dataScope: user.dataScope ?? 'OWN',
    };
  }

  /**
   * `GET /shipments` — list the shipments the caller is allowed
   * to see under their resolved `DataScope`. Ordered newest-first
   * so the dashboard surfaces recent activity without an explicit
   * sort parameter.
   */
  @Get()
  @RequirePermission('shipment.label.read')
  async list(
    @CurrentUser() user: UserContext,
  ): Promise<{ data: readonly ShipmentResponse[] }> {
    const rows = await this.service.list(this.principalOf(user));
    return { data: rows.map(toShipmentResponse) };
  }

  /**
   * `POST /shipments` — materialise a label from a
   * {@link QuoteOption}. Body shape is validated by
   * {@link PurchaseLabelDto}; the service orchestrates the
   * transactional debit + outbox publication.
   */
  @Post()
  @RequirePermission('shipment.label.purchase')
  @ApiOperation({
    summary: 'Purchase a shipment label',
    description:
      'Runs the transactional purchase flow: debits balance (P1 stub), ' +
      'persists the shipment in RESERVED_BALANCE, publishes ' +
      'shipment.requested_label on the outbox, and writes the ' +
      'shipment.created audit entry. The actual carrier call happens ' +
      'out of band in the outbox handler.',
  })
  async purchase(
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: ShipmentResponse }> {
    const dto = PurchaseLabelDto.parse(body);
    const shipment = await this.service.purchaseLabel({
      quoteOptionId: dto.quoteOptionId,
      accountId: user.accountId,
      actorUserId: user.userId,
    });
    return { data: toShipmentResponse(shipment) };
  }

  /**
   * `GET /shipments/:id` — fetch a single shipment. Returns 404
   * when the id lives outside the caller's tenant scope so
   * cross-tenant existence never leaks.
   */
  @Get(':id')
  @RequirePermission('shipment.label.read')
  @ApiParam({ name: 'id', format: 'uuid' })
  async findById(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: ShipmentResponse }> {
    const row = await this.service.findByIdOrThrow(
      id,
      this.principalOf(user),
    );
    return { data: toShipmentResponse(row) };
  }

  /**
   * `POST /shipments/:id/cancel` — FSM-gated cancellation. A
   * shipment past `LABEL_READY` refuses with 409; the audit row
   * captures the optional reason the operator typed in.
   */
  @Post(':id/cancel')
  @RequirePermission('shipment.label.cancel')
  @HttpCode(200)
  @ApiParam({ name: 'id', format: 'uuid' })
  async cancel(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: ShipmentResponse }> {
    const dto = CancelShipmentDto.parse(body);
    const row = await this.service.cancel(id, this.principalOf(user), {
      ...(dto.reason !== undefined ? { reason: dto.reason } : {}),
    });
    return { data: toShipmentResponse(row) };
  }
}

function toShipmentResponse(shipment: Shipment): ShipmentResponse {
  return {
    id: shipment.id,
    accountId: shipment.accountId,
    userId: shipment.userId,
    status: shipment.status,
    quoteOptionId: shipment.quoteOptionId,
    carrierCode: shipment.carrierCode,
    carrierCatalogId: shipment.carrierCatalogId,
    serviceCode: shipment.serviceCode,
    cost: shipment.cost.toJSON(),
    declaredValue: shipment.declaredValue.toJSON(),
    trackingNumber: shipment.trackingNumber,
    failureReason: shipment.failureReason,
    createdAt: shipment.createdAt.toISOString(),
    updatedAt: shipment.updatedAt.toISOString(),
  };
}
