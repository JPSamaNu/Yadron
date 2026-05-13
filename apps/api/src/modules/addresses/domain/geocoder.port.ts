/**
 * `IGeocoder` port (task 17.3).
 *
 * Design refs:
 *   - §3.3 — hexagonal-style port so Phase 1 can ship a stub
 *     (`StubGeocoder`) and Phase 3 can swap in a real provider
 *     (Google / Mapbox) without touching any call site.
 *   - §1.8 — cross-subgraph access goes through explicit ports.
 *
 * Requirement refs:
 *   - 6.5 — WHERE the platform is configured with a geocoding
 *     provider, the address service SHALL attach latitude/longitude
 *     to each persisted address. Phase 1 returns `null`; Phase 3
 *     swaps in a real provider.
 *
 * The port is intentionally narrow: only the fields a real
 * geocoder needs to resolve a Mexican street address. Adding new
 * optional fields in Phase 3 does not break existing callers.
 */

/**
 * Input to {@link IGeocoder.geocode}. Every field is optional
 * except `postalCode` + `countryCode` — the provider can run a
 * postal-code-only lookup and return the municipality centroid if
 * street-level data is missing.
 */
export interface GeocodeInput {
  readonly countryCode: string;
  readonly postalCode: string;
  readonly street?: string | undefined;
  readonly numExt?: string | undefined;
  readonly colonia?: string | undefined;
  readonly municipality?: string | undefined;
  readonly state?: string | undefined;
}

/**
 * Output of a successful geocode call. `latitude` / `longitude` are
 * strings (not numbers) so the value flows through Prisma's
 * `Decimal` column without round-trip precision loss.
 */
export interface GeocodeResult {
  readonly latitude: string;
  readonly longitude: string;
}

/**
 * Geocoding port. Implementations return `null` when the provider
 * could not resolve the address (Phase 1's `StubGeocoder` always
 * returns `null` — the table columns stay NULL until Phase 3).
 */
export interface IGeocoder {
  geocode(input: GeocodeInput): Promise<GeocodeResult | null>;
}

/**
 * Nest DI token for the `IGeocoder` port. Modules bind it to the
 * concrete adapter in their `providers` array; callers inject via
 * `@Inject(GEOCODER)`.
 */
export const GEOCODER = Symbol('IGeocoder');
