/**
 * `RatesModule` — NestJS module for the rates subsystem
 * (tasks 19.1 – 19.5, 19.9, 19.10).
 *
 * Design refs:
 *   - §3.3 — the module owns `RateResolverService` (the
 *     `IRateResolver` port the quoting engine consumes) + the
 *     backoffice CRUD surface for margin policies and the three
 *     override tables. Rate cards themselves continue to live
 *     under `CarriersModule`; this module exposes a thin HTTP
 *     surface on top.
 *   - §4.2 — module layout (`src/modules/rates/`).
 *
 * Dependency chain:
 *   - `PrismaModule` (global) — all repositories.
 *   - `AuditModule` + `RedisModule` (global) — audit + cache.
 *   - `AccountsModule` — `AccountService.ancestorsOf(accountId)`
 *     for the ltree walk.
 *   - `CarriersModule` — `CarrierCatalogService.findByCode(...)`
 *     for the resolver + `CarrierRateCardService` for the
 *     backoffice card CRUD endpoint.
 *   - `PermissionsModule` — `@RequirePermission(...)` decorators
 *     on every controller handler.
 */

import { Module } from '@nestjs/common';

import { AccountsModule } from '../accounts/accounts.module';
import { CarriersModule } from '../carriers/carriers.module';
import { PermissionsModule } from '../permissions/permissions.module';

import { MarginPoliciesController } from './controllers/margin-policies.controller';
import { RateCardsController } from './controllers/rate-cards.controller';
import { RateOverridesController } from './controllers/rate-overrides.controller';
import { MarginPolicyRepository } from './repositories/margin-policy.repository';
import { RateOverrideRepository } from './repositories/rate-override.repository';
import { MarginPolicyService } from './services/margin-policy.service';
import { RateCacheService } from './services/rate-cache.service';
import { RateOverrideService } from './services/rate-override.service';
import { RateResolverService } from './services/rate-resolver.service';

@Module({
  imports: [AccountsModule, CarriersModule, PermissionsModule],
  controllers: [
    RateCardsController,
    MarginPoliciesController,
    RateOverridesController,
  ],
  providers: [
    // Repositories
    MarginPolicyRepository,
    RateOverrideRepository,
    // Services
    RateCacheService,
    MarginPolicyService,
    RateOverrideService,
    RateResolverService,
  ],
  exports: [
    RateResolverService,
    RateCacheService,
    MarginPolicyService,
    RateOverrideService,
    MarginPolicyRepository,
    RateOverrideRepository,
  ],
})
export class RatesModule {}
