/**
 * Unit tests for {@link resolvePermission} (task 9.2).
 *
 * Covers every branch of requirement 5.3's decision order plus the
 * scope-union rule from requirement 5.5:
 *   - 5.3.1  disabled user → DENY/USER_DISABLED (regardless of grants)
 *   - 5.3.2  active DENY override dominates any ALLOW
 *   - 5.3.3  active ALLOW override wins over role grants
 *   - 5.3.4  role union → ALLOW/ROLE at widest granted scope
 *   - 5.3.5  no grant → DENY/NO_GRANT
 *   - 5.5    every ALLOW decision carries a `dataScope`
 *   - 5.4    resolver is total + deterministic
 *
 * Pure-function tests: no Prisma, no Redis, no Nest container, no
 * mocks. Every case is a literal input → literal output assertion.
 */

import { describe, expect, it } from 'vitest';

import type { DataScope } from '../domain/permission-catalog';
import {
  resolvePermission,
  type PermissionResolverInput,
  type ResolverRoleGrant,
  type ResolverUser,
  type ResolverUserOverride,
} from '../domain/permission-resolver';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const NOW = new Date('2027-01-15T12:00:00.000Z');

const USER_ACTIVE: ResolverUser = {
  id: '00000000-0000-0000-0000-000000000001',
  accountId: '00000000-0000-0000-0000-0000000000a1',
  disabledAt: null,
};

const USER_DISABLED: ResolverUser = {
  ...USER_ACTIVE,
  disabledAt: new Date('2027-01-01T00:00:00.000Z'),
};

function makeInput(
  overrides: Partial<PermissionResolverInput> = {},
): PermissionResolverInput {
  return {
    user: USER_ACTIVE,
    permissionCode: 'shipment.label.purchase',
    roleGrants: [],
    userOverrides: [],
    now: NOW,
    ...overrides,
  };
}

function roleGrant(
  code: PermissionResolverInput['permissionCode'],
  dataScope: DataScope | null = null,
  isDangerous = false,
): ResolverRoleGrant {
  return { permissionCode: code, dataScope, isDangerous };
}

function override(
  code: PermissionResolverInput['permissionCode'],
  effect: 'ALLOW' | 'DENY',
  dataScope: DataScope | null = null,
  expiresAt: Date | null = null,
): ResolverUserOverride {
  return { permissionCode: code, effect, dataScope, expiresAt };
}

// ---------------------------------------------------------------------------
// 5.3.1 — disabled user
// ---------------------------------------------------------------------------

