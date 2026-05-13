/**
 * Unit tests for {@link YadronInternalAdapter} (task 18.8).
 *
 * Requirement refs:
 *   - 7.3 — manual adapters conform to the uniform `ICarrierAdapter`
 *     surface.
 *   - 7.4 — MVP ships a `yadron-internal` manual adapter that
 *     quotes via a local rate card and enqueues labelling intent.
 *   - 15.1 / 15.2 — rate-row lookup reads the active card.
 *
 * Drives in-memory fakes for the three repository collaborators +
 * the `IManualLabelQueue` port. No DB, no Nest container.
 */

import { beforeEach, describe, expect, it } from 'vitest';

import { Money } from '../../../../core/money/money';

import type {
  CarrierCatalogEntry,
  CarrierRateCardRow,
  CarrierRateRowEntry,
  RateRowLookupFilter,
} from '../../domain/carrier-catalog-types';
import {
  CarrierError,
  CarrierServiceUnavailableError,
} from '../../domain/errors';
import type { ManualLabelRequest, NormalizedAddress } from '../../domain/types';
import { CarrierCapability } from '../../domain/types';
import type { IManualLabelQueue } from '../../adapters/manual-label-queue.port';
import { YadronInternalAdapter } from '../../adapters/yadron-internal-adapter';
import type { CarrierCatalogRepository } from '../../repositories/carrier-catalog.repository';
import type { CarrierRateCardRepository } from '../../repositories/carrier-rate-card.repository';
import type { CarrierRateRowRepository } from '../../repositories/carrier-rate-row.repository';

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

const CATALOG_ROW: CarrierCatalogEntry = {
  id: '00000000-0000-0000-0000-0000000000ca',
  carrierCode: 'yadron-internal',
  displayName: 'Yadron Interno',
  countryCodes: ['MX'],
  capabilities: ['QUOTE', 'PURCHASE_LABEL'],
  active: true,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
};

const CARD_ROW: CarrierRateCardRow = {
  id: '00000000-0000-0000-0000-0000000000c1',
  carrierCatalogId: CATALOG_ROW.id,
  name: '2026 MX estándar',
  currency: 'MXN',
  validFrom: new Date('2026-01-01T00:00:00Z'),
  validTo: null,
  active: true,
  createdAt: new Date('2026-01-01T00:00:00Z'),
};

function rateRow(
  partial: Partial<CarrierRateRowEntry> & {
    fromZone: string;
    toZone: string;
    weightMin: string;
    weightMax: string;
    price: string;
  },
): CarrierRateRowEntry {
  return {
    id: partial.id ?? '00000000-0000-0000-0000-0000000000rr',
    rateCardId: CARD_ROW.id,
    fromCountry: partial.fromCountry ?? 'MX',
    toCountry: partial.toCountry ?? 'MX',
    fromZone: partial.fromZone,
    toZone: partial.toZone,
    weightMin: partial.weightMin,
    weightMax: partial.weightMax,
    price: partial.price,
    minCharge: partial.minCharge ?? null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
  };
}

class FakeCatalogRepo implements Pick<CarrierCatalogRepository, 'findByCode'> {
  constructor(private readonly row: CarrierCatalogEntry | null) {}
  async findByCode(): Promise<CarrierCatalogEntry | null> {
    return this.row;
  }
}

class FakeCardRepo implements Pick<CarrierRateCardRepository, 'findActiveAt'> {
  constructor(private readonly row: CarrierRateCardRow | null) {}
  async findActiveAt(): Promise<CarrierRateCardRow | null> {
    return this.row;
  }
}

class FakeRowRepo implements Pick<CarrierRateRowRepository, 'findMatching'> {
  constructor(private readonly rows: readonly CarrierRateRowEntry[]) {}
  async findMatching(
    filter: RateRowLookupFilter,
  ): Promise<CarrierRateRowEntry | null> {
    for (const row of this.rows) {
      if (row.rateCardId !== filter.rateCardId) continue;
      if (row.fromCountry !== filter.fromCountry) continue;
      if (row.fromZone !== filter.fromZone) continue;
      if (row.toCountry !== filter.toCountry) continue;
      if (row.toZone !== filter.toZone) continue;
      const min = Number(row.weightMin);
      const max = Number(row.weightMax);
      if (filter.weightKg < min || filter.weightKg > max) continue;
      return row;
    }
    return null;
  }
}

class FakeQueue implements IManualLabelQueue {
  public readonly enqueued: ManualLabelRequest[] = [];
  async enqueue(req: ManualLabelRequest): Promise<void> {
    this.enqueued.push(req);
  }
}

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------

