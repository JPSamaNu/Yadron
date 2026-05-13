/**
 * Public barrel for the `src/modules/addresses` module
 * (tasks 17.1 – 17.3).
 *
 * Design refs:
 *   - §3.2 — documented public surface: `AddressService`,
 *     `PostalCodeService`, their supporting repositories, domain
 *     types, typed errors, the `IGeocoder` port, and the HTTP
 *     controllers.
 *   - §1.8 / §5 — the `boundaries/no-private` ESLint rule forbids
 *     imports that reach inside a module's folder structure; every
 *     consumer imports from this barrel.
 *
 * Requirement refs: 29.2 (module boundaries), 29.8 / 29.9
 * (`CONTRACT.md` + `README.md` live alongside the barrel).
 */

export { AddressesModule } from './addresses.module';

// ---- services (orchestration) ---------------------------------------------

export { AddressService } from './services/address.service';
export { PostalCodeService } from './services/postal-code.service';

// ---- repositories (read surfaces other modules may reuse) -----------------

export { AddressRepository } from './repositories/address.repository';
export type {
  InsertAddressInput,
  UpdateAddressRow,
} from './repositories/address.repository';
export { PostalCodeRepository } from './repositories/postal-code.repository';
export type { PostalCodeRow } from './repositories/postal-code.repository';

// ---- domain value types ---------------------------------------------------

export type {
  Address,
  CreateAddressInput,
  CreateAddressOutput,
  PostalCodeExpansion,
  UpdateAddressInput,
} from './domain/address-types';

// ---- geocoder port + Phase 1 stub adapter ---------------------------------

export {
  GEOCODER,
  type GeocodeInput,
  type GeocodeResult,
  type IGeocoder,
} from './domain/geocoder.port';

export { StubGeocoder } from './adapters/stub-geocoder';

// ---- typed errors ---------------------------------------------------------

export {
  AddressNameConflictError,
  AddressNotFoundError,
} from './domain/errors';

// ---- DTO schemas + classes ------------------------------------------------

export {
  CreateAddressDto,
  CreateAddressSchema,
  type CreateAddressDtoInput,
} from './dto/create-address.dto';

export {
  UpdateAddressDto,
  UpdateAddressSchema,
  type UpdateAddressDtoInput,
} from './dto/update-address.dto';

// ---- controllers (Nest instantiates them; exported for tests) -------------

export { AddressesController } from './controllers/addresses.controller';
export { PostalCodeController } from './controllers/postal-code.controller';
