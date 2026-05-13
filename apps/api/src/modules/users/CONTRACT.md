# `src/modules/users` — public contract

This is the surface the rest of the API depends on. Anything *not*
listed here is internal and can change without notice. Breaking
changes land as a new entry under [Changelog](#changelog).

## Exports (via `./index.ts`)

```ts
// Module
export { UsersModule } from './users.module';

// Orchestrator services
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

// Repositories (used by rate overrides + permission materializer)
export {
  InvitationRepository,
  mintInvitationToken,
  hashInvitationToken,
} from './repositories/invitation.repository';

export { UserGroupRepository } from './repositories/user-group.repository';

export { UsersModuleUserRepository } from './repositories/user.repository';

// Domain value types
export type {
  Invitation,
  InvitationAcceptResult,
  UserGroup,
  UserGroupMember,
  UserGroupWithMembers,
  UserSummary,
} from './domain/user-types';

// Typed errors (matched via `instanceof`, mapped by the HTTP filter)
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

// DTO schemas + classes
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

// HTTP controllers (Nest instantiates them; exported for test scaffolding)
export { InvitationsController } from './controllers/invitations.controller';
export { UsersController } from './controllers/users.controller';
export { UserGroupsController } from './controllers/user-groups.controller';
```

## `InvitationService`

```ts
class InvitationService {
  invite(input: {
    actor: InviteActor;
    accountId: string;
    email: string;
    rolesToGrant?: readonly string[];
    accountDisplayName?: string;
    inviterDisplayName?: string;
  }): Promise<InviteResult>;

  accept(input: {
    token: string;
    password: string;
    displayName: string;
  }): Promise<InvitationAcceptResult>;

  resend(input: {
    invitationId: string;
    actor: InviteActor;
    inviterDisplayName?: string;
    accountDisplayName?: string;
  }): Promise<{ invitation: Invitation }>;

  revoke(input: {
    invitationId: string;
    actor: InviteActor;
  }): Promise<{ invitationId: string }>;
}
```

### Behaviour guarantees

- **Transactional.** `invite`, `accept`, `resend`, and `revoke` run
  their domain writes and their `audit_log` row inside the same
  `prisma.$transaction`. A mailer failure after COMMIT does not
  roll the write back; a mailer failure before COMMIT does.
- **Token opacity.** The raw token only travels inside the
  invitation email URL. The DB stores the SHA-256 hex digest. A
  fresh token is a 32-byte random (`base64url`).
- **Enumeration resistance.** Unknown / expired / revoked accept
  attempts all surface HTTP 400 with distinct error codes but the
  same response envelope. Already-accepted tokens surface HTTP 409.
- **TTL.** A new invitation expires `INVITATION_TTL_DAYS` (7) days
  after minting. Resend rotates the token *and* the expiry.
- **Idempotent revoke.** Revoking an already-revoked invitation
  returns success without a second audit row.

### Error contract

| Scenario                                    | Exception                          | HTTP | Code                           |
| ------------------------------------------- | ---------------------------------- | ---- | ------------------------------ |
| Token unknown                               | `InvitationNotFoundError`          | 400  | `INVITATION_NOT_FOUND`         |
| Token expired / revoked                     | `InvitationExpiredError`           | 400  | `INVITATION_EXPIRED`           |
| Token already accepted                      | `InvitationAlreadyAcceptedError`   | 409  | `INVITATION_ALREADY_ACCEPTED`  |
| Email already bound to a verified user      | `UserEmailTakenError`              | 409  | `USER_EMAIL_TAKEN`             |

## `UserLifecycleService`

```ts
class UserLifecycleService {
  disable(input: {
    userId: string;
    actor: UserLifecycleActor;
    reason?: string;
  }): Promise<UserLifecycleResult>;

  enable(input: {
    userId: string;
    actor: UserLifecycleActor;
    reason?: string;
  }): Promise<UserLifecycleResult>;
}
```

### Behaviour guarantees

- **Atomic lifecycle flip + permVersion bump.** The repository
  updates `disabledAt` and increments `permVersion` in the same SQL
  statement. The permission guard's freshness check fails any
  outstanding access JWT on the next request.
- **Refresh-token revocation.** `disable` and `enable` both call
  `RefreshTokenService.revokeAllForUser` inside the same
  transaction. A re-enabled user cannot silently revive a prior
  session from a cookie issued before the disable.
- **Explicit conflicts.** Disable on an already-disabled user
  surfaces HTTP 409 `USER_DISABLED`; enable on an already-enabled
  user surfaces HTTP 409 `USER_ALREADY_ENABLED`. Callers that want
  silent idempotency catch the error.

### Error contract

| Scenario                                 | Exception                  | HTTP | Code                   |
| ---------------------------------------- | -------------------------- | ---- | ---------------------- |
| User id unknown                          | `UserNotFoundError`        | 404  | `USER_NOT_FOUND`       |
| Disable attempted on a disabled user     | `UserAlreadyDisabledError` | 409  | `USER_DISABLED`        |
| Enable attempted on an enabled user      | `UserAlreadyEnabledError`  | 409  | `USER_ALREADY_ENABLED` |

## `UserGroupService`

```ts
class UserGroupService {
  create(input: {
    actor: UserGroupActor;
    accountId: string;
    name: string;
    description: string | null;
  }): Promise<UserGroup>;

  update(input: {
    actor: UserGroupActor;
    groupId: string;
    patch: { name?: string; description?: string | null };
  }): Promise<UserGroup>;

  delete(input: {
    actor: UserGroupActor;
    groupId: string;
  }): Promise<{ groupId: string }>;

  addMember(input: {
    actor: UserGroupActor;
    groupId: string;
    userId: string;
  }): Promise<UserGroupMember>;

  removeMember(input: {
    actor: UserGroupActor;
    groupId: string;
    userId: string;
  }): Promise<{ removed: boolean }>;

  findById(input: { groupId: string }): Promise<UserGroupWithMembers>;
}
```

### Behaviour guarantees

- **Account-scoped uniqueness.** `(accountId, name)` is a DB
  unique index. The service pre-checks before every insert so
  the error envelope carries the meaningful detail instead of a
  raw Prisma `P2002`.
- **Same-account membership only.** `addMember` rejects attaching
  a user whose `accountId` differs from the group's `accountId`
  with `USER_CROSS_ACCOUNT_FORBIDDEN` (HTTP 403).
- **Idempotent edges.** `addMember` on an existing edge is a
  no-op at the DB layer; `removeMember` on a missing edge
  returns `{ removed: false }` without writing an audit row.
- **Cascade on delete.** Deleting a group cascades its member
  rows via FK. The service emits one `user_group.deleted`
  audit row; it does not fan out per-member audit rows.

### Error contract

| Scenario                                     | Exception                          | HTTP | Code                              |
| -------------------------------------------- | ---------------------------------- | ---- | --------------------------------- |
| Duplicate `(accountId, name)` on create/rename | `UserGroupNameConflictError`     | 409  | `USER_GROUP_NAME_CONFLICT`        |
| Group id unknown                             | `UserGroupNotFoundError`           | 404  | `USER_GROUP_NOT_FOUND`            |
| Adding a user from a different account       | `UserCrossAccountForbiddenError`   | 403  | `USER_CROSS_ACCOUNT_FORBIDDEN`    |
| User id unknown on add-member                | `UserNotFoundError`                | 404  | `USER_NOT_FOUND`                  |

## Audit actions

Every mutation writes one `audit_log` row with one of these
actions, inside the same PG transaction as the domain write:

| Action                          | Written by                              |
| ------------------------------- | --------------------------------------- |
| `user.invited`                  | `InvitationService.invite`              |
| `user.invitation.accepted`     | `InvitationService.accept`              |
| `user.invitation.resent`       | `InvitationService.resend`              |
| `user.invitation.revoked`      | `InvitationService.revoke`              |
| `user.disabled`                 | `UserLifecycleService.disable`          |
| `user.enabled`                  | `UserLifecycleService.enable`           |
| `user_group.created`            | `UserGroupService.create`               |
| `user_group.updated`            | `UserGroupService.update`               |
| `user_group.deleted`            | `UserGroupService.delete`               |
| `user_group.member.added`       | `UserGroupService.addMember`            |
| `user_group.member.removed`     | `UserGroupService.removeMember`         |

## Permission requirements

Controllers enforce these; any caller bypassing the HTTP layer
must enforce them at the service layer.

| Method / route                                                | Required permission       |
| ------------------------------------------------------------- | ------------------------- |
| `POST /users/invite`                                          | `user.invite`             |
| `POST /users/invitations/:id/accept`                          | *(public — token is the credential)* |
| `POST /users/invitations/:id/resend`                          | `user.invite`             |
| `POST /users/invitations/:id/revoke`                          | `user.invite`             |
| `GET /users`                                                  | `user.invite`             |
| `GET /users/:id`                                              | `user.invite`             |
| `POST /users/:id/disable`                                     | `user.disable`            |
| `POST /users/:id/enable`                                      | `user.disable`            |
| `GET /user-groups`, `GET /user-groups/:id`                    | `user.group.manage`       |
| `POST /user-groups`, `PATCH /user-groups/:id`                 | `user.group.manage`       |
| `DELETE /user-groups/:id`                                     | `user.group.manage`       |
| `POST /user-groups/:id/members`                               | `user.group.manage`       |
| `DELETE /user-groups/:id/members/:userId`                     | `user.group.manage`       |

## Stability

Additive changes — new optional input fields on `InviteActor`,
`UserLifecycleActor`, or `UserGroupActor`; new fields on
`UserSummary` / `Invitation` / `UserGroup`; new audit action
suffixes — are backward compatible.

Breaking changes include: renaming / removing any exported
symbol, changing an error's `code`, changing a required
permission code, changing the audit action string for an
existing mutation, changing the `INVITATION_TTL_DAYS` constant.

## Changelog

- **2026-05-13** — Initial public contract.
  - Barrel: `UsersModule`, `InvitationService`,
    `UserLifecycleService`, `UserGroupService`, their repositories,
    domain types, typed errors, DTOs.
  - HTTP: `POST /users/invite`, `POST /users/invitations/:id/{accept,resend,revoke}`,
    `GET /users`, `GET /users/:id`, `POST /users/:id/{disable,enable}`,
    `GET /user-groups`, `GET /user-groups/:id`,
    `POST /user-groups`, `PATCH /user-groups/:id`, `DELETE /user-groups/:id`,
    `POST /user-groups/:id/members`, `DELETE /user-groups/:id/members/:userId`.