async function buildAdapter(params: {
  catalog?: CarrierCatalogEntry | null;
  card?: CarrierRateCardRow | null;
  rows?: readonly CarrierRateRowEntry[];
}): Promise<{ adapter: YadronInternalAdapter; queue: FakeQueue }> {
  const queue = new FakeQueue();
  const rowRepo = new FakeRowRepo(
    params.rows ?? [],
  ) as unknown as CarrierRateRowRepository;
  const catalogRepo = new FakeCatalogRepo(
    params.catalog === undefined ? CATALOG_ROW : params.catalog,
  ) as unknown as CarrierCatalogRepository;
  const cardRepo = new FakeCardRepo(
    params.card === undefined ? CARD_ROW : params.card,
  ) as unknown as CarrierRateCardRepository;

  const adapter = new YadronInternalAdapter(
    rowRepo,
    queue,
    catalogRepo,
    cardRepo,
  );
  await adapter.onModuleInit();
  return { adapter, queue };
}

function address(partial: Partial<NormalizedAddress> = {}): NormalizedAddress {
  return {
    countryCode: partial.countryCode ?? 'MX',
    postalCode: partial.postalCode ?? '11550',
    state: partial.state ?? 'CDMX',
    municipality: partial.municipality ?? 'Miguel Hidalgo',
    ...(partial.colonia !== undefined ? { colonia: partial.colonia } : {}),
    ...(partial.street !== undefined ? { street: partial.street } : {}),
    ...(partial.numExt !== undefined ? { numExt: partial.numExt } : {}),
    ...(partial.recipientName !== undefined
      ? { recipientName: partial.recipientName }
      : {}),
    ...(partial.phone !== undefined ? { phone: partial.phone } : {}),
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('YadronInternalAdapter — metadata', () => {
  it('exposes the canonical carrier code + manual capabilities', async () => {
    const { adapter } = await buildAdapter({});
    expect(adapter.carrierCode).toBe('yadron-internal');
    expect(adapter.currency).toBe('MXN');
    expect(adapter.capabilities).toEqual([
      CarrierCapability.QUOTE,
      CarrierCapability.PURCHASE_LABEL,
    ]);
  });

  it('binds the active rate card on onModuleInit', async () => {
    const { adapter } = await buildAdapter({});
    expect(adapter.rateCardId).toBe(CARD_ROW.id);
  });

  it('stays inert when the catalog row is missing', async () => {
    const { adapter } = await buildAdapter({ catalog: null });
    expect(adapter.rateCardId).toBe('');
  });

  it('stays inert when no active card covers the current moment', async () => {
    const { adapter } = await buildAdapter({ card: null });
    expect(adapter.rateCardId).toBe('');
  });
});

describe('YadronInternalAdapter — quote()', () => {
  it('returns a single quote option when a rate row matches the lane + weight', async () => {
    const { adapter } = await buildAdapter({
      rows: [
        rateRow({
          fromZone: 'CDMX',
          toZone: 'CDMX',
          weightMin: '0.101',
          weightMax: '1.000',
          price: '95.00',
          minCharge: '100.00',
        }),
      ],
    });

    const quotes = await adapter.quote({
      from: address({ state: 'CDMX' }),
      to: address({ state: 'CDMX' }),
      packages: [{ weightKg: 0.8 }],
      declaredValue: Money.of(10000n, 'MXN'),
    });

    expect(quotes).toHaveLength(1);
    const [q] = quotes;
    expect(q?.serviceCode).toBe('default');
    expect(q?.cost.currency).toBe('MXN');
    // price 95.00 < minCharge 100.00 → floor applies.
    expect(q?.cost.toJSON().amount).toBe('100.00');
    expect(q?.estimatedTransitDays).toEqual({ min: 2, max: 5 });
    expect(q?.meta['fromZone']).toBe('CDMX');
    expect(q?.meta['toZone']).toBe('CDMX');
  });

  it('returns the raw price when min charge does not apply', async () => {
    const { adapter } = await buildAdapter({
      rows: [
        rateRow({
          fromZone: 'CDMX',
          toZone: 'JAL',
          weightMin: '1.001',
          weightMax: '5.000',
          price: '220.00',
          minCharge: '140.00',
        }),
      ],
    });

    const [q] = await adapter.quote({
      from: address({ state: 'CDMX' }),
      to: address({ state: 'JAL' }),
      packages: [{ weightKg: 3.0 }],
      declaredValue: Money.of(50000n, 'MXN'),
    });

    expect(q?.cost.toJSON().amount).toBe('220.00');
  });

  it('sums package weights when multiple packages are declared', async () => {
    const { adapter } = await buildAdapter({
      rows: [
        rateRow({
          fromZone: 'CDMX',
          toZone: 'CDMX',
          weightMin: '1.001',
          weightMax: '5.000',
          price: '145.00',
        }),
      ],
    });

    const quotes = await adapter.quote({
      from: address({ state: 'CDMX' }),
      to: address({ state: 'CDMX' }),
      packages: [{ weightKg: 2.0 }, { weightKg: 1.5 }],
      declaredValue: Money.of(0n, 'MXN'),
    });
    // 2 + 1.5 = 3.5 kg lands inside the 5kg bracket.
    expect(quotes).toHaveLength(1);
  });

  it('returns an empty array when no rate row matches the lane', async () => {
    const { adapter } = await buildAdapter({
      rows: [
        rateRow({
          fromZone: 'CDMX',
          toZone: 'CDMX',
          weightMin: '0.101',
          weightMax: '1.000',
          price: '95.00',
        }),
      ],
    });

    const quotes = await adapter.quote({
      from: address({ state: 'NL' }),
      to: address({ state: 'CDMX' }),
      packages: [{ weightKg: 0.5 }],
      declaredValue: Money.of(0n, 'MXN'),
    });
    expect(quotes).toEqual([]);
  });

  it('returns an empty array when no rate row covers the weight', async () => {
    const { adapter } = await buildAdapter({
      rows: [
        rateRow({
          fromZone: 'CDMX',
          toZone: 'CDMX',
          weightMin: '0.000',
          weightMax: '1.000',
          price: '95.00',
        }),
      ],
    });

    const quotes = await adapter.quote({
      from: address({ state: 'CDMX' }),
      to: address({ state: 'CDMX' }),
      packages: [{ weightKg: 30 }],
      declaredValue: Money.of(0n, 'MXN'),
    });
    expect(quotes).toEqual([]);
  });

  it('refuses non-positive total weights without hitting the repository', async () => {
    const { adapter } = await buildAdapter({
      rows: [
        rateRow({
          fromZone: 'CDMX',
          toZone: 'CDMX',
          weightMin: '0.000',
          weightMax: '25.000',
          price: '95.00',
        }),
      ],
    });

    const quotes = await adapter.quote({
      from: address({ state: 'CDMX' }),
      to: address({ state: 'CDMX' }),
      packages: [{ weightKg: 0 }],
      declaredValue: Money.of(0n, 'MXN'),
    });
    expect(quotes).toEqual([]);
  });
});

describe('YadronInternalAdapter — purchaseLabel()', () => {
  it('enqueues a manual label request and returns a MANUAL-<id> placeholder', async () => {
    const { adapter, queue } = await buildAdapter({});

    const label = await adapter.purchaseLabel({
      shipmentId: 'shipment-001',
      serviceCode: 'default',
      from: address({ state: 'CDMX' }),
      to: address({ state: 'CDMX' }),
      packages: [{ weightKg: 0.5 }],
      declaredValue: Money.of(10000n, 'MXN'),
      quotedCost: Money.of(10000n, 'MXN'),
    });

    expect(label.trackingNumber).toBe('MANUAL-shipment-001');
    expect(label.carrierReference).toBe('PENDING-shipment-001');
    expect(label.labelFormat).toBe('PDF');
    expect(label.labelBytes.length).toBeGreaterThan(0);
    expect(label.actualCost.equals(Money.of(10000n, 'MXN'))).toBe(true);

    expect(queue.enqueued).toHaveLength(1);
    const [req] = queue.enqueued;
    expect(req?.shipmentId).toBe('shipment-001');
    expect(req?.carrierCode).toBe('yadron-internal');
    expect(req?.serviceCode).toBe('default');
  });

  it('refuses a quotedCost denominated in a foreign currency', async () => {
    const { adapter, queue } = await buildAdapter({});

    await expect(
      adapter.purchaseLabel({
        shipmentId: 'shipment-002',
        serviceCode: 'default',
        from: address({ state: 'CDMX' }),
        to: address({ state: 'CDMX' }),
        packages: [{ weightKg: 1 }],
        declaredValue: Money.of(10000n, 'USD'),
        quotedCost: Money.of(10000n, 'USD'),
      }),
    ).rejects.toBeInstanceOf(CarrierError);

    expect(queue.enqueued).toEqual([]);
  });
});

describe('YadronInternalAdapter — unsupported capabilities', () => {
  it('cancelLabel surfaces CarrierServiceUnavailableError (manual path)', async () => {
    const { adapter } = await buildAdapter({});

    await expect(adapter.cancelLabel('MANUAL-shipment-001')).rejects.toBeInstanceOf(
      CarrierServiceUnavailableError,
    );
  });

  it('fetchTracking returns an empty stream', async () => {
    const { adapter } = await buildAdapter({});
    await expect(adapter.fetchTracking('MANUAL-shipment-001')).resolves.toEqual(
      [],
    );
  });

  it('parseWebhook returns an empty stream', async () => {
    const { adapter } = await buildAdapter({});
    await expect(adapter.parseWebhook({}, {})).resolves.toEqual([]);
  });
});
