/**
 * Public barrel for the `src/modules/rates` module
 * (tasks 19.1 – 19.5, 19.9, 19.10).
 *
 * Design refs:
 *   - §3.3 — the module exposes `RateResolverService` (implementing
 *     the `IRateResolver` port the quoting engine consumes), the
 *     margin-policy + rate-override CRUD services, the cache
 *     service with per-user / per-tenant version bumps, and the
 *     backoffice controllers.
 *   - §1.8 / §5 — every consumer imports from this barrel.
 *
 * Requirement refs: 29.2 (module boundaries),
 * 29.8 / 29.9 (`CONTRACT.md` + `README.md` live alongside).
 */

export { RatesModule } from './rates.module';

// ---- Domain value types --------------------------------------------------

export type {
  EffectiveRate,
  EffectiveRateBasis,
  MarginPolicy,
  MarginPolicyKind,
  MarginTier,
} from './domain/margin-policy-types';

export type {
  AccountRateOverride,
  CreateOverrideBase,
  CreateOverrideInput,
  GroupRateOverride,
  RateOverrideBase,
  RateOverrideRecord,
  RateOverrideTarget,
  TierRowShape,
  UpdateOverridePatch,
  UserRateOverride,
} from './domain/rate-override-types';

// ---- Pure-function helpers -----------------------------------------------

export {
  applyMargin,
  computeMargin,
  passthroughMargin,
  EmptyTiersError,
  TierNotFoundError,
} from './domain/apply-margin';

// ---- Services ------------------------------------------------------------

export {
  RateResolverService,
  type ResolveEffectiveRateInput,
} from './services/rate-resolver.service';

export {
  RateCacheService,
  RATE_CACHE_KEY_PREFIX,
  RATE_CACHE_TTL_SECONDS,
  weightBracketKey,
} from './services/rate-cache.service';

export {
  MarginPolicyService,
  type CreateMarginPolicyServiceInput,
  type UpdateMarginPolicyServiceInput,
} from './services/margin-policy.service';

export {
  RateOverrideService,
  type CreateOverrideServiceInput,
  type DeleteOverrideServiceInput,
  type UpdateOverrideServiceInput,
} from './services/rate-override.service';

// ---- Repositories --------------------------------------------------------

export {
  MarginPolicyRepository,
  type CreateMarginPolicyInput,
  type MarginPolicyRow,
  type UpdateMarginPolicyPatch,
} from './repositories/margin-policy.repository';

export { RateOverrideRepository } from './repositories/rate-override.repository';

// ---- DTOs ----------------------------------------------------------------

export {
  CreateMarginPolicyDto,
  CreateMarginPolicySchema,
  UpdateMarginPolicyDto,
  UpdateMarginPolicySchema,
  type CreateMarginPolicyInput as CreateMarginPolicyDtoInput,
  type UpdateMarginPolicyInput as UpdateMarginPolicyDtoInput,
} from './dto/margin-policy.dto';

export {
  CreateRateOverrideDto,
  CreateRateOverrideSchema,
  UpdateRateOverrideDto,
  UpdateRateOverrideSchema,
  CreateAccountRateOverrideSchema,
  CreateGroupRateOverrideSchema,
  CreateUserRateOverrideSchema,
  type CreateRateOverrideInput,
  type UpdateRateOverrideInput,
} from './dto/rate-override.dto';

export {
  CreateRateCardDto,
  CreateRateCardSchema,
  CreateRateRowDto,
  CreateRateRowSchema,
  type CreateRateCardInput,
  type CreateRateRowInput,
} from './dto/rate-card.dto';

export {
  MarginShapeSchema,
  validateMarginShape,
} from './dto/margin-shape.schema';

// ---- Controllers (Nest instantiates them; exported for test scaffolding) -

export { RateCardsController } from './controllers/rate-cards.controller';
export { MarginPoliciesController } from './controllers/margin-policies.controller';
export { RateOverridesController } from './controllers/rate-overrides.controller';
