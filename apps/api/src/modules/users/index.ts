/**
 * Public barrel for the `src/modules/users` module (tasks 16.1 – 16.4).
 *
 * Design refs:
 *   - §3.2 — documented public surface: `InvitationService`,
 *     `UserLifecycleService`, `UserGroupService`, their supporting
 *     repositories, domain types, and typed errors.
 *   - §1.8 / §5 — the `boundaries/no-private` ESLint rule forbids
 *     imports that reach inside a module's folder structure; every
 *     consumer imports from this barrel.
 *
 * Requirement refs: 29.2 (module boundaries), 29.8 / 29.9
 * (`CONTRACT.md` + `README.md` live alongside the barrel).
 */

export { UsersModule } from './users.module';

// ---- services (orchestration) ---------------------------------------------

export {
  InvitationService,
  INVITATION_TTL_DAYS,
  type InviteActor,
  type InviteResult,
} from './services/invitation.service';

export {
  UserLifecycleService,
  type UserLifecycleActor,
  type UserLifecycleResult,
} from './services/user-lifecycle.service';

export {
  UserGroupService,
  type UserGroupActor,
} from './services/user-group.service';

// ---- repositories (read surfaces rate-overrides / permission subsystems
// reuse) --------------------------------------------------------------------

export {
  InvitationRepository,
  mintInvitationToken,
  hashInvitationToken,
} from './repositories/invitation.repository';

export { UserGroupRepository } from './repositories/user-group.repository';

export { UsersModuleUserRepository } from './repositories/user.repository';

// ---- domain value types ---------------------------------------------------

export type {
  Invitation,
  InvitationAcceptResult,
  UserGroup,
  UserGroupMember,
  UserGroupWithMembers,
  UserSummary,
} from './domain/user-types';

// ---- typed errors ---------------------------------------------------------

export {
  InvitationAlreadyAcceptedError,
  InvitationExpiredError,
  InvitationNotFoundError,
  UserAlreadyDisabledError,
  UserAlreadyEnabledError,
  UserCrossAccountForbiddenError,
  UserEmailTakenError,
  UserGroupNameConflictError,
  UserGroupNotFoundError,
  UserNotFoundError,
} from './domain/errors';

// ---- DTO schemas + classes ------------------------------------------------

export {
  AcceptInvitationDto,
  AcceptInvitationSchema,
  type AcceptInvitationInput,
} from './dto/accept-invitation.dto';

export {
  InviteUserDto,
  InviteUserSchema,
  type InviteUserInput,
} from './dto/invite-user.dto';

export {
  CreateUserGroupDto,
  CreateUserGroupSchema,
  UpdateUserGroupDto,
  UpdateUserGroupSchema,
  UserGroupMembershipDto,
  UserGroupMembershipSchema,
  type CreateUserGroupInput,
  type UpdateUserGroupInput,
  type UserGroupMembershipInput,
} from './dto/user-group.dto';

// ---- controllers (Nest instantiates them; exported for tests) -------------

export { InvitationsController } from './controllers/invitations.controller';
export { UsersController } from './controllers/users.controller';
export { UserGroupsController } from './controllers/user-groups.controller';