describe('resolvePermission — disabled user (5.3.1)', () => {
  it('returns DENY/USER_DISABLED even when the user has an ALLOW override', () => {
    const decision = resolvePermission(
      makeInput({
        user: USER_DISABLED,
        userOverrides: [override('shipment.label.purchase', 'ALLOW', 'GLOBAL')],
        roleGrants: [roleGrant('shipment.label.purchase', 'GLOBAL')],
      }),
    );

    expect(decision.effect).toBe('DENY');
    expect(decision.reason).toBe('USER_DISABLED');
    // No scope is granted on a DENY — access is refused, not narrowed.
    expect(decision.grantedDataScope).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// 5.3.5 — default deny
// ---------------------------------------------------------------------------

describe('resolvePermission — default deny (5.3.5)', () => {
  it('returns DENY/NO_GRANT when no role grants and no overrides exist', () => {
    const decision = resolvePermission(makeInput());

    expect(decision.effect).toBe('DENY');
    expect(decision.reason).toBe('NO_GRANT');
  });
});

// ---------------------------------------------------------------------------
// 5.3.4 — role grants
// ---------------------------------------------------------------------------

describe('resolvePermission — role grants (5.3.4)', () => {
  it('ALLOW/ROLE with the permission catalog default scope when grant.dataScope is null', () => {
    const decision = resolvePermission(
      makeInput({
        // `shipment.label.purchase` has default scope OWN in the catalog.
        roleGrants: [roleGrant('shipment.label.purchase', null)],
      }),
    );

    expect(decision.effect).toBe('ALLOW');
    expect(decision.reason).toBe('ROLE');
    expect(decision.grantedDataScope).toBe('OWN');
  });

  it('picks the widest scope when multiple role grants cover the same code', () => {
    // One role grants OWN, another grants SUBTREE — widest wins.
    const decision = resolvePermission(
      makeInput({
        roleGrants: [
          roleGrant('shipment.label.purchase', 'OWN'),
          roleGrant('shipment.label.purchase', 'SUBTREE'),
          roleGrant('shipment.label.purchase', 'ACCOUNT'),
        ],
      }),
    );

    expect(decision.effect).toBe('ALLOW');
    expect(decision.reason).toBe('ROLE');
    expect(decision.grantedDataScope).toBe('SUBTREE');
  });

  it('GLOBAL beats every other scope in a union of role grants', () => {
    const decision = resolvePermission(
      makeInput({
        permissionCode: 'backoffice.rates.edit',
        roleGrants: [
          roleGrant('backoffice.rates.edit', 'ACCOUNT'),
          roleGrant('backoffice.rates.edit', 'GLOBAL'),
          roleGrant('backoffice.rates.edit', 'SUBTREE'),
        ],
      }),
    );

    expect(decision.grantedDataScope).toBe('GLOBAL');
  });

  it('ignores role grants for unrelated permission codes', () => {
    const decision = resolvePermission(
      makeInput({
        permissionCode: 'shipment.label.purchase',
        roleGrants: [roleGrant('backoffice.rates.edit', 'GLOBAL')],
      }),
    );

    expect(decision.effect).toBe('DENY');
    expect(decision.reason).toBe('NO_GRANT');
  });
});

// ---------------------------------------------------------------------------
// 5.3.2 / 5.3.3 — user overrides
// ---------------------------------------------------------------------------

describe('resolvePermission — user overrides (5.3.2, 5.3.3)', () => {
  it('ALLOW override on top of no role grant returns ALLOW/USER_OVERRIDE', () => {
    const decision = resolvePermission(
      makeInput({
        userOverrides: [
          override('shipment.label.purchase', 'ALLOW', 'ACCOUNT'),
        ],
      }),
    );

    expect(decision.effect).toBe('ALLOW');
    expect(decision.reason).toBe('USER_OVERRIDE');
    expect(decision.grantedDataScope).toBe('ACCOUNT');
  });

  it('ALLOW override wins over a role grant and surfaces USER_OVERRIDE reason', () => {
    const decision = resolvePermission(
      makeInput({
        roleGrants: [roleGrant('shipment.label.purchase', 'GLOBAL')],
        userOverrides: [
          override('shipment.label.purchase', 'ALLOW', 'OWN'),
        ],
      }),
    );

    expect(decision.effect).toBe('ALLOW');
    expect(decision.reason).toBe('USER_OVERRIDE');
    // Override's scope is used directly — override-narrows-role is
    // service-layer policy, not part of the pure resolver contract.
    expect(decision.grantedDataScope).toBe('OWN');
  });

  it('DENY override dominates any role grant with USER_OVERRIDE reason (Property 2)', () => {
    const decision = resolvePermission(
      makeInput({
        roleGrants: [roleGrant('shipment.label.purchase', 'GLOBAL')],
        userOverrides: [override('shipment.label.purchase', 'DENY')],
      }),
    );

    expect(decision.effect).toBe('DENY');
    expect(decision.reason).toBe('USER_OVERRIDE');
  });

  it('DENY dominates a co-existing ALLOW override for the same code', () => {
    const decision = resolvePermission(
      makeInput({
        userOverrides: [
          override('shipment.label.purchase', 'ALLOW', 'GLOBAL'),
          override('shipment.label.purchase', 'DENY'),
        ],
      }),
    );

    expect(decision.effect).toBe('DENY');
    expect(decision.reason).toBe('USER_OVERRIDE');
  });

  it('ignores overrides whose expiresAt is strictly in the past', () => {
    const yesterday = new Date(NOW.getTime() - 24 * 60 * 60 * 1000);

    const decision = resolvePermission(
      makeInput({
        roleGrants: [roleGrant('shipment.label.purchase', 'OWN')],
        userOverrides: [
          override('shipment.label.purchase', 'DENY', null, yesterday),
        ],
      }),
    );

    // Expired DENY is dropped — the role grant wins.
    expect(decision.effect).toBe('ALLOW');
    expect(decision.reason).toBe('ROLE');
    expect(decision.grantedDataScope).toBe('OWN');
  });

  it('honours an override that expires in the future', () => {
    const tomorrow = new Date(NOW.getTime() + 24 * 60 * 60 * 1000);

    const decision = resolvePermission(
      makeInput({
        roleGrants: [roleGrant('shipment.label.purchase', 'GLOBAL')],
        userOverrides: [
          override('shipment.label.purchase', 'DENY', null, tomorrow),
        ],
      }),
    );

    expect(decision.effect).toBe('DENY');
    expect(decision.reason).toBe('USER_OVERRIDE');
  });

  it('ignores overrides for unrelated permission codes', () => {
    const decision = resolvePermission(
      makeInput({
        permissionCode: 'shipment.label.purchase',
        roleGrants: [roleGrant('shipment.label.purchase', 'OWN')],
        userOverrides: [override('backoffice.rates.edit', 'DENY')],
      }),
    );

    expect(decision.effect).toBe('ALLOW');
    expect(decision.reason).toBe('ROLE');
  });

  it('falls back to the catalog default scope when ALLOW override.dataScope is null', () => {
    const decision = resolvePermission(
      makeInput({
        // Catalog default for `shipment.label.purchase` is OWN.
        userOverrides: [override('shipment.label.purchase', 'ALLOW', null)],
      }),
    );

    expect(decision.effect).toBe('ALLOW');
    expect(decision.grantedDataScope).toBe('OWN');
  });
});

// ---------------------------------------------------------------------------
// 5.5 — dangerous flag pulled from the catalog
// ---------------------------------------------------------------------------

describe('resolvePermission — isDangerous flag (5.5)', () => {
  it('echoes isDangerous=true for a dangerous permission on ALLOW', () => {
    const decision = resolvePermission(
      makeInput({
        // `shipment.label.cancel` is flagged dangerous in the catalog.
        permissionCode: 'shipment.label.cancel',
        roleGrants: [roleGrant('shipment.label.cancel', 'OWN')],
      }),
    );

    expect(decision.effect).toBe('ALLOW');
    expect(decision.isDangerous).toBe(true);
  });

  it('echoes isDangerous=false for a non-dangerous permission on ALLOW', () => {
    const decision = resolvePermission(
      makeInput({
        permissionCode: 'shipment.quote.create',
        roleGrants: [roleGrant('shipment.quote.create', 'OWN')],
      }),
    );

    expect(decision.effect).toBe('ALLOW');
    expect(decision.isDangerous).toBe(false);
  });

  it('carries isDangerous through on DENY/USER_DISABLED too', () => {
    const decision = resolvePermission(
      makeInput({
        user: USER_DISABLED,
        permissionCode: 'shipment.label.cancel',
      }),
    );

    expect(decision.effect).toBe('DENY');
    expect(decision.isDangerous).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 5.4 — determinism + totality smoke test
// ---------------------------------------------------------------------------

describe('resolvePermission — determinism + totality (5.4)', () => {
  it('returns identical decisions for identical inputs on repeated calls', () => {
    const input = makeInput({
      roleGrants: [
        roleGrant('shipment.label.purchase', 'ACCOUNT'),
        roleGrant('shipment.label.purchase', 'OWN'),
      ],
      userOverrides: [override('shipment.label.purchase', 'ALLOW', 'SUBTREE')],
    });

    const first = resolvePermission(input);
    const second = resolvePermission(input);
    expect(second).toEqual(first);
  });

  it('always returns a defined PermissionDecision (never undefined/null)', () => {
    const decision = resolvePermission(makeInput());

    expect(decision).toBeDefined();
    expect(decision.effect).toMatch(/^(ALLOW|DENY)$/);
    expect(decision.reason).toMatch(
      /^(ROLE|USER_OVERRIDE|NO_GRANT|USER_DISABLED)$/,
    );
  });
});
