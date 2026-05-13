/**
 * Global `PermissionsModule` — wires the cache, materializer,
 * resolver, guard, and admin surface for the platform's
 * authorization layer (tasks 9.5 + 9.6 + 22.1 – 22.5).
 *
 * Design refs:
 *   - §1.9 — permissions are a cross-cutting concern every feature
 *     module consumes.
 *   - §3.4 — the guard is registered as an `APP_GUARD` so every
 *     HTTP handler is covered by default; controllers opt in with
 *     `@RequirePermission(code)` and opt out by simply omitting the
 *     decorator (public routes like `/healthz`, `/auth/*`).
 *   - §4.2 — the module sits under `src/modules/permissions/`; the
 *     pure resolver + catalog live in `domain/`, Nest-aware services
 *     in `services/`, decorators in `decorators/`, the guard in
 *     `guards/`, admin controllers in `controllers/`.
 *
 * `@Global()` mirrors `AuthModule` / `AuditModule` — any feature
 * module can inject {@link PermissionResolverService} or depend on
 * the ambient guard without re-importing this module. Keeping the
 * authorization surface global is deliberate: the guard's coverage
 * should be an invariant, not a per-feature import decision.
 *
 * Admin surface (task 22.x) exposes CRUD over roles, role-permission
 * assignment, user-role membership, per-user overrides, and an
 * effective-permission preview endpoint. Every admin mutation
 * funnels through a service that audits the before/after snapshot
 * and bumps `permVersion` inside the same Prisma transaction.
 */

import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { ClockModule } from '../../core/clock/clock.module';
import { AuthModule } from '../auth/auth.module';

import { EffectivePermissionsController } from './controllers/effective-permissions.controller';
import { MeController } from './controllers/me.controller';
import { RolePermissionsController } from './controllers/role-permissions.controller';
import { RolesController } from './controllers/roles.controller';
import { UserPermissionsController } from './controllers/user-permissions.controller';
import { UserRolesController } from './controllers/user-roles.controller';
import { PermissionGuard } from './guards/permission.guard';
import { RolePermissionRepository } from './repositories/role-permission.repository';
import { RoleRepository } from './repositories/role.repository';
import { UserPermissionRepository } from './repositories/user-permission.repository';
import { UserRoleRepository } from './repositories/user-role.repository';
import { EffectivePermissionsService } from './services/effective-permissions.service';
import { PermissionCacheService } from './services/permission-cache.service';
import { PermissionMaterializerService } from './services/permission-materializer.service';
import { PermissionResolverService } from './services/permission-resolver.service';
import { RolePermissionsService } from './services/role-permissions.service';
import { RoleService } from './services/role.service';
import { UserPermissionsService } from './services/user-permissions.service';
import { UserRolesService } from './services/user-roles.service';

@Global()
@Module({
  imports: [ClockModule, AuthModule],
  controllers: [
    MeController,
    RolesController,
    RolePermissionsController,
    UserRolesController,
    UserPermissionsController,
    EffectivePermissionsController,
  ],
  providers: [
    // Resolution stack (tasks 9.5 / 9.6).
    PermissionCacheService,
    PermissionMaterializerService,
    PermissionResolverService,
    PermissionGuard,
    { provide: APP_GUARD, useClass: PermissionGuard },

    // Admin repositories (tasks 22.1 – 22.4).
    RoleRepository,
    RolePermissionRepository,
    UserRoleRepository,
    UserPermissionRepository,

    // Admin services (tasks 22.1 – 22.5).
    RoleService,
    RolePermissionsService,
    UserRolesService,
    UserPermissionsService,
    EffectivePermissionsService,
  ],
  exports: [
    PermissionCacheService,
    PermissionMaterializerService,
    PermissionResolverService,
    PermissionGuard,

    RoleRepository,
    RolePermissionRepository,
    UserRoleRepository,
    UserPermissionRepository,

    RoleService,
    RolePermissionsService,
    UserRolesService,
    UserPermissionsService,
    EffectivePermissionsService,
  ],
})
export class PermissionsModule {}
