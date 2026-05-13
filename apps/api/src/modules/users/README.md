# `src/modules/users`

Sub-user lifecycle for the Yadron API — invitations, disable /
re-enable, and account-scoped groups. Tasks 16.1 – 16.4
(`P1.2` in the spec).

## Responsibility

- Mint **single-use invitations** (token emailed to the invitee)
  and consume them to create `User` rows at accept time.
- **Disable** and **re-enable** a sub-user, flipping `disabledAt`
  and bumping `permVersion` atomically, and revoking every active
  refresh token so a stale cookie cannot silently resume a session.
- Maintain **account-scoped groups** — the target of bulk
  permission grants and rate overrides — with
  `(accountId, name)` uniqueness.
- Emit `audit_log` rows on every mutation (see [CONTRACT.md](./CONTRACT.md)
  for the full action list).

## What lives here

| File                                                  | Role                                                                 |
| ----------------------------------------------------- | -------------------------------------------------------------------- |
| `users.module.ts`                                     | Nest module wiring. Exports services, repositories, controllers.     |
| `controllers/invitations.controller.ts`               | HTTP surface for `/users/invite`, accept, resend, revoke.            |
| `controllers/users.controller.ts`                     | HTTP surface for list / get / disable / enable.                      |
| `controllers/user-groups.controller.ts`               | HTTP surface for group CRUD + membership edges.                      |
| `services/invitation.service.ts`                      | Orchestrator for invite → email → accept → User create.              |
| `services/user-lifecycle.service.ts`                  | Disable / enable flow: permVersion bump + refresh revocation.        |
| `services/user-group.service.ts`                      | Group CRUD and membership edits with audit fan-out.                  |
| `repositories/invitation.repository.ts`               | Prisma wrapper over the `invitation` table.                          |
| `repositories/user.repository.ts`                     | Tenant-scoped user reads + lifecycle writes (`UsersModuleUserRepository`). |
| `repositories/user-group.repository.ts`               | Prisma wrapper for groups and `user_group_member` edges.             |
| `domain/user-types.ts`                                | Value types: `UserSummary`, `Invitation`, `UserGroup`, …             |
| `domain/errors.ts`                                    | Typed domain errors surfaced on negative paths.                      |
| `dto/*.dto.ts`                                        | Zod-backed request DTOs for the controllers.                         |
| `tests/unit/*.spec.ts`                                | Co-located unit tests (vitest).                                      |
| `index.ts`                                            | Public barrel — every consumer imports through this file.            |
| `CONTRACT.md`                                         | Changelog of breaking changes to the barrel.                         |

The persistence model lives in `prisma/schema.prisma::Invitation`,
`UserGroup`, and `UserGroupMember`; the migration
`prisma/migrations/20260513084822_users_invitations_groups/migration.sql`
installs:

- a unique index on `invitation.token_hash`,
- a unique index on `invitation(tenant_root_id, email)` scoped to
  outstanding rows,
- a composite unique `(account_id, name)` on `user_group`,
- a cascade delete from `user_group` → `user_group_member`.

## Usage

### Invite + accept

```ts
import { InvitationService } from '@/modules/users';

@Injectable()
export class AdminUsersService {
  constructor(private readonly invitations: InvitationService) {}

  async inviteOperator(
    actor: { userId: string; accountId: string; tenantRootId: string },
    email: string,
  ) {
    const { invitation } = await this.invitations.invite({
      actor,
      accountId: actor.accountId,
      email,
      rolesToGrant: ['operator'],
    });
    return invitation;
  }
}
```

The raw token is emailed to the invitee — the service never returns
it. Accept happens at the controller layer via
`POST /users/invitations/:id/accept` and requires no session
because the token is the credential.

### Disable + re-enable

```ts
import { UserLifecycleService } from '@/modules/users';

await lifecycle.disable({
  userId,
  actor,
  reason: 'terminación de contrato',
});

await lifecycle.enable({ userId, actor });
```

The lifecycle service:
1. Flips `disabledAt` and bumps `permVersion` atomically.
2. Revokes every active refresh token for the user.
3. Writes the `user.disabled` / `user.enabled` audit row in the
   same transaction.

### Groups

```ts
import { UserGroupService } from '@/modules/users';

const group = await groups.create({
  actor,
  accountId: actor.accountId,
  name: 'Operaciones MX',
  description: 'Equipo interno que opera guías',
});

await groups.addMember({ actor, groupId: group.id, userId });
```

Groups are the join target for rate overrides (`RateOverride.groupId`)
and for bulk permission grants. See the rates module for the
override flow.

## Invariants

- **Email uniqueness per tenant root.** `(tenant_root_id, email)` is
  the enforcement point; the invite path rejects conflicts with
  `USER_EMAIL_TAKEN` (HTTP 409) and the accept path revalidates
  inside the transaction.
- **Token opacity.** The raw invitation token only ever exists in
  the email URL. The DB stores the SHA-256 hex digest; rotating a
  token on resend overwrites the hash atomically.
- **Enumeration resistance on accept.** Unknown / expired / revoked
  tokens all surface HTTP 400 with distinct `code`s and an
  identical response envelope so an attacker cannot probe validity.
- **`permVersion` monotonicity.** Disable and enable each bump the
  counter by exactly one. Any access JWT signed before the bump
  fails the permission guard's freshness check on the next request.
- **Refresh-token invalidation on re-enable.** A user re-enabled
  after disable cannot resume a prior session from a stale cookie.
  The lifecycle service revokes the family even though disable
  already did — defense in depth against post-disable retroactive
  token writes.
- **Same-account membership.** `user_group_member` rows always
  connect a group and a user that share an `accountId`. The
  service rejects cross-account attaches with
  `USER_CROSS_ACCOUNT_FORBIDDEN` (HTTP 403).
- **Transactional audit.** Every mutation writes its audit row in
  the same `prisma.$transaction` as the domain write. A rollback
  leaves no ghost audit entry.

## Permissions

| Endpoint                                                     | Permission                |
| ------------------------------------------------------------ | ------------------------- |
| `POST /users/invite` / `resend` / `revoke`                   | `user.invite`             |
| `POST /users/invitations/:id/accept`                         | *public — token is the credential* |
| `GET /users`, `GET /users/:id`                               | `user.invite`             |
| `POST /users/:id/disable` / `enable`                         | `user.disable`            |
| `GET /user-groups`, `GET /user-groups/:id`                   | `user.group.manage`       |
| `POST /user-groups`, `PATCH /user-groups/:id`                | `user.group.manage`       |
| `DELETE /user-groups/:id`                                    | `user.group.manage`       |
| `POST /user-groups/:id/members`                              | `user.group.manage`       |
| `DELETE /user-groups/:id/members/:userId`                    | `user.group.manage`       |

## Mexican-Spanish vocabulary

- **Sub-usuario** is what the product surfaces as a sub-user;
  code keeps the English identifier `User` (rule §1 of
  `domain-glossary.md`).
- **Invitation** surfaces in UI as "invitación".
- **Grupo** is the user-facing word for `UserGroup`.

## Non-goals

- Hard-deleting a user. The model never deletes rows; disable is
  the canonical off-switch and retains audit history.
- MFA enrolment and password reset. Those live in the auth module.
- Role CRUD. Tenant role management lives in the permissions
  module; this module only assigns existing roles by `code` on
  invitation accept.
- Bulk operations. `addMember` / `removeMember` handle one edge
  per call; a future task owns bulk import if needed.
