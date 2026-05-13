/**
 * `AddressesController` — HTTP surface for the per-account address
 * book (task 17.1).
 *
 * Design refs:
 *   - §1.9 — every handler carries `@RequirePermission` so the
 *     global guard enforces authorization before the service is
 *     reached.
 *   - §3.2 — `addresses` module public API: list / get / create /
 *     update / delete / set-default.
 *   - §4.2 — controllers are thin: validate, delegate, respond.
 *
 * Requirement refs:
 *   - 6.1 — per-account named addresses.
 *   - 6.2 / 6.3 — `CreateAddressOutput` returns the postal-code
 *     expansion so the UI can warn about `needsManualReview`.
 *   - 6.4 — every persisted row carries the minimum shape required
 *     by `ICarrierAdapter.QuoteInput`.
 *   - 5.8 / 5.9 — list / get reads are tenant-scoped via the
 *     resolved `DataScope`; cross-tenant reads return no rows.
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
  type DataScopedPrincipal,
  type UserContext,
} from '../../permissions';

import type {
  Address,
  CreateAddressOutput,
} from '../domain/address-types';
import { CreateAddressDto } from '../dto/create-address.dto';
import { UpdateAddressDto } from '../dto/update-address.dto';
import { AddressService } from '../services/address.service';

@ApiTags('addresses')
@Controller('addresses')
export class AddressesController {
  constructor(private readonly service: AddressService) {}

  /**
   * Build the repository-layer principal from the authenticated
   * `UserContext`. Extracted so every handler on this controller
   * uses the same shape — in particular, `tenantRootId` falls back
   * to `accountId` until the guard starts carrying the denormalised
   * tenant root on `req.user` (tracked in the permissions module).
   */
  private principalOf(user: UserContext): DataScopedPrincipal {
    return {
      userId: user.userId,
      accountId: user.accountId,
      tenantRootId: user.accountId,
      dataScope: user.dataScope ?? 'ACCOUNT',
    };
  }

  /**
   * `GET /addresses` — list every address the caller can see.
   * Tenant scoping is applied at the repository layer from the
   * caller's resolved `DataScope`.
   */
  @Get()
  @RequirePermission('address.read')
  async list(
    @CurrentUser() user: UserContext,
  ): Promise<{ data: readonly Address[] }> {
    const data = await this.service.list(this.principalOf(user));
    return { data };
  }

  /**
   * `GET /addresses/:id` — fetch a single address by id. Returns
   * 404 when the id lives outside the caller's tenant scope so
   * cross-tenant existence never leaks.
   */
  @Get(':id')
  @RequirePermission('address.read')
  @ApiParam({ name: 'id', format: 'uuid' })
  async findById(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: Address }> {
    const data = await this.service.findByIdOrThrow(
      id,
      this.principalOf(user),
    );
    return { data };
  }

  /**
   * `POST /addresses` — create a new address for the caller's
   * account. Returns the persisted row plus the postal-code
   * expansion so the UI can warn about `needsManualReview`
   * (requirement 6.3).
   */
  @Post()
  @RequirePermission('address.create')
  @ApiOperation({
    summary: 'Create an address',
    description:
      'Runs MX postal-code expansion, attempts geocoding, and flips any existing default when isDefault is set.',
  })
  async create(
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: CreateAddressOutput }> {
    const input = CreateAddressDto.parse(body);
    const data = await this.service.create({
      accountId: user.accountId,
      name: input.name,
      recipientName: input.recipientName,
      companyName: input.companyName ?? null,
      phone: input.phone,
      email: input.email ?? null,
      street: input.street,
      numExt: input.numExt,
      numInt: input.numInt ?? null,
      ...(input.colonia !== undefined ? { colonia: input.colonia } : {}),
      ...(input.municipality !== undefined
        ? { municipality: input.municipality }
        : {}),
      ...(input.state !== undefined ? { state: input.state } : {}),
      postalCode: input.postalCode,
      countryCode: input.countryCode,
      notes: input.notes ?? null,
      ...(input.isDefault !== undefined
        ? { isDefault: input.isDefault }
        : {}),
      actorUserId: user.userId,
    });
    return { data };
  }

  /**
   * `PATCH /addresses/:id` — partial update. Re-runs postal-code
   * expansion when the code / country changes; re-geocodes when
   * any location-bearing field moves.
   */
  @Patch(':id')
  @RequirePermission('address.update')
  @ApiParam({ name: 'id', format: 'uuid' })
  async update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: CreateAddressOutput }> {
    const patch = UpdateAddressDto.parse(body);
    const data = await this.service.update(
      id,
      { ...patch, actorUserId: user.userId },
      this.principalOf(user),
    );
    return { data };
  }

  /**
   * `POST /addresses/:id/default` — mark this address as the
   * account's default; flips any previous default to `false` in
   * the same transaction. Idempotent when the address is already
   * the default.
   */
  @Post(':id/default')
  @RequirePermission('address.update')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Mark an address as the account default',
  })
  async setDefault(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: Address }> {
    const data = await this.service.setDefault(
      id,
      this.principalOf(user),
      user.userId,
    );
    return { data };
  }

  /**
   * `DELETE /addresses/:id` — remove an address. Hard delete: the
   * row is user-managed reference data and historical shipments /
   * quotes snapshot their `to`/`from` at purchase time, so they
   * are unaffected by a later deletion.
   */
  @Delete(':id')
  @RequirePermission('address.delete')
  @HttpCode(204)
  @ApiParam({ name: 'id', format: 'uuid' })
  async remove(
    @Param('id', new ParseUUIDPipe()) id: string,
    @CurrentUser() user: UserContext,
  ): Promise<void> {
    await this.service.delete(id, this.principalOf(user), user.userId);
  }
}
