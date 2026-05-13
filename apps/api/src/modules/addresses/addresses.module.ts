/**
 * `AddressesModule` — wires the address book + postal-code cache
 * + geocoder-port bindings into the Nest DI graph (tasks 17.1 –
 * 17.3).
 *
 * Design refs:
 *   - §3.2 — the `addresses` module public API: per-account CRUD,
 *     `GET /postal-codes/:code` for MX expansion, geocoder port.
 *   - §3.3 — hexagonal-style `IGeocoder` port; Phase 1 binds the
 *     no-op `StubGeocoder`, Phase 3 swaps a real provider.
 *   - §4.2 — module layout (`src/modules/addresses/`).
 *
 * Dependencies:
 *   - `PrismaModule` (global) — the `$transaction` runner used by
 *     `AddressService`.
 *   - `AuditModule` (global) — audit writes for every mutation.
 *
 * `ConfigModule` is global and therefore not re-imported.
 */

import { Module } from '@nestjs/common';

import { AddressesController } from './controllers/addresses.controller';
import { PostalCodeController } from './controllers/postal-code.controller';
import { StubGeocoder } from './adapters/stub-geocoder';
import { GEOCODER } from './domain/geocoder.port';
import { AddressRepository } from './repositories/address.repository';
import { PostalCodeRepository } from './repositories/postal-code.repository';
import { AddressService } from './services/address.service';
import { PostalCodeService } from './services/postal-code.service';

@Module({
  controllers: [AddressesController, PostalCodeController],
  providers: [
    AddressRepository,
    PostalCodeRepository,
    AddressService,
    PostalCodeService,
    // Phase 1 stub binding — swap `StubGeocoder` for the real
    // provider adapter in Phase 3 without touching call sites.
    { provide: GEOCODER, useClass: StubGeocoder },
  ],
  exports: [
    AddressService,
    PostalCodeService,
    AddressRepository,
    PostalCodeRepository,
  ],
})
export class AddressesModule {}
