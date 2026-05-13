/**
 * Unit tests for {@link AccountsController} (tasks 15.1, 15.4, 15.6).
 *
 * The controller is the thin HTTP surface: it validates the body with
 * a zod DTO, delegates to the service, and wraps the result in the
 * `{ data, meta? }` envelope. These tests stub the service so we can
 * assert the controller's three contracts independently:
 *   - invokes the correct service method with the parsed input;
 *   - propagates `actorUserId` from `@CurrentUser`;
 *   - surfaces the soft-depth warning under `meta.warning` on create.
 *
 * They also serve as a canary for DTO ↔ service wiring drift.
 */

import { describe, expect, it, vi } from 'vitest';

import type {
  Account,
  AccountSettings,
  SoftDepthWarning,
} from '../../domain/account-types';
import type { UserContext } from '../../../permissions';
import type { AccountService } from '../../services/account.service';
import { AccountsController } from '../../controllers/accounts.controller';

const user: UserContext = {
  userId: '11111111-1111-4111-8111-111111111111',
  accountId: '22222222-2222-4222-8222-222222222222',
  permVersion: 1,
};

function fakeAccount(partial: Partial<Account> = {}): Account {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    path: '33333333_3333_4333_8333_333333333333',
    depth: 1,
    parentAccountId: null,
    tenantRootId: '33333333-3333-4333-8333-333333333333',
    name: 'Tenant Root',
    taxDataSharingPolicy: 'ISOLATE',
    billingModality: 'PREPAID',
    creditLimit: null,
    defaultCurrencyCode: 'MXN',
    countryCode: 'MX',
    invoiceFrequency: 'OFF',
    disabledAt: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...partial,
  };
}

describe('AccountsController', () => {
  it('create() forwards a root-account payload and returns { data }', async () => {
    const account = fakeAccount();
    const service = {
      create: vi.fn().mockResolvedValue({ account }),
    };
    const controller = new AccountsController(
      service as unknown as AccountService,
    );

    const result = await controller.create(
      { parentAccountId: null, name: 'Tenant Root' },
      user,
    );

    expect(service.create).toHaveBeenCalledTimes(1);
    const input = service.create.mock.calls[0]?.[0] as {
      parentAccountId: string | null;
      name: string;
      actorUserId?: string;
    };
    expect(input.parentAccountId).toBeNull();
    expect(input.name).toBe('Tenant Root');
    expect(input.actorUserId).toBe(user.userId);
    expect(result).toEqual({ data: { account } });
  });

  it('create() surfaces the soft-depth warning in the meta envelope', async () => {
    const account = fakeAccount({ depth: 6 });
    const warning: SoftDepthWarning = {
      code: 'HIERARCHY_SOFT_DEPTH_WARNING',
      softLimit: 5,
      actualDepth: 6,
    };
    const service = {
      create: vi.fn().mockResolvedValue({ account, warning }),
    };
    const controller = new AccountsController(
      service as unknown as AccountService,
    );

    const result = await controller.create(
      { parentAccountId: null, name: 'deep' },
      user,
    );

    expect(result).toEqual({ data: { account }, meta: { warning } });
  });

  it('move() forwards the source + new parent ids plus the actor', async () => {
    const account = fakeAccount();
    const service = {
      moveSubtree: vi
        .fn()
        .mockResolvedValue({ account, affectedAccountIds: [account.id] }),
    };
    const controller = new AccountsController(
      service as unknown as AccountService,
    );

    const sourceId = '44444444-4444-4444-8444-444444444444';
    const newParentId = '55555555-5555-4555-8555-555555555555';
    const out = await controller.move(
      sourceId,
      { newParentAccountId: newParentId },
      user,
    );

    const input = service.moveSubtree.mock.calls[0]?.[0] as {
      sourceAccountId: string;
      newParentAccountId: string;
      actorUserId?: string;
    };
    expect(input.sourceAccountId).toBe(sourceId);
    expect(input.newParentAccountId).toBe(newParentId);
    expect(input.actorUserId).toBe(user.userId);
    expect(out).toEqual({
      data: { account, affectedAccountIds: [account.id] },
    });
  });

  it('updateSettings() parses + delegates with the actor', async () => {
    const settings: AccountSettings = {
      accountId: '33333333-3333-4333-8333-333333333333',
      taxDataSharingPolicy: 'ISOLATE',
      billingModality: 'CREDIT',
      creditLimit: '1000.0000',
      defaultCurrencyCode: 'MXN',
      countryCode: 'MX',
      invoiceFrequency: 'MONTHLY',
    };
    const service = {
      updateSettings: vi.fn().mockResolvedValue(settings),
    };
    const controller = new AccountsController(
      service as unknown as AccountService,
    );

    const out = await controller.updateSettings(
      settings.accountId,
      { invoiceFrequency: 'MONTHLY', billingModality: 'CREDIT' },
      user,
    );

    expect(service.updateSettings).toHaveBeenCalledWith(
      settings.accountId,
      { invoiceFrequency: 'MONTHLY', billingModality: 'CREDIT' },
      user.userId,
    );
    expect(out).toEqual({ data: settings });
  });
});
