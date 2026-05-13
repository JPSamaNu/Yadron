/**
 * Unit tests for {@link ShipmentService} (tasks 21.3 / 21.7).
 *
 * Drives in-memory fakes for every collaborator (quote lookup,
 * carrier catalog, balance stub, shipment repository, outbox,
 * audit) so the purchase + cancel flows exercise without touching
 * a DB.
 *
 * Requirement refs:
 *   - 10.2 — purchase runs the full transactional sequence
 *     (debit + insert + outbox + audit).
 *   - 10.3 — a quote option past its expiry surfaces
 *     `QuoteExpiredError`.
 *   - 10.6 — cancellation rejects shipments past `LABEL_READY`.
 *   - 17.1 — `shipment.created` / `shipment.cancelled` audit
 *     entries are written for every successful flow.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuditLoggerService } from '../../../../audit/audit-logger.service';
import { Money } from '../../../../core/money/money';
import type { PrismaService } from '../../../../infra/prisma/prisma.service';
import type { OutboxPublisher } from '../../../../outbox/outbox-publisher.service';
import type { IBalanceService } from '../../../balance';
import type { CarrierCatalogService } from '../../../carriers';
import type { DataScopedPrincipal } from '../../../permissions';

import {
  QuoteExpiredError,
  ShipmentCancelForbiddenError,
  ShipmentNotFoundError,
} from '../../domain/errors';
import { SHIPMENT_TOPIC } from '../../domain/events';
import type {
  IQuoteOptionLookup,
  QuoteOptionSnapshot,
} from '../../domain/quote-lookup.port';
import type {
  Shipment,
  ShipmentInsertInput,
  ShipmentStatus,
} from '../../domain/shipment-types';
import type { ShipmentRepository } from '../../repositories/shipment.repository';
import type { UpdateShipmentRow } from '../../repositories/shipment.repository';
import { ShipmentService } from '../../services/shipment.service';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const ACCOUNT = '11111111-1111-1111-1111-111111111111';
const OTHER_ACCOUNT = '99999999-9999-9999-9999-999999999999';
const USER = '22222222-2222-2222-2222-222222222222';
const QUOTE_OPTION = '33333333-3333-3333-3333-333333333333';
const CATALOG_ID = '44444444-4444-4444-4444-444444444444';

function snapshot(
  overrides: Partial<QuoteOptionSnapshot> = {},
): QuoteOptionSnapshot {
  return {
    id: QUOTE_OPTION,
    accountId: ACCOUNT,
    userId: USER,
    carrierCode: 'yadron-internal',
    carrierCatalogId: '',
    serviceCode: 'default',
    cost: Money.of(15_000n, 'MXN', 2),
    declaredValue: Money.of(100_000n, 'MXN', 2),
    from: {
      countryCode: 'MX',
      postalCode: '11550',
      state: 'CDMX',
      municipality: 'Miguel Hidalgo',
    },
    to: {
      countryCode: 'MX',
      postalCode: '44100',
      state: 'JAL',
      municipality: 'Guadalajara',
    },
    packages: [{ weightKg: 2 }],
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
    materializedShipmentId: null,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------

class FakeQuoteOptions implements IQuoteOptionLookup {
  option: QuoteOptionSnapshot | null = snapshot();

  async findById(): Promise<QuoteOptionSnapshot | null> {
    return this.option;
  }

  async markMaterialized(): Promise<void> {
    // no-op
  }
}

class FakeCatalog {
  row: { id: string; carrierCode: string } | null = {
    id: CATALOG_ID,
    carrierCode: 'yadron-internal',
  };
  async findByCode(_code: string) {
    return this.row;
  }
}

class FakeBalance implements IBalanceService {
  debits: Array<{ accountId: string; idempotencyKey: string; amount: bigint }> = [];
  credits: Array<{ accountId: string; idempotencyKey: string; amount: bigint }> = [];

  async debitInTx(_tx: unknown, input: Parameters<IBalanceService['debitInTx']>[1]) {
    this.debits.push({
      accountId: input.accountId,
      idempotencyKey: input.idempotencyKey,
      amount: input.amount.amount,
    });
    return { ok: true as const, movementId: `debit:${input.idempotencyKey}` };
  }

  async creditInTx(_tx: unknown, input: Parameters<IBalanceService['creditInTx']>[1]) {
    this.credits.push({
      accountId: input.accountId,
      idempotencyKey: input.idempotencyKey,
      amount: input.amount.amount,
    });
    return { ok: true as const, movementId: `credit:${input.idempotencyKey}` };
  }
}

class FakeShipmentRepo {
  rows = new Map<string, Shipment>();
  insertCalls: ShipmentInsertInput[] = [];
  updateCalls: Array<{ id: string; patch: UpdateShipmentRow }> = [];

  async insert(input: ShipmentInsertInput): Promise<Shipment> {
    this.insertCalls.push(input);
    const now = new Date();
    const shipment: Shipment = {
      id: input.id,
      accountId: input.accountId,
      userId: input.userId,
      status: input.status,
      quoteOptionId: input.quoteOptionId,
      carrierCode: input.carrierCode,
      carrierCatalogId: input.carrierCatalogId,
      serviceCode: input.serviceCode,
      fromAddress: input.fromAddress,
      toAddress: input.toAddress,
      packages: input.packages,
      declaredValue: input.declaredValue,
      cost: input.cost,
      trackingNumber: null,
      failureReason: null,
      createdAt: now,
      updatedAt: now,
    };
    this.rows.set(shipment.id, shipment);
    return shipment;
  }

  async update(id: string, patch: UpdateShipmentRow): Promise<Shipment> {
    const existing = this.rows.get(id);
    if (!existing) throw new Error(`no shipment ${id}`);
    this.updateCalls.push({ id, patch });
    const next: Shipment = {
      ...existing,
      status: patch.status ?? existing.status,
      trackingNumber:
        patch.trackingNumber !== undefined
          ? patch.trackingNumber
          : existing.trackingNumber,
      failureReason:
        patch.failureReason !== undefined
          ? patch.failureReason
          : existing.failureReason,
      updatedAt: new Date(),
    };
    this.rows.set(id, next);
    return next;
  }

  async findById(id: string): Promise<Shipment | null> {
    return this.rows.get(id) ?? null;
  }

  async list(): Promise<readonly Shipment[]> {
    return [...this.rows.values()];
  }

  // helpers for test setup
  seed(shipment: Shipment): void {
    this.rows.set(shipment.id, shipment);
  }
}

class FakeOutbox {
  inserts: Array<{ topic: string; payload: unknown; accountId: string | null }> = [];
  insert = vi.fn(async (input: { topic: string; payload: unknown; accountId: string | null }) => {
    this.inserts.push(input);
    return { id: BigInt(this.inserts.length), topic: input.topic, createdAt: new Date() };
  });
}

class FakeAudit {
  entries: Array<{ action: string; targetId?: string; accountId: string }> = [];
  log = vi.fn(async (input: { action: string; targetId?: string; accountId: string }) => {
    this.entries.push({
      action: input.action,
      accountId: input.accountId,
      ...(input.targetId !== undefined ? { targetId: input.targetId } : {}),
    });
  });
}

const fakePrisma = {
  async $transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
    return fn(null);
  },
} as unknown as PrismaService;

// ---------------------------------------------------------------------------
// Test harness
// ---------------------------------------------------------------------------

function makeService(overrides: {
  quoteOptions?: FakeQuoteOptions;
  catalog?: FakeCatalog;
  balance?: FakeBalance;
  repo?: FakeShipmentRepo;
  outbox?: FakeOutbox;
  audit?: FakeAudit;
} = {}) {
  const quoteOptions = overrides.quoteOptions ?? new FakeQuoteOptions();
  const catalog = overrides.catalog ?? new FakeCatalog();
  const balance = overrides.balance ?? new FakeBalance();
  const repo = overrides.repo ?? new FakeShipmentRepo();
  const outbox = overrides.outbox ?? new FakeOutbox();
  const audit = overrides.audit ?? new FakeAudit();

  const service = new ShipmentService(
    fakePrisma,
    repo as unknown as ShipmentRepository,
    audit as unknown as AuditLoggerService,
    outbox as unknown as OutboxPublisher,
    catalog as unknown as CarrierCatalogService,
    quoteOptions,
    balance,
  );
  return { service, quoteOptions, catalog, balance, repo, outbox, audit };
}

// ---------------------------------------------------------------------------
// purchaseLabel
// ---------------------------------------------------------------------------

describe('ShipmentService.purchaseLabel', () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  it('debits balance, inserts RESERVED_BALANCE shipment, publishes outbox event, writes audit', async () => {
    const harness = makeService();
    const { service, balance, repo, outbox, audit } = harness;

    const shipment = await service.purchaseLabel({
      quoteOptionId: QUOTE_OPTION,
      accountId: ACCOUNT,
      actorUserId: USER,
    });

    expect(shipment.status).toBe<ShipmentStatus>('RESERVED_BALANCE');
    expect(shipment.accountId).toBe(ACCOUNT);
    expect(shipment.userId).toBe(USER);
    expect(shipment.carrierCode).toBe('yadron-internal');
    expect(shipment.carrierCatalogId).toBe(CATALOG_ID);
    expect(shipment.quoteOptionId).toBe(QUOTE_OPTION);

    // Balance debit happened with the canonical idempotency key.
    expect(balance.debits).toHaveLength(1);
    expect(balance.debits[0]).toMatchObject({
      accountId: ACCOUNT,
      idempotencyKey: `label-${QUOTE_OPTION}`,
      amount: 15_000n,
    });

    // Repository saw exactly one insert with the expected shape.
    expect(repo.insertCalls).toHaveLength(1);
    expect(repo.insertCalls[0]?.status).toBe<ShipmentStatus>('RESERVED_BALANCE');
    expect(repo.insertCalls[0]?.cost.amount).toBe(15_000n);
    expect(repo.insertCalls[0]?.cost.currency).toBe('MXN');

    // Outbox received `shipment.requested_label` with the shipment id.
    expect(outbox.inserts).toHaveLength(1);
    expect(outbox.inserts[0]).toMatchObject({
      topic: SHIPMENT_TOPIC.REQUESTED_LABEL,
      accountId: ACCOUNT,
    });
    expect(
      (outbox.inserts[0]?.payload as { shipmentId: string }).shipmentId,
    ).toBe(shipment.id);

    // Audit entry.
    expect(audit.entries).toEqual([
      expect.objectContaining({
        action: 'shipment.created',
        targetId: shipment.id,
        accountId: ACCOUNT,
      }),
    ]);
  });

  it('throws QUOTE_EXPIRED when the option is past its expiry window', async () => {
    const lookup = new FakeQuoteOptions();
    lookup.option = snapshot({
      expiresAt: new Date(Date.now() - 1000),
    });
    const { service } = makeService({ quoteOptions: lookup });

    await expect(
      service.purchaseLabel({
        quoteOptionId: QUOTE_OPTION,
        accountId: ACCOUNT,
        actorUserId: USER,
      }),
    ).rejects.toBeInstanceOf(QuoteExpiredError);
  });

  it('throws QUOTE_EXPIRED when the option already materialised into a shipment', async () => {
    const lookup = new FakeQuoteOptions();
    lookup.option = snapshot({
      materializedShipmentId: '00000000-0000-0000-0000-0000000000aa',
    });
    const { service } = makeService({ quoteOptions: lookup });

    await expect(
      service.purchaseLabel({
        quoteOptionId: QUOTE_OPTION,
        accountId: ACCOUNT,
        actorUserId: USER,
      }),
    ).rejects.toBeInstanceOf(QuoteExpiredError);
  });

  it('throws QUOTE_EXPIRED when the option belongs to another tenant', async () => {
    const lookup = new FakeQuoteOptions();
    lookup.option = snapshot({ accountId: OTHER_ACCOUNT });
    const { service, balance } = makeService({ quoteOptions: lookup });

    await expect(
      service.purchaseLabel({
        quoteOptionId: QUOTE_OPTION,
        accountId: ACCOUNT,
        actorUserId: USER,
      }),
    ).rejects.toBeInstanceOf(QuoteExpiredError);

    // No side effects — the guard runs before the transaction.
    expect(balance.debits).toHaveLength(0);
  });

  it('throws QUOTE_EXPIRED when the option does not exist', async () => {
    const lookup = new FakeQuoteOptions();
    lookup.option = null;
    const { service } = makeService({ quoteOptions: lookup });

    await expect(
      service.purchaseLabel({
        quoteOptionId: QUOTE_OPTION,
        accountId: ACCOUNT,
        actorUserId: USER,
      }),
    ).rejects.toBeInstanceOf(QuoteExpiredError);
  });
});

// ---------------------------------------------------------------------------
// cancel
// ---------------------------------------------------------------------------

function existingShipment(status: ShipmentStatus): Shipment {
  const now = new Date();
  return {
    id: '55555555-5555-5555-5555-555555555555',
    accountId: ACCOUNT,
    userId: USER,
    status,
    quoteOptionId: QUOTE_OPTION,
    carrierCode: 'yadron-internal',
    carrierCatalogId: CATALOG_ID,
    serviceCode: 'default',
    fromAddress: {
      countryCode: 'MX',
      postalCode: '11550',
      state: 'CDMX',
      municipality: 'Miguel Hidalgo',
    },
    toAddress: {
      countryCode: 'MX',
      postalCode: '44100',
      state: 'JAL',
      municipality: 'Guadalajara',
    },
    packages: [{ weightKg: 2 }],
    declaredValue: Money.of(100_000n, 'MXN', 2),
    cost: Money.of(15_000n, 'MXN', 2),
    trackingNumber: null,
    failureReason: null,
    createdAt: now,
    updatedAt: now,
  };
}

const PRINCIPAL: DataScopedPrincipal = {
  userId: USER,
  accountId: ACCOUNT,
  tenantRootId: ACCOUNT,
  dataScope: 'ACCOUNT',
};

describe('ShipmentService.cancel', () => {
  it('transitions a RESERVED_BALANCE shipment to CANCELLED, emits event, audits', async () => {
    const repo = new FakeShipmentRepo();
    repo.seed(existingShipment('RESERVED_BALANCE'));
    const { service, outbox, audit } = makeService({ repo });

    const after = await service.cancel(
      '55555555-5555-5555-5555-555555555555',
      PRINCIPAL,
      { reason: 'customer changed mind' },
    );

    expect(after.status).toBe<ShipmentStatus>('CANCELLED');
    expect(after.failureReason).toBe('customer changed mind');

    expect(outbox.inserts).toEqual([
      expect.objectContaining({
        topic: SHIPMENT_TOPIC.CANCELLED,
        accountId: ACCOUNT,
      }),
    ]);
    expect(audit.entries).toEqual([
      expect.objectContaining({ action: 'shipment.cancelled' }),
    ]);
  });

  it('allows cancellation from LABEL_READY', async () => {
    const repo = new FakeShipmentRepo();
    repo.seed(existingShipment('LABEL_READY'));
    const { service } = makeService({ repo });

    const after = await service.cancel(
      '55555555-5555-5555-5555-555555555555',
      PRINCIPAL,
    );
    expect(after.status).toBe<ShipmentStatus>('CANCELLED');
  });

  it('rejects cancellation from IN_TRANSIT with SHIPMENT_CANCEL_FORBIDDEN (req 10.6)', async () => {
    const repo = new FakeShipmentRepo();
    repo.seed(existingShipment('IN_TRANSIT'));
    const { service, outbox, audit } = makeService({ repo });

    await expect(
      service.cancel('55555555-5555-5555-5555-555555555555', PRINCIPAL),
    ).rejects.toBeInstanceOf(ShipmentCancelForbiddenError);

    expect(outbox.inserts).toHaveLength(0);
    expect(audit.entries).toHaveLength(0);
  });

  it('rejects cancellation from DELIVERED / EXCEPTION / CANCELLED (terminal states)', async () => {
    for (const status of ['DELIVERED', 'EXCEPTION', 'CANCELLED'] as const) {
      const repo = new FakeShipmentRepo();
      repo.seed(existingShipment(status));
      const { service } = makeService({ repo });
      await expect(
        service.cancel('55555555-5555-5555-5555-555555555555', PRINCIPAL),
      ).rejects.toBeInstanceOf(ShipmentCancelForbiddenError);
    }
  });

  it('throws SHIPMENT_NOT_FOUND when the shipment does not exist in the tenant scope', async () => {
    const { service } = makeService();
    await expect(
      service.cancel('ffffffff-ffff-ffff-ffff-ffffffffffff', PRINCIPAL),
    ).rejects.toBeInstanceOf(ShipmentNotFoundError);
  });
});
