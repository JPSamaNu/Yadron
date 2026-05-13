/**
 * Unit tests for {@link EligibilityService} (task 20.1).
 *
 * Requirement refs:
 *   - 8.1 — an invalid lane returns an empty eligible set.
 *   - 7.1 / 7.2 — the registry is the source of truth for "is
 *     the adapter loaded right now". Catalog rows without a
 *     loaded adapter are skipped.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import {
  type CarrierCatalogEntry,
  CarrierCapability,
  CarrierRegistry,
  type ICarrierAdapter,
} from '../../../carriers';

import { EligibilityService } from '../../services/eligibility.service';

function catalogEntry(args: {
  id: string;
  carrierCode: string;
  countryCodes: readonly string[];
  active?: boolean;
}): CarrierCatalogEntry {
  return {
    id: args.id,
    carrierCode: args.carrierCode,
    displayName: args.carrierCode,
    countryCodes: args.countryCodes,
    capabilities: ['QUOTE', 'PURCHASE_LABEL'],
    active: args.active ?? true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function stubAdapter(
  carrierCode: string,
  capabilities: readonly CarrierCapability[] = [
    CarrierCapability.QUOTE,
    CarrierCapability.PURCHASE_LABEL,
  ],
): ICarrierAdapter {
  return {
    carrierCode,
    capabilities,
    quote: async () => [],
    purchaseLabel: async () => {
      throw new Error('unused');
    },
    cancelLabel: async () => {
      // no-op
    },
    fetchTracking: async () => [],
    parseWebhook: async () => [],
  };
}

class FakeCatalogService {
  rows: CarrierCatalogEntry[] = [];
  findEligible = async (fromCountry: string, toCountry: string) =>
    this.rows.filter(
      (r) =>
        r.active &&
        r.countryCodes.includes(fromCountry) &&
        r.countryCodes.includes(toCountry),
    );
}

describe('EligibilityService', () => {
  let catalog: FakeCatalogService;
  let registry: CarrierRegistry;
  let service: EligibilityService;

  beforeEach(() => {
    catalog = new FakeCatalogService();
    registry = new CarrierRegistry([]);
    registry.onModuleInit();
    // `EligibilityService` constructor expects
    // `CarrierCatalogService`; the fake is structurally compatible
    // for the one method the service calls (`findEligible`).
    service = new EligibilityService(
      catalog as unknown as ConstructorParameters<typeof EligibilityService>[0],
      registry,
    );
  });

  it('returns catalog rows whose adapter is registered and advertises QUOTE', async () => {
    catalog.rows.push(
      catalogEntry({
        id: '11111111-1111-4111-8111-111111111111',
        carrierCode: 'yadron-internal',
        countryCodes: ['MX'],
      }),
    );
    registry.register(stubAdapter('yadron-internal'));

    const eligible = await service.findEligibleCarriers('MX', 'MX');
    expect(eligible).toHaveLength(1);
    expect(eligible[0]?.catalog.carrierCode).toBe('yadron-internal');
    expect(eligible[0]?.adapter.carrierCode).toBe('yadron-internal');
  });

  it('returns an empty set when no catalog row covers the lane (requirement 8.1)', async () => {
    catalog.rows.push(
      catalogEntry({
        id: '22222222-2222-4222-8222-222222222222',
        carrierCode: 'mx-only',
        countryCodes: ['MX'],
      }),
    );
    registry.register(stubAdapter('mx-only'));

    const eligible = await service.findEligibleCarriers('MX', 'US');
    expect(eligible).toEqual([]);
  });

  it('skips catalog rows whose adapter is not registered (carrier loaded but inactive)', async () => {
    catalog.rows.push(
      catalogEntry({
        id: '33333333-3333-4333-8333-333333333333',
        carrierCode: 'not-loaded',
        countryCodes: ['MX'],
      }),
      catalogEntry({
        id: '44444444-4444-4444-8444-444444444444',
        carrierCode: 'loaded',
        countryCodes: ['MX'],
      }),
    );
    registry.register(stubAdapter('loaded'));

    const eligible = await service.findEligibleCarriers('MX', 'MX');
    expect(eligible.map((e) => e.catalog.carrierCode)).toEqual(['loaded']);
  });

  it('skips adapters that do not advertise the QUOTE capability', async () => {
    catalog.rows.push(
      catalogEntry({
        id: '55555555-5555-4555-8555-555555555555',
        carrierCode: 'track-only',
        countryCodes: ['MX'],
      }),
    );
    registry.register(stubAdapter('track-only', [CarrierCapability.TRACK]));

    const eligible = await service.findEligibleCarriers('MX', 'MX');
    expect(eligible).toEqual([]);
  });

  it('upper-cases the country codes before the lookup', async () => {
    catalog.rows.push(
      catalogEntry({
        id: '66666666-6666-4666-8666-666666666666',
        carrierCode: 'mixed-case',
        countryCodes: ['MX'],
      }),
    );
    registry.register(stubAdapter('mixed-case'));

    const eligible = await service.findEligibleCarriers('mx', 'mx');
    expect(eligible.map((e) => e.catalog.carrierCode)).toEqual(['mixed-case']);
  });

  it('skips catalog rows flagged inactive', async () => {
    catalog.rows.push(
      catalogEntry({
        id: '77777777-7777-4777-8777-777777777777',
        carrierCode: 'disabled',
        countryCodes: ['MX'],
        active: false,
      }),
    );
    registry.register(stubAdapter('disabled'));

    const eligible = await service.findEligibleCarriers('MX', 'MX');
    expect(eligible).toEqual([]);
  });
});
