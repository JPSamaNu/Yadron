/**
 * Users module — domain type contracts (task 16.1–16.4, design §3.2).
 *
 * Plain value shapes that every service / repository / controller in
 * the module agrees on. No NestJS decorators, no Prisma imports —
 * keeping the domain layer framework-agnostic matches the pattern
 * the permissions module established (see `permission-catalog.ts`).
 *
 * Requirement refs:
 *   - 4.1 — `Invitation` holds the pending state between `invite` and
 *     `accept`.
 *   - 4.2 — `InvitationAcceptResult` surfaces the freshly-created
 *     `User` id so the controller can forward it to the client.
 *   - 4.3 / 4.4 — `disabledAt` on `UserSummary` is the canonical
 *     disable signal the permission resolver reads.
 *   - 4.6 — `UserGroup` is a named bag of users; members attach via
 *     `UserGroupMember`.
 */

/**
 * Narrow user shape the Users module surfaces on list / get endpoints.
 * Hides the `passwordHash` + `mfaSecret` + `permVersion` columns
 * the auth module owns; tenant-sensitive reads are filtered at the
 * repository layer via `TenantScope`.
 */
export interface UserSummary {
  readonly id: string;
  readonly accountId: string;
  readonly tenantRootId: string;
  readonly email: string;
  readonly displayName: string;
  readonly locale: string | null;
  readonly verifiedAt: Date | null;
  readonly disabledAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/**
 * Shape persisted for every pending invitation (task 16.1).
 *
 * `tokenHash` is a SHA-256 hex string; the raw token only ever
 * exists in flight (it travels inside the invitation email URL).
 * `rolesToGrant` references `role.code` — either a system role
 * (`operator`, `read_only`) or a tenant role created under the
 * invitation's account.
 */
export interface Invitation {
  readonly id: string;
  readonly accountId: string;
  readonly tenantRootId: string;
  readonly email: string;
  readonly tokenHash: string;
  readonly rolesToGrant: readonly string[];
  readonly expiresAt: Date;
  readonly acceptedAt: Date | null;
  readonly revokedAt: Date | null;
  readonly createdByUserId: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/**
 * Result of `InvitationService.accept`. Carries the freshly-created
 * `User.id` so the controller can forward it to the client and the
 * audit trail can correlate the accept event with the user row.
 */
export interface InvitationAcceptResult {
  readonly ok: true;
  readonly userId: string;
  readonly accountId: string;
  readonly invitationId: string;
}

/**
 * Account-scoped group (task 16.3). A group is simply a named bag of
 * users within one account; it is the target of bulk permission
 * grants and rate overrides (the rate-override tasks in P1.5
 * reference `UserGroup.id` as a foreign key).
 */
export interface UserGroup {
  readonly id: string;
  readonly accountId: string;
  readonly name: string;
  readonly description: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/**
 * Row in the `user_group_member` composite-key join. Present-ness
 * IS membership — no per-member attributes today.
 */
export interface UserGroupMember {
  readonly userGroupId: string;
  readonly userId: string;
  readonly assignedAt: Date;
}

/**
 * `UserGroup` enriched with its current members. Surfaced by
 * `UserGroupService.findById` so the admin UI does not need a
 * second round-trip to render the membership list.
 */
export interface UserGroupWithMembers extends UserGroup {
  readonly members: readonly UserGroupMember[];
}
