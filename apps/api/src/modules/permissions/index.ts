/**
 * Public barrel for the `src/modules/permissions` module
 * (tasks 9.1 / 9.2 / 9.5 / 9.6 / 9.7 / 9.9 / 9.10 + 22.1 – 22.5).
 *
 * Feature modules import the permission catalog, system roles, the
 * pure resolver, the orchestrator service, the guard, the
 * tenant-scope helper, the decorators, and now the admin CRUD
 * surfaces through this barrel — never from the file-level paths —
 * so the `boundaries/no-private` ESLint rule (requirement 29.2)
 * keeps the module surface intentionally small.
 *
 * Design refs: §1.8, §1.9, §2.4, §3.4, §4.2.
 */

export {
  PERMISSION_CATALOG,
  SYSTEM_ROLES,
  MX_COUNTRY,
  MXN_CURRENCY,
  ES_MX_LOCALE,
} from './domain/permission-catalog';

export type {
  PermissionCatalogEntry,
  PermissionCode,
  DataScope,
  SystemRoleSeed,
  CountrySeed,
  CurrencySeed,
  LocaleSeed,
} from './domain/permission-catalog';

export { resolvePermission } from './domain/permission-resolver';

export type {
  PermissionEffect,
  PermissionReason,
  PermissionDecision,
  PermissionResolverInput,
  ResolverUser,
  ResolverRoleGrant,
  ResolverUserOverride,
} from './domain/permission-resolver';

export { PermissionsModule } from './permissions.module';

export {
  PermissionCacheService,
  PERMISSION_CACHE_KEY_PREFIX,
  type CachedPermissionState,
} from './services/permission-cache.service';

export {
  PermissionMaterializerService,
  PermissionUserNotFoundError,
  type MaterializedPermissionState,
} from './services/permission-materializer.service';

export {
  PermissionResolverService,
  DEFAULT_CACHE_TTL_SECONDS,
  MAX_CACHE_TTL_SECONDS,
} from './services/permission-resolver.service';

export {
  RequirePermission,
  PERMISSION_METADATA_KEY,
} from './decorators/require-permission.decorator';

export {
  RequireAuth,
  REQUIRE_AUTH_METADATA_KEY,
} from './decorators/require-auth.decorator';

export {
  CurrentUser,
  type UserContext,
} from './decorators/current-user.decorator';

export {
  PermissionGuard,
  PermissionDeniedError,
} from './guards/permission.guard';

export {
  TenantScope,
  TenantScopeViolationError,
  ltreeLabelForAccountId,
  type DataScopedPrincipal,
  type TenantScopeWhereFragment,
} from './repositories/tenant-scoped.repository';

export {
  MeController,
  type MePermissionEntry,
  type MePermissionsResponse,
} from './controllers/me.controller';

// ---------------------------------------------------------------------------
// Admin surface (tasks 22.1 – 22.5)
// ---------------------------------------------------------------------------

export { RoleRepository } from './repositories/role.repository';
export { RolePermissionRepository } from './repositories/role-permission.repository';
export { UserRoleRepository } from './repositories/user-role.repository';
export { UserPermissionRepository } from './repositories/user-permission.repository';

export { RoleService, type RoleActor } from './services/role.service';
export { RolePermissionsService } from './services/role-permissions.service';
export { UserRolesService } from './services/user-roles.service';
export { UserPermissionsService } from './services/user-permissions.service';
export { EffectivePermissionsService } from './services/effective-permissions.service';

export { RolesController } from './controllers/roles.controller';
export { RolePermissionsController } from './controllers/role-permissions.controller';
export { UserRolesController } from './controllers/user-roles.controller';
export { UserPermissionsController } from './controllers/user-permissions.controller';
export { EffectivePermissionsController } from './controllers/effective-permissions.controller';

export type {
  EffectivePermissionEntry,
  EffectivePermissionsResponse,
  RolePermissionGrant,
  RoleSummary,
  RoleWithPermissions,
  UserPermissionOverride,
  UserRoleAssignment,
} from './domain/admin-types';

export {
  PermissionCodeUnknownError,
  RoleCodeConflictError,
  RoleInUseError,
  RoleIsSystemError,
  RoleNotFoundError,
  UserPermissionExpiryInvalidError,
  UserPermissionNotFoundError,
} from './domain/admin-errors';

export {
  AssignUserRoleDto,
  AssignUserRoleSchema,
  type AssignUserRoleInput,
} from './dto/user-role.dto';

export {
  CreateRoleDto,
  CreateRoleSchema,
  UpdateRoleDto,
  UpdateRoleSchema,
  SetRolePermissionsDto,
  SetRolePermissionsSchema,
  type CreateRoleInput,
  type UpdateRoleInput,
  type SetRolePermissionsInput,
} from './dto/role.dto';

export {
  UpsertUserPermissionDto,
  UpsertUserPermissionSchema,
  type UpsertUserPermissionInput,
} from './dto/user-permission.dto';
