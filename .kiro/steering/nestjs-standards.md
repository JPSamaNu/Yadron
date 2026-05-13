# NestJS Standards

How we write backend code in `apps/api/`. Every backend module follows these patterns.

## Module Structure (Canonical)

Every module under `apps/api/src/modules/<name>/` follows this layout:

```
modules/<name>/
├── <name>.module.ts          # NestJS module definition
├── controllers/              # HTTP adapters (thin — validate, delegate, respond)
├── services/                 # Use-case / application services (orchestration)
├── domain/                   # Pure domain: entities, value objects, ports, business rules
├── repositories/             # Data access (Prisma wrappers, TenantScopedRepository)
├── workers/                  # BullMQ processors (async jobs)
├── dto/                      # Request/response shapes (class-validator decorated)
├── decorators/               # Module-specific decorators (rare)
├── guards/                   # Module-specific guards (rare)
├── events/                   # Event payload types, topic constants
├── tests/
│   ├── unit/                 # *.spec.ts
│   ├── integration/          # *.int-spec.ts
│   └── property/             # *.prop.spec.ts
├── index.ts                  # PUBLIC API — re-exports ONLY what other modules may use
├── CONTRACT.md               # Changelog of breaking interface changes
└── README.md                 # Responsibility, public API, invariants, open questions
```

### Required files for every module

- `<name>.module.ts` — NestJS `@Module()` definition
- `index.ts` — public exports (the ONLY import path other modules may use)
- `CONTRACT.md` — records breaking changes to the module's public API
- `README.md` — describes responsibility, public surface, known invariants

## Service Patterns

### Application services (orchestrators)

```typescript
@Injectable()
export class ShipmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly balanceService: BalanceService,
    private readonly outbox: OutboxPublisherService,
    private readonly auditLogger: AuditLoggerService,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** @description Purchase a label from a confirmed quote option. */
  async purchaseLabel(userId: UserId, quoteOptionId: Uuid): Promise<Result<Shipment, DomainError>> {
    return this.prisma.$transaction(async (tx) => {
      // All writes inside a single transaction
      // Outbox event inserted in the same tx
    });
  }
}
```

Rules:
- Services are `@Injectable()` and receive dependencies via constructor injection.
- Use `Result<T, E>` for expected failures; throw only for unexpected/unrecoverable.
- Inject `Clock` (not `new Date()`) for testability.
- Inject `PrismaService` for transactions; pass `tx` to repositories.

### Domain services (pure logic)

```typescript
// No @Injectable — pure function or class with no I/O
export function resolvePermission(
  user: UserWithRoles,
  code: PermissionCode,
  now: Date,
): PermissionDecision { ... }
```

- Domain logic lives in `domain/` — no NestJS decorators, no Prisma, no I/O.
- Testable with plain unit tests (no DI container needed).

## Repository Patterns

### TenantScopedRepository (base class)

Every repository accessing tenant-scoped data extends this:

```typescript
export abstract class TenantScopedRepository<TEntity> {
  constructor(protected readonly prisma: PrismaService) {}

  protected scopedFindMany(scope: DataScopeContext, filters: object): Promise<TEntity[]> {
    const accountIds = this.resolveAccountIds(scope);
    return this.prisma.<model>.findMany({
      where: { ...(accountIds ? { accountId: { in: accountIds } } : {}), ...filters },
    });
  }

  private resolveAccountIds(scope: DataScopeContext): string[] | null {
    switch (scope.kind) {
      case 'OWN': return [scope.ownerAccountId];
      case 'ACCOUNT': return [scope.accountId];
      case 'SUBTREE': return scope.subtreeIds;
      case 'GLOBAL': return null; // no filter
    }
  }
}
```

- **Bypassing this base class to access a tenant-scoped table directly is a lint error.**
- The `DataScopeContext` comes from the resolved permission decision.

### Prisma usage rules

- Use Prisma Client for all standard queries.
- Use `$queryRaw` with tagged template literals for PostgreSQL-specific needs (ltree, CTEs).
- **Never** string-concatenate SQL. Always parameterized.
- Use `$transaction()` for multi-step writes. Pass `tx` to all participants.
- Prefer `include` over separate queries (N+1 prevention). ESLint rule `prefer-prisma-include`.

