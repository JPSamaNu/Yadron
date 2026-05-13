/**
 * `QuotesController` — HTTP surface for the quoting module
 * (task 20.5).
 *
 * Design refs:
 *   - §3.3 — REST surface gated by `shipment.quote.create`.
 *   - §1.9 — every handler carries `@RequirePermission` so the
 *     global guard enforces authorization before the service is
 *     reached.
 *   - §4.2 — controllers are thin: validate, delegate, respond.
 *
 * Requirement refs:
 *   - 8.1 — `POST /quotes` accepts the full input shape.
 *   - 8.5 — `GET /quotes/:id` returns the persisted row with
 *     every option already resolved.
 *   - 5.7 — `@RequirePermission('shipment.quote.create')` on
 *     every handler; the global guard rejects unprotected routes
 *     at boot.
 *   - 27.8 — `Money` on the wire is a decimal-string trio
 *     (`{ amount, currency, scale }`).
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

import type { MoneyJson } from '../../../core/money/money';
import {
  CurrentUser,
  RequirePermission,
  type DataScopedPrincipal,
  type UserContext,
} from '../../permissions';

import type {
  Quote,
  QuoteOption,
  QuoteStatus,
} from '../domain/quote-types';
import {
  QuoteInputDto,
  toCarrierQuoteInput,
} from '../dto/quote-input.dto';
import { QuotingService } from '../services/quoting.service';

/**
 * Wire shape for a single option on the response. `Money` values
 * are emitted as `{ amount, currency, scale }` decimal-string
 * trios so frontend consumers can reconstruct exact minor units
 * without traversing JavaScript's `number` precision.
 */
interface QuoteOptionResponse {
  readonly id: string;
  readonly carrierCode: string;
  readonly serviceCode: string;
  readonly serviceName: string;
  readonly baseRate: MoneyJson;
  readonly margin: MoneyJson;
  readonly finalPrice: MoneyJson;
  readonly effectiveRateBasis: string;
  readonly estimatedTransitDays: { min: number; max: number };
  readonly meta: Readonly<Record<string, string>> | null;
}

/** Wire shape for the parent `Quote`. */
interface QuoteResponse {
  readonly id: string;
  readonly accountId: string;
  readonly userId: string;
  readonly status: QuoteStatus;
  readonly declaredValue: MoneyJson;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly options: readonly QuoteOptionResponse[];
}

@ApiTags('quotes')
@Controller('quotes')
export class QuotesController {
  constructor(private readonly service: QuotingService) {}

  /**
   * Build the repository-layer principal from the authenticated
   * `UserContext`. `tenantRootId` falls back to `accountId` until
   * the permission guard carries the denormalised value on
   * `req.user`; matches the pattern used by `AddressesController`.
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
   * `POST /quotes` — run the multi-carrier fanout and persist the
   * result. Returns the parent quote plus every option.
   */
  @Post()
  @RequirePermission('shipment.quote.create')
  @ApiOperation({
    summary: 'Run a multi-carrier quote',
    description:
      'Fans out to every eligible carrier with a 5-second per-carrier ' +
      'timeout, applies the resolved margin, and persists a 15-minute ' +
      'valid Quote with one QuoteOption per carrier service.',
  })
  async create(
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: QuoteResponse }> {
    const dto = QuoteInputDto.parse(body);
    const result = await this.service.quote({
      input: toCarrierQuoteInput(dto),
      userId: user.userId,
      accountId: user.accountId,
      tenantRootId: user.accountId,
    });
    return { data: toQuoteResponse(result.quote) };
  }

  /**
   * `GET /quotes/:id` — fetch a persisted quote. Returns 404 when
   * the id lives outside the caller's tenant scope so cross-tenant
   * existence never leaks.
   */
  @Get(':id')
  @RequirePermission('shipment.quote.create')
  @ApiParam({ name: 'id', format: 'uuid' })
  async findById(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: QuoteResponse }> {
    const quote = await this.service.findByIdOrThrow(
      id,
      this.principalOf(user),
    );
    return { data: toQuoteResponse(quote) };
  }
}

function toQuoteResponse(quote: Quote): QuoteResponse {
  return {
    id: quote.id,
    accountId: quote.accountId,
    userId: quote.userId,
    status: quote.status,
    declaredValue: quote.declaredValue.toJSON(),
    createdAt: quote.createdAt.toISOString(),
    expiresAt: quote.expiresAt.toISOString(),
    options: quote.options.map(toOptionResponse),
  };
}

function toOptionResponse(option: QuoteOption): QuoteOptionResponse {
  return {
    id: option.id,
    carrierCode: option.carrierCode,
    serviceCode: option.serviceCode,
    serviceName: option.serviceName,
    baseRate: option.baseRate.toJSON(),
    margin: option.margin.toJSON(),
    finalPrice: option.finalPrice.toJSON(),
    effectiveRateBasis: option.effectiveRateBasis,
    estimatedTransitDays: {
      min: option.estimatedTransitDaysMin,
      max: option.estimatedTransitDaysMax,
    },
    meta: option.meta,
  };
}
