/**
 * Unit tests for {@link TenantScope} + {@link ltreeLabelForAccountId}
 * (task 9.7).
 *
 * Covers the four `DataScope` cases, the ltree label translation,
 * and the defensive error path for an unknown scope value. The
 * tests exercise the fragment shape a repository would spread into
 * a Prisma `where` block; the raw-SQL path is asserted via the
 * `Prisma.Sql` template's stable `values`/`strings` output so a
 * future refactor that changes the SQL shape surfaces here.
 */

import { describe, expect, it } from 'vitest';

import { ErrorCodes } from '../../../errors/error-codes';
import {
  TenantScope,
  TenantScopeViolationError,
  ltreeLabelForAccountId,
  type DataScopedPrincipal,
} from '../repositories/tenant-scoped.repository';

const USER_ID = '00000000-0000-0000-0000-000000000001';
const ACCOUNT_ID = '00000000-0000-0000-0000-0000000000a1';
const TENANT_ROOT_ID = '00000000-0000-0000-0000-0000000000aa';

function principal(
  overrides: Partial<DataScopedPrincipal> = {},
): DataScopedPrincipal {
  return {
    userId: USER_ID,
    accountId: ACCOUNT_ID,
    tenantRootId: TENANT_ROOT_ID,
    dataScope: 'OWN',
    ...overrides,
  };
}

describe('ltreeLabelForAccountId', () => {
  it('replaces every dash in a UUID with an underscore', () => {
    expect(ltreeLabelForAccountId(ACCOUNT_ID)).toBe(
      '00000000_0000_0000_0000_0000000000a1',
    );
  });

  it('is idempotent when called on an already-escaped label', () => {
    const once = ltreeLabelForAccountId(ACCOUNT_ID);
    expect(ltreeLabelForAccountId(once)).toBe(once);
  });
});

describe('TenantScope.buildWhereFragment', () => {
  const scope = new TenantScope();

  it('narrows an OWN principal to the user and account', () => {
    const frag = scope.buildWhereFragment(principal({ dataScope: 'OWN' }));
    expect(frag).toEqual({
      ownerUserId: USER_ID,
      accountId: ACCOUNT_ID,
      accountFilter: { equals: ACCOUNT_ID },
      requiresSubtreeClause: false,
    });
  });

  it('narrows an ACCOUNT principal to the account id without an owner filter', () => {
    const frag = scope.buildWhereFragment(
      principal({ dataScope: 'ACCOUNT' }),
    );
    expect(frag).toEqual({
      accountId: ACCOUNT_ID,
      accountFilter: { equals: ACCOUNT_ID },
      requiresSubtreeClause: false,
    });
    expect(frag.ownerUserId).toBeUndefined();
  });

  it('flags a SUBTREE principal so the caller composes the ltree clause', () => {
    const frag = scope.buildWhereFragment(
      principal({ dataScope: 'SUBTREE' }),
    );
    // Subtree narrowing is not expressible through Prisma's typed
    // `where` (ltree is Unsupported in the schema); the caller
    // must route the query through `$queryRaw` with the fragment
    // from `ltreeSubtreeClause`.
    expect(frag).toEqual({ requiresSubtreeClause: true });
  });

  it('returns an empty fragment for GLOBAL scope', () => {
    const frag = scope.buildWhereFragment(
      principal({ dataScope: 'GLOBAL' }),
    );
    expect(frag).toEqual({ requiresSubtreeClause: false });
    expect(frag.accountId).toBeUndefined();
    expect(frag.ownerUserId).toBeUndefined();
  });

  it('throws TenantScopeViolationError for an unknown scope value', () => {
    // Bypass the compile-time union with a cast so we can prove the
    // defensive runtime guard fires — a real caller could only hit
    // this path via a corrupt cache revival or a test stub.
    const bad = principal({
      dataScope: 'ROOT' as unknown as DataScopedPrincipal['dataScope'],
    });

    const err = (() => {
      try {
        scope.buildWhereFragment(bad);
        return null;
      } catch (e: unknown) {
        return e;
      }
    })();

    expect(err).toBeInstanceOf(TenantScopeViolationError);
    expect((err as TenantScopeViolationError).code).toBe(
      ErrorCodes.FORBIDDEN,
    );
    expect((err as TenantScopeViolationError).httpStatus).toBe(403);
  });
});

describe('TenantScope.ltreeSubtreeClause', () => {
  const scope = new TenantScope();

  it('emits a parameterised Prisma.Sql fragment targeting the ltree column', () => {
    const label = ltreeLabelForAccountId(ACCOUNT_ID);
    const fragment = scope.ltreeSubtreeClause(label);

    // Prisma's `Sql` runtime is structural (`.sql`, `.strings`,
    // `.values`) — the class constructor is not re-exported on the
    // `Prisma` namespace, so we assert the shape directly.
    expect(fragment.strings.join('?')).toContain(
      '"account"."path" <@ text2ltree(',
    );
    expect(fragment.values).toEqual([label]);
    expect(fragment.sql).toBe(
      '"account"."path" <@ text2ltree(?)',
    );
  });
});
