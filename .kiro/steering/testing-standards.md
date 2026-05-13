# Testing Standards

Testing conventions and requirements for the Yadron platform. All new code must include appropriate tests.

## Test Pyramid

```
        ┌─────────┐
        │  E2E    │  Playwright — 10-15 smoke scenarios (critical paths only)
        ├─────────┤
        │ Integr. │  Vitest + Testcontainers — real PG + Redis
        ├─────────┤
        │  Unit   │  Vitest — pure functions, services, domain logic
        └─────────┘
```

## Framework & Tools

| Purpose | Tool |
|---|---|
| Unit & integration tests | **Vitest** |
| Vue component tests | **@vue/test-utils** + Vitest |
| Property-based testing (PBT) | **fast-check** |
| E2E tests | **Playwright** |
| Integration DB/Redis | **Testcontainers** (PG 16, Redis) |
| HTTP mocking (external APIs) | `msw` (Mock Service Worker) |
| Test data generation | Custom factories (see below) |

## File Naming

| Type | Pattern | Location |
|---|---|---|
| Unit test | `*.spec.ts` | Co-located with source file |
| Integration test | `*.int-spec.ts` | `tests/integration/` within module |
| Property test | `*.prop.spec.ts` | `tests/property/` within module |
| E2E test | `*.e2e-spec.ts` | `apps/web/e2e/` or `apps/api/test/e2e/` |

## Coverage Targets

| Scope | Target |
|---|---|
| `core/` (Money, Result, Clock, UUID) | ≥ 90% line coverage |
| `modules/*/domain/` (business logic) | ≥ 85% line coverage |
| `modules/*/services/` | ≥ 85% line coverage |
| `packages/ui` components | ≥ 80% line coverage |
| Repository classes | 100% integration-tested |
| Overall project | ≥ 85% line coverage |

## Property-Based Testing (PBT) Policy

- Use `fast-check` for any logic involving:
  - Mathematical operations (Money arithmetic, rate calculations)
  - Permission resolution (deny beats allow, deterministic output)
  - Data structure invariants (hierarchy walks, ltree paths)
  - Idempotency guarantees (outbox, payment processing)
- Minimum **100 iterations** per property
- Tag each property test: `Feature: yadron-platform, Property N`
- Document shrink strategy in test comments
- PBT tests live in `tests/property/*.prop.spec.ts`

## Test Data Factories

- Each module provides a factory file: `tests/factories/<entity>.factory.ts`
- Factories produce valid domain objects with sensible defaults
- Use `fast-check` arbitraries for PBT generators: `packages/testing/src/generators/`
- Never use production data in tests
- Factories must be deterministic when seeded

## Mocking Patterns

- **Prefer real implementations** over mocks when feasible
- Integration tests use **Testcontainers** (real PG, real Redis) — no DB mocks
- External HTTP APIs: use `msw` to intercept at the network level
- Internal module dependencies: use NestJS `Test.createTestingModule` with overrides
- Clock: inject `FixedClock` for time-dependent tests
- **Never mock** to make a test pass — tests must validate real behavior

## Testcontainers Setup

```typescript
// Standard pattern for integration tests
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer } from '@testcontainers/redis';

// Start containers once per test suite (beforeAll)
// Use fresh DB with migrations applied
// Seed only what the test needs
// Clean up in afterAll
```

## Test Organization Rules

1. Each test file tests ONE module/service/component
2. Use `describe` blocks to group by method or behavior
3. Test names follow: `it('should <expected behavior> when <condition>')`
4. Arrange-Act-Assert pattern in every test
5. No test interdependencies — each test is independently runnable
6. Avoid `beforeEach` side effects that leak between tests

## Running Tests

```bash
# All unit tests
pnpm test

# Specific package
pnpm -C apps/api test

# With coverage
pnpm test -- --coverage

# Integration tests (requires Docker)
pnpm test:integration

# E2E tests
pnpm test:e2e

# Property tests only
pnpm test -- --grep "prop"
```
