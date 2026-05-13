/**
 * `InvitationsController` — HTTP surface for the invitation flow
 * (task 16.1).
 *
 * Design refs: §1.9 (every handler carries `@RequirePermission` unless
 * the route is explicitly public), §3.2 (Users module public API —
 * invite / accept / resend / revoke).
 *
 * Requirement refs:
 *   - 4.1 — `POST /users/invite` creates a pending `Invitation` +
 *     single-use token email. Gated by `user.invite`.
 *   - 4.2 — `POST /users/invitations/:id/accept` consumes the token
 *     and creates the `User`. Deliberately public: the token IS the
 *     cryptographic proof and there is no session yet.
 */

import {
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';

import {
  CurrentUser,
  RequirePermission,
  type UserContext,
} from '../../permissions';
import { SkipCsrf } from '../../auth';

import type {
  Invitation,
  InvitationAcceptResult,
} from '../domain/user-types';
import { AcceptInvitationDto } from '../dto/accept-invitation.dto';
import { InviteUserDto } from '../dto/invite-user.dto';
import { InvitationService } from '../services/invitation.service';

@ApiTags('users')
@Controller('users')
export class InvitationsController {
  constructor(private readonly service: InvitationService) {}

  /**
   * `POST /users/invite` — create a pending invitation.
   *
   * Requirement 4.1: callers with `user.invite` (SUBTREE scope by
   * default) may invite a sub-user into any account inside their
   * subtree. The service cross-checks the target account's tenant
   * root at the repository layer; a mismatch surfaces the tenant
   * boundary violation cleanly.
   */
  @Post('invite')
  @RequirePermission('user.invite')
  @ApiOperation({
    summary: 'Invite a user to an account',
    description:
      'Creates a pending invitation + single-use token and emails the recipient. The user row is only created when the recipient accepts.',
  })
  async invite(
    @Body() body: unknown,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: { invitation: Invitation } }> {
    const input = InviteUserDto.parse(body);
    const actor = {
      userId: user.userId,
      accountId: user.accountId,
      // UserContext today does not carry `tenantRootId`; the
      // invitation service looks up the authoritative value from
      // the target account's row inside the transaction.
      tenantRootId: user.accountId,
    };

    const { invitation } = await this.service.invite({
      actor,
      accountId: input.accountId,
      email: input.email,
      rolesToGrant: input.rolesToGrant,
      ...(input.accountDisplayName !== undefined
        ? { accountDisplayName: input.accountDisplayName }
        : {}),
      ...(input.inviterDisplayName !== undefined
        ? { inviterDisplayName: input.inviterDisplayName }
        : {}),
    });

    return { data: { invitation } };
  }

  /**
   * `POST /users/invitations/:id/accept` — redeem an invitation and
   * create the `User`. Public: the token is the only credential.
   *
   * The id in the URL is advisory — the service looks the invitation
   * up by `tokenHash`, not by id. We keep it in the URL so operators
   * grepping access logs can correlate accepts back to a specific
   * invitation without the token value leaking.
   */
  @Post('invitations/:id/accept')
  @SkipCsrf()
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOperation({
    summary: 'Accept an invitation',
    description:
      'Consumes the single-use invitation token, creates the User row, and assigns any declared roles. Public endpoint — the token itself is the credential.',
  })
  async accept(
    @Param('id', new ParseUUIDPipe()) _invitationId: string,
    @Body() body: unknown,
  ): Promise<{ data: InvitationAcceptResult }> {
    const input = AcceptInvitationDto.parse(body);
    const result = await this.service.accept({
      token: input.token,
      password: input.password,
      displayName: input.displayName,
    });
    return { data: result };
  }

  /**
   * `POST /users/invitations/:id/resend` — rotate the token and
   * re-send the email. Idempotent against the invitation id — the
   * row is the same, the token is fresh.
   */
  @Post('invitations/:id/resend')
  @RequirePermission('user.invite')
  @ApiParam({ name: 'id', format: 'uuid' })
  async resend(
    @Param('id', new ParseUUIDPipe()) invitationId: string,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: { invitation: Invitation } }> {
    const actor = {
      userId: user.userId,
      accountId: user.accountId,
      tenantRootId: user.accountId,
    };
    const { invitation } = await this.service.resend({
      invitationId,
      actor,
    });
    return { data: { invitation } };
  }

  /**
   * `POST /users/invitations/:id/revoke` — mark an outstanding
   * invitation revoked. Subsequent accept attempts surface
   * `INVITATION_EXPIRED` — the same error code as a natural
   * expiration, so revocation leaks no information to an attacker
   * probing the endpoint.
   */
  @Post('invitations/:id/revoke')
  @RequirePermission('user.invite')
  @ApiParam({ name: 'id', format: 'uuid' })
  async revoke(
    @Param('id', new ParseUUIDPipe()) invitationId: string,
    @CurrentUser() user: UserContext,
  ): Promise<{ data: { invitationId: string } }> {
    const actor = {
      userId: user.userId,
      accountId: user.accountId,
      tenantRootId: user.accountId,
    };
    const result = await this.service.revoke({ invitationId, actor });
    return { data: result };
  }
}
