/**
 * Unit tests for {@link AddressService} (task 17.1).
 *
 * Requirement refs:
 *   - 6.1 — per-account uniqueness of `name`;
 *   - 6.2 — postal-code expansion auto-populates municipality +
 *     state when the caller leaves them blank;
 *   - 6.3 — unknown codes surface `needsManualReview: true`;
 *   - 6.4 — every persisted row carries the minimum shape
 *     required by `ICarrierAdapter.QuoteInput`;
 *   - 6.5 — geocoder port binds the stub in Phase 1 (always
 *     returns `null`); the service happily accepts non-null
 *     results from a future provider.
 *
 * Drives in-memory fakes for every collaborator the service talks
 * to (repository, postal-code service, audit, geocoder). No live
 * database.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuditLoggerService } from '../../../../audit/audit-logger.service';
import type { PrismaService } from '../../../../infra/prisma/prisma.service';
import type { DataScopedPrincipal } from '../../../permissions/repositories/tenant-scoped.repository';

import type {
  Address,
  PostalCodeExpansion,
} from '../../domain/address-types';
import {
  AddressNameConflictError,
  AddressNotFoundError,
} from '../../domain/errors';
import type {
  GeocodeInput,
  GeocodeResult,
  IGeocoder,
} from '../../domain/geocoder.port';
import type {
  AddressRepository,
  InsertAddressInput,
  UpdateAddressRow,
} from '../../repositories/address.repository';
import { AddressService } from '../../services/address.service';
import type { PostalCodeService } from '../../services/postal-code.service';

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

const ACCOUNT_A = '11111111-1111-1111-1111-111111111111';
const ACCOUNT_B = '22222222-2222-2222-2222-222222222222';
const ACTOR = '33333333-3333-3333-3333-333333333333';

const PRINCIPAL_A: DataScopedPrincipal = {
  userId: ACTOR,
  accountId: ACCOUNT_A,
  tenantRootId: ACCOUNT_A,
  dataScope: 'ACCOUNT',
};

class FakeAddressRepo {
  readonly rows = new Map<string, Address>();
  private seq = 0;

  async list(
    principal: DataScopedPrincipal,
  ): Promise<readonly Address[]> {
    const matching: Address[] = [];
    for (const r of this.rows.values()) {
      if (
        principal.dataScope === 'GLOBAL' ||
        r.accountId === principal.accountId
      ) {
        matching.push({ ...r });
      }
    }
    matching.sort(
      (a, b) =>
        Number(b.isDefault) - Number(a.isDefault) ||
        a.name.localeCompare(b.name),
    );
    return matching;
  }

  async findById(
    id: string,
    principal: DataScopedPrincipal,
  ): Promise<Address | null> {
    const row = this.rows.get(id);
    if (row === undefined) return null;
    if (
      principal.dataScope !== 'GLOBAL' &&
      row.accountId !== principal.accountId
    ) {
      return null;
    }
    return { ...row };
  }

  async findByAccount(accountId: string): Promise<readonly Address[]> {
    return [...this.rows.values()]
      .filter((r) => r.accountId === accountId)
      .map((r) => ({ ...r }));
  }

  async findByAccountAndName(
    accountId: string,
    name: string,
  ): Promise<Address | null> {
    for (const r of this.rows.values()) {
      if (r.accountId === accountId && r.name === name) return { ...r };
    }
    return null;
  }

  async create(input: InsertAddressInput): Promise<Address> {
    this.seq += 1;
    const id = `addr-${this.seq}`;
    const now = new Date('2026-05-14T00:00:00Z');
    const row: Address = {
      id,
      accountId: input.accountId,
      name: input.name,
      recipientName: input.recipientName,
      companyName: input.companyName,
      phone: input.phone,
      email: input.email,
      street: input.street,
      numExt: input.numExt,
      numInt: input.numInt,
      colonia: input.colonia,
      municipality: input.municipality,
      state: input.state,
      postalCode: input.postalCode,
      countryCode: input.countryCode,
      notes: input.notes,
      isDefault: input.isDefault,
      latitude: input.latitude,
      longitude: input.longitude,
      createdAt: now,
      updatedAt: now,
    };
    this.rows.set(id, row);
    return { ...row };
  }

  async update(id: string, patch: UpdateAddressRow): Promise<Address> {
    const row = this.rows.get(id);
    if (row === undefined) throw new Error(`missing ${id}`);
    const updated: Address = {
      ...row,
      name: patch.name ?? row.name,
      recipientName: patch.recipientName ?? row.recipientName,
      companyName:
        patch.companyName === undefined ? row.companyName : patch.companyName,
      phone: patch.phone ?? row.phone,
      email: patch.email === undefined ? row.email : patch.email,
      street: patch.street ?? row.street,
      numExt: patch.numExt ?? row.numExt,
      numInt: patch.numInt === undefined ? row.numInt : patch.numInt,
      colonia: patch.colonia ?? row.colonia,
      municipality: patch.municipality ?? row.municipality,
      state: patch.state ?? row.state,
      postalCode: patch.postalCode ?? row.postalCode,
      countryCode: patch.countryCode ?? row.countryCode,
      notes: patch.notes === undefined ? row.notes : patch.notes,
      isDefault: patch.isDefault ?? row.isDefault,
      latitude: patch.latitude === undefined ? row.latitude : patch.latitude,
      longitude:
        patch.longitude === undefined ? row.longitude : patch.longitude,
      updatedAt: new Date('2026-05-14T01:00:00Z'),
    };
    this.rows.set(id, updated);
    return { ...updated };
  }

  async delete(id: string): Promise<void> {
    this.rows.delete(id);
  }

  async clearDefaultExcept(
    accountId: string,
    exceptId: string,
  ): Promise<void> {
    for (const [id, row] of this.rows) {
      if (
        row.accountId === accountId &&
        row.isDefault &&
        id !== exceptId
      ) {
        this.rows.set(id, { ...row, isDefault: false });
      }
    }
  }
}

class FakePostalCodeService {
  expansions = new Map<string, PostalCodeExpansion>();

  seed(code: string, country: string, expansion: PostalCodeExpansion): void {
    this.expansions.set(`${country}:${code}`, expansion);
  }

  async lookup(
    code: string,
    country: string,
  ): Promise<PostalCodeExpansion> {
    const key = `${country.toUpperCase()}:${code}`;
    return (
      this.expansions.get(key) ?? {
        colonias: [],
        municipality: null,
        state: null,
        needsManualReview: true,
      }
    );
  }
}

class FakeGeocoder implements IGeocoder {
  result: GeocodeResult | null = null;
  readonly calls: GeocodeInput[] = [];

  async geocode(input: GeocodeInput): Promise<GeocodeResult | null> {
    this.calls.push(input);
    return this.result;
  }
}

interface Fixture {
  service: AddressService;
  repo: FakeAddressRepo;
  postal: FakePostalCodeService;
  geocoder: FakeGeocoder;
  audit: { log: ReturnType<typeof vi.fn> };
}

function makeFixture(): Fixture {
  const repo = new FakeAddressRepo();
  const postal = new FakePostalCodeService();
  const geocoder = new FakeGeocoder();
  const audit = { log: vi.fn().mockResolvedValue(undefined) };

  const prisma = {
    $transaction: vi.fn(
      async (fn: (tx: unknown) => Promise<unknown>) => fn({} as unknown),
    ),
  } as unknown as PrismaService;

  const service = new AddressService(
    prisma,
    repo as unknown as AddressRepository,
    postal as unknown as PostalCodeService,
    audit as unknown as AuditLoggerService,
    geocoder,
  );

  return { service, repo, postal, geocoder, audit };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('AddressService.create', () => {
  it('auto-populates municipality + state from the postal cache when blank (requirement 6.2)', async () => {
    const fx = makeFixture();
    fx.postal.seed('11550', 'MX', {
      colonias: ['Polanco V Sección'],
      municipality: 'Miguel Hidalgo',
      state: 'CDMX',
      needsManualReview: false,
    });

    const { address, postalCodeExpansion } = await fx.service.create({
      accountId: ACCOUNT_A,
      name: 'Oficina Polanco',
      recipientName: 'Juan Pérez',
      phone: '+525512345678',
      street: 'Av. Presidente Masaryk',
      numExt: '111',
      postalCode: '11550',
      countryCode: 'MX',
    });

    expect(address.municipality).toBe('Miguel Hidalgo');
    expect(address.state).toBe('CDMX');
    expect(address.colonia).toBe('Polanco V Sección');
    expect(postalCodeExpansion.needsManualReview).toBe(false);
  });

  it('surfaces needsManualReview for an unknown postal code (requirement 6.3)', async () => {
    const fx = makeFixture();
    const { address, postalCodeExpansion } = await fx.service.create({
      accountId: ACCOUNT_A,
      name: 'Oficina Test',
      recipientName: 'Jane Doe',
      phone: '+525599999999',
      street: 'Calle 9',
      numExt: '100',
      municipality: 'Algún Lugar',
      state: 'DIF',
      postalCode: '99999',
      countryCode: 'MX',
    });

    expect(postalCodeExpansion.needsManualReview).toBe(true);
    // Caller-supplied values are kept as-is.
    expect(address.municipality).toBe('Algún Lugar');
    expect(address.state).toBe('DIF');
  });

  it('does not overwrite caller-supplied municipality / state even when the cache resolves', async () => {
    const fx = makeFixture();
    fx.postal.seed('11550', 'MX', {
      colonias: ['Polanco V Sección'],
      municipality: 'Miguel Hidalgo',
      state: 'CDMX',
      needsManualReview: false,
    });

    const { address } = await fx.service.create({
      accountId: ACCOUNT_A,
      name: 'Override',
      recipientName: 'A B',
      phone: '+525500000000',
      street: 'X',
      numExt: '1',
      municipality: 'Caller City',
      state: 'ZZ',
      postalCode: '11550',
      countryCode: 'MX',
    });

    expect(address.municipality).toBe('Caller City');
    expect(address.state).toBe('ZZ');
  });

  it('rejects duplicate (accountId, name) with AddressNameConflictError (requirement 6.1)', async () => {
    const fx = makeFixture();
    fx.postal.seed('11550', 'MX', {
      colonias: [],
      municipality: null,
      state: null,
      needsManualReview: true,
    });

    await fx.service.create({
      accountId: ACCOUNT_A,
      name: 'Bodega',
      recipientName: 'A',
      phone: '+525511111111',
      street: 'S',
      numExt: '1',
      municipality: 'M',
      state: 'S',
      postalCode: '11550',
      countryCode: 'MX',
    });

    await expect(
      fx.service.create({
        accountId: ACCOUNT_A,
        name: 'Bodega',
        recipientName: 'B',
        phone: '+525522222222',
        street: 'S',
        numExt: '2',
        municipality: 'M',
        state: 'S',
        postalCode: '11550',
        countryCode: 'MX',
      }),
    ).rejects.toBeInstanceOf(AddressNameConflictError);
  });

  it('allows the same name on a different account', async () => {
    const fx = makeFixture();
    fx.postal.seed('11550', 'MX', {
      colonias: [],
      municipality: null,
      state: null,
      needsManualReview: true,
    });

    await fx.service.create({
      accountId: ACCOUNT_A,
      name: 'Bodega',
      recipientName: 'A',
      phone: '+525511111111',
      street: 'S',
      numExt: '1',
      municipality: 'M',
      state: 'S',
      postalCode: '11550',
      countryCode: 'MX',
    });

    const onB = await fx.service.create({
      accountId: ACCOUNT_B,
      name: 'Bodega',
      recipientName: 'B',
      phone: '+525522222222',
      street: 'S',
      numExt: '2',
      municipality: 'M',
      state: 'S',
      postalCode: '11550',
      countryCode: 'MX',
    });

    expect(onB.address.accountId).toBe(ACCOUNT_B);
  });

  it('attaches geocoded coordinates when the geocoder returns a result (requirement 6.5)', async () => {
    const fx = makeFixture();
    fx.geocoder.result = { latitude: '19.432608', longitude: '-99.133209' };

    const { address } = await fx.service.create({
      accountId: ACCOUNT_A,
      name: 'Geo',
      recipientName: 'X',
      phone: '+525500000000',
      street: 'S',
      numExt: '1',
      municipality: 'M',
      state: 'S',
      postalCode: '03100',
      countryCode: 'MX',
    });

    expect(address.latitude).toBe('19.432608');
    expect(address.longitude).toBe('-99.133209');
  });

  it('leaves coordinates NULL when the Phase 1 stub returns null (requirement 6.5)', async () => {
    const fx = makeFixture();
    // stub.result stays null — matches `StubGeocoder` behaviour.

    const { address } = await fx.service.create({
      accountId: ACCOUNT_A,
      name: 'Geo',
      recipientName: 'X',
      phone: '+525500000000',
      street: 'S',
      numExt: '1',
      municipality: 'M',
      state: 'S',
      postalCode: '03100',
      countryCode: 'MX',
    });

    expect(address.latitude).toBeNull();
    expect(address.longitude).toBeNull();
  });

  it('flips any existing default when isDefault=true', async () => {
    const fx = makeFixture();
    fx.postal.seed('11550', 'MX', {
      colonias: [],
      municipality: null,
      state: null,
      needsManualReview: true,
    });

    const first = await fx.service.create({
      accountId: ACCOUNT_A,
      name: 'A',
      recipientName: 'A',
      phone: '+525511111111',
      street: 'S',
      numExt: '1',
      municipality: 'M',
      state: 'S',
      postalCode: '11550',
      countryCode: 'MX',
      isDefault: true,
    });
    expect(first.address.isDefault).toBe(true);

    await fx.service.create({
      accountId: ACCOUNT_A,
      name: 'B',
      recipientName: 'B',
      phone: '+525522222222',
      street: 'S',
      numExt: '2',
      municipality: 'M',
      state: 'S',
      postalCode: '11550',
      countryCode: 'MX',
      isDefault: true,
    });

    // The first default should now be cleared.
    const list = await fx.repo.findByAccount(ACCOUNT_A);
    const a = list.find((r) => r.name === 'A');
    const b = list.find((r) => r.name === 'B');
    expect(a?.isDefault).toBe(false);
    expect(b?.isDefault).toBe(true);
  });

  it('writes an audit.create entry', async () => {
    const fx = makeFixture();
    fx.postal.seed('11550', 'MX', {
      colonias: [],
      municipality: null,
      state: null,
      needsManualReview: true,
    });

    await fx.service.create({
      accountId: ACCOUNT_A,
      name: 'Audit',
      recipientName: 'A',
      phone: '+525511111111',
      street: 'S',
      numExt: '1',
      municipality: 'M',
      state: 'S',
      postalCode: '11550',
      countryCode: 'MX',
      actorUserId: ACTOR,
    });

    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as {
      action: string;
      actorUserId?: string;
    };
    expect(audited.action).toBe('address.create');
    expect(audited.actorUserId).toBe(ACTOR);
  });
});

describe('AddressService.findByIdOrThrow', () => {
  it('returns the row when it sits in the principal scope', async () => {
    const fx = makeFixture();
    fx.postal.seed('11550', 'MX', {
      colonias: [],
      municipality: null,
      state: null,
      needsManualReview: true,
    });
    const { address } = await fx.service.create({
      accountId: ACCOUNT_A,
      name: 'X',
      recipientName: 'A',
      phone: '+525511111111',
      street: 'S',
      numExt: '1',
      municipality: 'M',
      state: 'S',
      postalCode: '11550',
      countryCode: 'MX',
    });

    const got = await fx.service.findByIdOrThrow(address.id, PRINCIPAL_A);
    expect(got.id).toBe(address.id);
  });

  it('throws AddressNotFoundError for a cross-tenant read (requirement 5.8 / 5.9)', async () => {
    const fx = makeFixture();
    fx.postal.seed('11550', 'MX', {
      colonias: [],
      municipality: null,
      state: null,
      needsManualReview: true,
    });
    const { address } = await fx.service.create({
      accountId: ACCOUNT_B,
      name: 'Other tenant',
      recipientName: 'A',
      phone: '+525511111111',
      street: 'S',
      numExt: '1',
      municipality: 'M',
      state: 'S',
      postalCode: '11550',
      countryCode: 'MX',
    });

    await expect(
      fx.service.findByIdOrThrow(address.id, PRINCIPAL_A),
    ).rejects.toBeInstanceOf(AddressNotFoundError);
  });

  it('throws when the id does not exist', async () => {
    const fx = makeFixture();
    await expect(
      fx.service.findByIdOrThrow('missing', PRINCIPAL_A),
    ).rejects.toBeInstanceOf(AddressNotFoundError);
  });
});

describe('AddressService.update', () => {
  let fx: Fixture;
  let addressId: string;

  beforeEach(async () => {
    fx = makeFixture();
    fx.postal.seed('11550', 'MX', {
      colonias: ['Polanco V Sección'],
      municipality: 'Miguel Hidalgo',
      state: 'CDMX',
      needsManualReview: false,
    });
    const { address } = await fx.service.create({
      accountId: ACCOUNT_A,
      name: 'Original',
      recipientName: 'A',
      phone: '+525511111111',
      street: 'Old',
      numExt: '1',
      postalCode: '11550',
      countryCode: 'MX',
    });
    addressId = address.id;
  });

  it('re-runs postal expansion when postalCode changes', async () => {
    fx.postal.seed('44100', 'MX', {
      colonias: ['Americana'],
      municipality: 'Guadalajara',
      state: 'JAL',
      needsManualReview: false,
    });

    const { address, postalCodeExpansion } = await fx.service.update(
      addressId,
      { postalCode: '44100', municipality: 'Guadalajara', state: 'JAL' },
      PRINCIPAL_A,
    );

    expect(address.postalCode).toBe('44100');
    expect(postalCodeExpansion.needsManualReview).toBe(false);
    expect(postalCodeExpansion.municipality).toBe('Guadalajara');
  });

  it('rejects rename into existing name (requirement 6.1)', async () => {
    await fx.service.create({
      accountId: ACCOUNT_A,
      name: 'Taken',
      recipientName: 'B',
      phone: '+525522222222',
      street: 'S',
      numExt: '2',
      postalCode: '11550',
      countryCode: 'MX',
    });

    await expect(
      fx.service.update(addressId, { name: 'Taken' }, PRINCIPAL_A),
    ).rejects.toBeInstanceOf(AddressNameConflictError);
  });

  it('writes an audit.update entry', async () => {
    fx.audit.log.mockClear();
    await fx.service.update(
      addressId,
      { street: 'New street', actorUserId: ACTOR },
      PRINCIPAL_A,
    );
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as {
      action: string;
      actorUserId?: string;
    };
    expect(audited.action).toBe('address.update');
    expect(audited.actorUserId).toBe(ACTOR);
  });
});

describe('AddressService.delete', () => {
  it('removes the row and writes an audit.delete entry', async () => {
    const fx = makeFixture();
    fx.postal.seed('11550', 'MX', {
      colonias: [],
      municipality: null,
      state: null,
      needsManualReview: true,
    });
    const { address } = await fx.service.create({
      accountId: ACCOUNT_A,
      name: 'ToDelete',
      recipientName: 'A',
      phone: '+525511111111',
      street: 'S',
      numExt: '1',
      municipality: 'M',
      state: 'S',
      postalCode: '11550',
      countryCode: 'MX',
    });
    fx.audit.log.mockClear();

    await fx.service.delete(address.id, PRINCIPAL_A, ACTOR);

    const list = await fx.repo.findByAccount(ACCOUNT_A);
    expect(list).toHaveLength(0);
    expect(fx.audit.log).toHaveBeenCalledTimes(1);
    const audited = fx.audit.log.mock.calls[0]?.[0] as { action: string };
    expect(audited.action).toBe('address.delete');
  });

  it('refuses to delete a cross-tenant row', async () => {
    const fx = makeFixture();
    fx.postal.seed('11550', 'MX', {
      colonias: [],
      municipality: null,
      state: null,
      needsManualReview: true,
    });
    const { address } = await fx.service.create({
      accountId: ACCOUNT_B,
      name: 'Other',
      recipientName: 'A',
      phone: '+525511111111',
      street: 'S',
      numExt: '1',
      municipality: 'M',
      state: 'S',
      postalCode: '11550',
      countryCode: 'MX',
    });

    await expect(
      fx.service.delete(address.id, PRINCIPAL_A, ACTOR),
    ).rejects.toBeInstanceOf(AddressNotFoundError);
  });
});

describe('AddressService.setDefault', () => {
  it('marks the target as default and clears the previous default', async () => {
    const fx = makeFixture();
    fx.postal.seed('11550', 'MX', {
      colonias: [],
      municipality: null,
      state: null,
      needsManualReview: true,
    });
    const a = await fx.service.create({
      accountId: ACCOUNT_A,
      name: 'A',
      recipientName: 'A',
      phone: '+525511111111',
      street: 'S',
      numExt: '1',
      municipality: 'M',
      state: 'S',
      postalCode: '11550',
      countryCode: 'MX',
      isDefault: true,
    });
    const b = await fx.service.create({
      accountId: ACCOUNT_A,
      name: 'B',
      recipientName: 'B',
      phone: '+525522222222',
      street: 'S',
      numExt: '2',
      municipality: 'M',
      state: 'S',
      postalCode: '11550',
      countryCode: 'MX',
    });

    const promoted = await fx.service.setDefault(
      b.address.id,
      PRINCIPAL_A,
      ACTOR,
    );

    expect(promoted.isDefault).toBe(true);
    const list = await fx.repo.findByAccount(ACCOUNT_A);
    const old = list.find((r) => r.id === a.address.id);
    expect(old?.isDefault).toBe(false);
  });

  it('is idempotent when the address is already the default', async () => {
    const fx = makeFixture();
    fx.postal.seed('11550', 'MX', {
      colonias: [],
      municipality: null,
      state: null,
      needsManualReview: true,
    });
    const { address } = await fx.service.create({
      accountId: ACCOUNT_A,
      name: 'A',
      recipientName: 'A',
      phone: '+525511111111',
      street: 'S',
      numExt: '1',
      municipality: 'M',
      state: 'S',
      postalCode: '11550',
      countryCode: 'MX',
      isDefault: true,
    });
    fx.audit.log.mockClear();

    const same = await fx.service.setDefault(
      address.id,
      PRINCIPAL_A,
      ACTOR,
    );

    expect(same.isDefault).toBe(true);
    // No-op audit on repeated calls.
    expect(fx.audit.log).not.toHaveBeenCalled();
  });
});
