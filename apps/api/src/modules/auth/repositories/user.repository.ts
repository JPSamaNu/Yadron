/**
 * `UserRepository` — narrow read surface the auth module needs over
 * the `user` table (task 8.4).
 *
 * Design refs: §1.8 (repository layer owns queries), §4.2 (services
 * own policy, repositories own SQL). Requirement refs: 1.4, 4.3.
 *
 * The auth flow needs exactly two reads:
 *   - Find a user by lowercase email — used by `LoginService` to
 *     verify the presented credentials.
 *   - Load `{ accountId, permVersion, disabledAt }` by user id —
 *     used by `AuthController.refresh` to re-hydrate the access
 *     token's claims after a rotation.
 *
 * Writes (registration, password reset, permVersion bumps) are NOT
 * part of this repository yet — those land with their respective
 * tasks (8.6 registration, 8.7 password reset, 9.x permissions). The
 * file stays intentionally small so each future task can grow it
 * without merge churn on unrelated methods.
 */

import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../../infra/prisma/prisma.service';

/**
 * Minimal subset of the Prisma `User` row we surface to callers. We
 * deliberately never return the full row — `passwordHash` and
 * `mfaSecret` should only ever leave the DB for the single service
 * that needs them.
 */
export interface AuthUserRow {
  id: string;
  accountId: string;
  permVersion: number;
  disabledAt: Date | null;
}

/**
 * Row shape used by the login path. Includes `passwordHash` because
 * `LoginService` has to verify the presented password against it, plus
 * the MFA scaffold columns (task 8.8) so the login flow can branch to
 * the TOTP challenge when the user has enrolled.
 */
export interface LoginUserRow extends AuthUserRow {
  passwordHash: string;
  mfaSecret: string | null;
  mfaEnabledAt: Date | null;
}

@Injectable()
export class UserRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Look up a user by case-insensitive email. The `User.email`
   * column uses PostgreSQL's `citext` type, so the underlying index
   * is already case-insensitive; we still lower-case the input here
   * as a belt-and-suspenders normalization against any future
   * column-type change.
   */
  async findForLogin(email: string): Promise<LoginUserRow | null> {
    if (typeof email !== 'string' || email.length === 0) return null;
    const normalized = email.trim().toLowerCase();
    if (normalized.length === 0) return null;

    // `findFirst` (not `findUnique`) because the unique constraint is
    // composite (`tenantRootId, email`) — without a known tenant at
    // login time, we scan the case-insensitive index and trust
    // `citext` to match regardless of casing.
    return this.prisma.user.findFirst({
      where: { email: normalized },
      select: {
        id: true,
        accountId: true,
        passwordHash: true,
        disabledAt: true,
        permVersion: true,
        mfaSecret: true,
        mfaEnabledAt: true,
      },
    });
  }

  /**
   * Re-load a user by id so `AuthController.refresh` can rebuild
   * the access token's claims after a refresh-token rotation.
   * Returns `null` when the user no longer exists — the controller
   * maps that to a cookie-cleared 401.
   */
  async findById(id: string): Promise<AuthUserRow | null> {
    return this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        accountId: true,
        permVersion: true,
        disabledAt: true,
      },
    });
  }
}
