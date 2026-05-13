# Skill: Property-Based Testing Patterns

## When to activate
- Writing tests for mathematical operations (Money, rates)
- Testing permission resolution invariants
- Verifying idempotency guarantees
- Testing data structure invariants (hierarchy, ltree)

## Key files
- `apps/api/src/modules/*/tests/property/*.prop.spec.ts` — PBT test files
- `packages/testing/src/generators/` — shared fast-check arbitraries

## Framework: fast-check

```typescript
import fc from 'fast-check';
import { describe, it, expect } from 'vitest';

describe('Property N: <name>', () => {
  it('should <invariant description>', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000 }),
        fc.constantFrom('MXN', 'USD'),
        (amount, currency) => {
          // Property assertion
          const money = Money.fromMinor(BigInt(amount), currency);
          return money.amount >= 0n;
        },
      ),
      { numRuns: 100 }, // Minimum 100 iterations per policy
    );
  });
});
```

## Tagging convention

Every PBT test carries a tag in its describe block:
```typescript
describe('Feature: yadron-platform, Property 1 — Permission resolver determinism', () => { ... });
```

## The 13 correctness properties

| # | Property | Module |
|---|----------|--------|
| 1 | Permission resolver determinism + totality | permissions |
| 2 | DENY dominance (user override DENY always wins) | permissions |
| 3 | Rate resolver determinism | rates |
| 4 | Rate resolver user-override dominance | rates |
| 5 | Non-negative margin ⇒ non-decreasing price | rates |
| 6 | Money arithmetic associativity | core |
| 7 | Money non-negativity (where business rules require) | core |
| 8 | Account hierarchy ancestor-prefix invariant | accounts |
| 9 | Cross-tenant isolation | permissions |
| 10 | Balance movement idempotency | balance |
| 11 | Outbox at-least-once without duplicated effect | outbox |
| 12 | CFDI tax-profile snapshot immutability | invoicing |
| 13 | Quote option single materialization | shipments |

## Generator patterns

### Money arbitrary
```typescript
const moneyArb = fc.record({
  amount: fc.bigInt({ min: 0n, max: 99_999_999n }),
  currency: fc.constantFrom('MXN', 'USD'),
});
```

### Permission resolver input
```typescript
const resolverInputArb = fc.record({
  user: fc.record({
    id: fc.uuid(),
    isDisabled: fc.boolean(),
    permVersion: fc.nat(),
  }),
  overrides: fc.array(overrideArb, { maxLength: 5 }),
  roleGrants: fc.array(roleGrantArb, { maxLength: 10 }),
  code: fc.constantFrom(...PERMISSION_CODES),
  now: fc.date({ min: new Date('2024-01-01'), max: new Date('2030-01-01') }),
});
```

## Shrink strategy

- Document the shrink strategy in test comments
- fast-check auto-shrinks; for custom arbitraries, use `fc.map` + `fc.filter`
- When a property fails, the counterexample is the minimal failing case
- Log counterexamples in CI output for debugging

## Running PBT tests only
```bash
corepack pnpm -C apps/api test -- --grep "prop"
corepack pnpm -C apps/api exec vitest run tests/property/
```