## Guard & Decorator Patterns

### Global guards (applied to every route)

1. **`JwtGuard`** — validates access token, attaches `UserContext` to request.
2. **`PermissionGuard`** — reads `@RequirePermission(code)` metadata, calls resolver.
3. **`CsrfGuard`** — validates `X-CSRF-Token` header on mutating requests.

### @RequirePermission decorator

```typescript
@Controller('shipments')
export class ShipmentsController {
  @Post('purchase')
  @RequirePermission('shipment.label.purchase')
  async purchase(@Body() dto: PurchaseLabelDto, @CurrentUser() user: UserContext) { ... }
}
```

- **Every controller method MUST have `@RequirePermission(code)`.**
- A method without the decorator fails at application startup (boot-time validation).
- This prevents "forgot to protect a route" by construction.

### @CurrentUser decorator

```typescript
export const CurrentUser = createParamDecorator(
  (data: unknown, ctx: ExecutionContext): UserContext => {
    const request = ctx.switchToHttp().getRequest();
    return request.user; // Attached by JwtGuard
  },
);
```

`UserContext` contains: `userId`, `accountId`, `permVersion`, `scope`.

## DTO Validation

- Use `class-validator` decorators on every DTO field.
- Use `class-transformer` for type coercion where needed.
- Validation pipe is global — invalid input returns 400 before reaching the service.
- Use `zod` only for external webhook payloads (untrusted shape).

```typescript
export class PurchaseLabelDto {
  @IsUUID()
  quoteOptionId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  notes?: string;
}
```

## Testing Patterns

| Layer | What to test | Tool |
|-------|-------------|------|
| Domain (`domain/`) | Pure logic, invariants | Vitest unit tests |
| Services | Orchestration, error paths | Vitest + mocked repos |
| Repositories | Data access contracts | Vitest + Testcontainers (real PG) |
| Controllers | HTTP layer (thin) | Vitest + supertest |
| Workers | Job processing | Vitest + mocked dependencies |
| Properties | Mathematical/logical invariants | fast-check |

- Integration tests use real PostgreSQL via Testcontainers — no DB mocks.
- Inject `FixedClock` for time-dependent tests.
- Use `msw` for external HTTP API mocking (carrier SDKs, PAC APIs).

## Error Handling

- Services throw `DomainError` subclasses (or return `Result.err()`).
- Global `HttpExceptionFilter` catches and maps to the API error envelope.
- HTTP status mapping is centralized in the filter — controllers never set status codes manually.
- 5xx errors log full stack with `traceId`; 4xx errors log at debug level.
- External SDK errors are caught and wrapped into module-specific error classes (e.g., `CarrierError`).

## Request Lifecycle

```
Request → Fastify → Helmet → Rate Limiter → JwtGuard → CsrfGuard
  → PermissionGuard → ValidationPipe → Controller → Service → Repository
  → Response (or HttpExceptionFilter on error)
```

## OpenAPI Decorators

- Use `@nestjs/swagger` decorators on controllers for auto-generated docs.
- `@ApiTags`, `@ApiOperation`, `@ApiResponse` on every endpoint.
- Schema exposed at `GET /api/v1/openapi.json`.
- Frontend client generated from this schema via `openapi-typescript-codegen`.

## Transaction Patterns

```typescript
// Single-transaction pattern for writes with side effects
async purchaseLabel(userId: UserId, quoteOptionId: Uuid) {
  return this.prisma.$transaction(async (tx) => {
    const option = await tx.quoteOption.findUniqueOrThrow({ where: { id: quoteOptionId } });
    // validate...
    await this.balanceService.debitInTx(tx, { accountId, amount, idempotencyKey });
    const shipment = await tx.shipment.create({ data: { ... } });
    await this.outbox.insert(tx, { topic: 'shipment.requested_label', payload: { shipmentId: shipment.id } });
    return shipment;
  });
}
```

- All writes that produce side effects use the outbox pattern (same transaction).
- `idempotencyKey` prevents duplicate processing on retries.
