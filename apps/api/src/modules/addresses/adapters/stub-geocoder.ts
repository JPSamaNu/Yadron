/**
 * `StubGeocoder` — Phase 1 placeholder adapter for the
 * {@link IGeocoder} port (task 17.3).
 *
 * Design refs:
 *   - §3.3 — Phase 1 ships a no-op geocoder so addresses persist
 *     without `latitude` / `longitude`; Phase 3 swaps in a real
 *     provider (Google / Mapbox) through the same port.
 *
 * Requirement refs:
 *   - 6.5 — WHERE the platform is configured with a geocoding
 *     provider, the service attaches lat/lng. The stub always
 *     returns `null` so every address lands with NULL coordinates
 *     in Phase 1.
 *
 * The class is a `@Injectable` so the module can provide it via
 * the `GEOCODER` DI token; tests can swap it for an inline `vi.fn`
 * that returns a fixed {@link GeocodeResult} without touching the
 * production wiring.
 */

import { Injectable } from '@nestjs/common';

import type {
  GeocodeInput,
  GeocodeResult,
  IGeocoder,
} from '../domain/geocoder.port';

@Injectable()
export class StubGeocoder implements IGeocoder {
  /**
   * Always returns `null` — Phase 1 intentionally has no lat/lng
   * data. The `_input` parameter is accepted to match the port
   * signature but is not used; a real provider would read every
   * field to build the provider-specific query.
   */
  async geocode(_input: GeocodeInput): Promise<GeocodeResult | null> {
    return null;
  }
}
