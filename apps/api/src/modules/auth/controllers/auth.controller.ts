/**
 * `AuthController` — cookie-based authentication endpoints (task 8.4).
 *
 * Routes (under the `/api/v1` global prefix — see `main.ts`):
 *   - `POST /auth/login`   — validates credentials, issues access + refresh
 *                            cookies, returns `{ ok: true, user }`.
 *   - `POST /auth/refresh` — rotates the refresh token, re-issues the
 *                            access cookie, returns `{ ok: true }`.
 *   - `POST /auth/logout`  — revokes the refresh token's family,
 *                            clears both cookies, returns `{ ok: true }`.
 *
 * Design refs: §1.7 (cookie-based session model, rotation, theft detection).
 * Requirement refs: 1.4 (access + refresh cookies with documented attrs),
 *                   1.6 (rotation on every refresh),
 *                   1.7 (replay revokes family).
 *
 * The controller is the composition point: each request flows through
 * DTO → service → signer → cookie helper → response. No business logic
 * lives here; anything that could move into a service has.
 *
 * Error handling is delegated to the global `HttpExceptionFilter`:
 *   - `LoginService` throws `AuthInvalidCredentialsError` (401).
 *   - `RefreshTokenService.rotate` throws either
 *     `AuthRefreshRevokedError` (unknown / expired / revoked → 401) or
 *     `AuthRefreshTheftDetectedError` (replay → 401 + family revoked).
 *   - The controller clears cookies on every 4xx refresh failure so
 *     the browser drops its stale copies immediately.
 */

import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';

import { ValidationError } from '../../../errors/domain-error';

import { LoginDto } from '../dto/login.dto';
import { RegisterDto } from '../dto/register.dto';
import { ForgotPasswordDto } from '../dto/forgot-password.dto';
import { ResetPasswordDto } from '../dto/reset-password.dto';
import { SkipCsrf } from '../guards/skip-csrf.decorator';
import { UserRepository } from '../repositories/user.repository';
import {
  AuthCookieService,
  REFRESH_COOKIE_NAME,
} from '../services/auth-cookie.service';
import { EmailVerificationService } from '../services/email-verification.service';
import { LoginService } from '../services/login.service';
import { PasswordResetService } from '../services/password-reset.service';
import {
  AuthRefreshRevokedError,
  RefreshTokenService,
} from '../services/refresh-token.service';
import { RegistrationService } from '../services/registration.service';
import { TokenSignerService } from '../services/token-signer.service';

/**
 * Response body shape for a successful login. The frontend treats
 * `user.userId` + `user.accountId` as the session anchor and reads
 * every other attribute (display name, locale, permissions) through
 * dedicated endpoints. Keeping the login payload minimal makes it
 * cheap to swap the wire format later.
 */
interface LoginResponseBody {
  ok: true;
  user: { userId: string; accountId: string };
}

/**
 * Fastify's request type exposes cookies through the
 * `@fastify/cookie` plugin. The plugin augments the `FastifyRequest`
 * interface, but we re-declare the subset we use here so a missing
 * plugin registration surfaces as a type error rather than an
 * ambient-any at call time.
 */
type RequestWithCookies = FastifyRequest & {
  cookies: Record<string, string | undefined>;
};

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly loginService: LoginService,
    private readonly signer: TokenSignerService,
    private readonly refresh: RefreshTokenService,
    private readonly cookies: AuthCookieService,
    private readonly users: UserRepository,
    private readonly registration: RegistrationService,
    private readonly emailVerification: EmailVerificationService,
    private readonly passwordReset: PasswordResetService,
  ) {}

  // ------------------------------------------------------------------
  // POST /auth/login
  // ------------------------------------------------------------------

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @SkipCsrf()
  @ApiOperation({
    summary: 'Authenticate with email + password',
    description:
      'Validates credentials and issues access + refresh cookies on ' +
      'success, plus a fresh CSRF double-submit cookie the frontend ' +
      'echoes via X-CSRF-Token on subsequent mutating calls. Returns ' +
      '401 AUTH_INVALID_CREDENTIALS for every negative outcome ' +
      '(unknown email, wrong password, disabled user) to resist ' +
      'account enumeration. CSRF is NOT required on this route — the ' +
      'client has no csrf cookie yet; it receives one in this response.',
  })
  @ApiBody({ type: LoginDto })
  @ApiOkResponse({
    description: 'Authenticated — Set-Cookie headers carry both tokens.',
  })
  @ApiUnauthorizedResponse({
    description: 'Invalid email or password.',
  })
  async login(
    @Body() body: unknown,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<LoginResponseBody> {
    const input = LoginDto.parse(body);
    const principal = await this.loginService.authenticate(input);

    // Mint the signed access JWT and the rotated refresh token in
    // parallel — neither depends on the other. On any error before
    // cookies land, the reply completes without Set-Cookie headers
    // and the user stays anonymous.
    const [accessToken, refreshToken] = await Promise.all([
      this.signer.signAccessToken({
        userId: principal.userId,
        accountId: principal.accountId,
        permVersion: principal.permVersion,
      }),
      this.refresh.issue({ userId: principal.userId }),
    ]);

    this.cookies.setAccessCookie(reply, accessToken);
    this.cookies.setRefreshCookie(reply, refreshToken.token);
    // Issue a fresh CSRF double-submit value (task 8.5). The cookie is
    // deliberately NOT HttpOnly so the frontend can read it and echo it
    // via the `X-CSRF-Token` header on every mutating call — `CsrfGuard`
    // will reject requests whose header/cookie pair does not match.
    this.cookies.setCsrfCookie(reply);

    return {
      ok: true,
      user: {
        userId: principal.userId,
        accountId: principal.accountId,
      },
    };
  }

  // ------------------------------------------------------------------
  // POST /auth/refresh
  // ------------------------------------------------------------------

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rotate the refresh token and re-issue the access cookie',
    description:
      'Reads the yadron_refresh cookie, rotates it through ' +
      'RefreshTokenService, signs a fresh access JWT, and sets both ' +
      'cookies on the response. On theft detection the whole token ' +
      'family is revoked and both cookies are cleared.',
  })
  @ApiOkResponse({ description: 'New access + refresh cookies emitted.' })
  @ApiUnauthorizedResponse({
    description:
      'Refresh token is unknown, expired, revoked, or a replay was ' +
      'detected. Browsers will see cleared Set-Cookie headers.',
  })
  async refreshTokens(
    @Req() req: RequestWithCookies,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<{ ok: true }> {
    const presented = req.cookies[REFRESH_COOKIE_NAME];

    try {
      const rotated = await this.refresh.rotate(presented ?? '');

      // Re-hydrate the access-token claims from the user row the
      // refresh token belongs to. A user that was deleted or
      // disabled between issue and rotate surfaces as a
      // cookie-cleared 401 — the refresh succeeded at the DB level
      // (the row existed + wasn't used) but we refuse to mint a
      // new access token for a principal that can no longer act.
      const user = await this.users.findById(rotated.userId);
      if (user === null || user.disabledAt !== null) {
        throw new AuthRefreshRevokedError(
          'User no longer eligible for access tokens.',
        );
      }

      const accessToken = await this.signer.signAccessToken({
        userId: user.id,
        accountId: user.accountId,
        permVersion: user.permVersion,
      });

      this.cookies.setAccessCookie(reply, accessToken);
      this.cookies.setRefreshCookie(reply, rotated.token);
      // Rotate the CSRF double-submit value along with the access token
      // (task 8.5). Keeping both on the same rotation cadence means a
      // leaked CSRF value never outlives the access session it was
      // minted alongside, and the frontend always has a fresh token to
      // echo on the next mutating call.
      this.cookies.setCsrfCookie(reply);
      return { ok: true };
    } catch (err) {
      // Any rotate failure — revoked, expired, theft — must drop
      // both cookies so the browser doesn't keep retrying with a
      // known-bad refresh on every SPA load.
      this.cookies.clearAuthCookies(reply);
      throw err;
    }
  }

  // ------------------------------------------------------------------
  // POST /auth/logout
  // ------------------------------------------------------------------

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Revoke the current refresh token family and clear cookies',
    description:
      'Reads the yadron_refresh cookie, revokes its whole family (so ' +
      'every device anchored on the same refresh family is signed out), ' +
      'and clears both auth cookies. Always returns ok: true, even if ' +
      'no cookie was present, so repeat-logout from the SPA is idempotent.',
  })
  @ApiOkResponse({ description: 'Cookies cleared; family revoked if present.' })
  async logout(
    @Req() req: RequestWithCookies,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<{ ok: true }> {
    const presented = req.cookies[REFRESH_COOKIE_NAME];

    if (presented !== undefined && presented.length > 0) {
      try {
        await this.refresh.revokeByPresentedToken(presented);
      } catch {
        // Already-revoked / unknown tokens are fine — logout is
        // idempotent. Swallow and still clear the cookies so the
        // browser state lines up with the server's view.
      }
    }

    this.cookies.clearAuthCookies(reply);
    return { ok: true };
  }

  // ------------------------------------------------------------------
  // POST /auth/register
  // ------------------------------------------------------------------

  @Post('register')
  @HttpCode(HttpStatus.OK)
  @SkipCsrf()
  @ApiOperation({
    summary: 'Create a root account and send a verification email',
    description:
      'Creates a fresh tenant-root Account + User and queues the ' +
      'verification email. Idempotent: a retry with an email already ' +
      'associated with an UNVERIFIED user returns 200 and re-sends the ' +
      'verification mail (rate-limited to one delivery per 60 s). An ' +
      'email that already belongs to a VERIFIED user surfaces 409 ' +
      'AUTH_EMAIL_ALREADY_REGISTERED. No session is issued here — the ' +
      'user completes verification and then authenticates through ' +
      'POST /auth/login. CSRF is NOT required on this route.',
  })
  @ApiBody({ type: RegisterDto })
  @ApiOkResponse({
    description:
      'Registration accepted; verification email sent (or reused).',
  })
  async register(@Body() body: unknown): Promise<{
    ok: true;
    userId: string;
  }> {
    const input = RegisterDto.parse(body);
    const result = await this.registration.register(input);
    return { ok: result.ok, userId: result.userId };
  }

  // ------------------------------------------------------------------
  // POST /auth/verify-email
  // ------------------------------------------------------------------

  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @SkipCsrf()
  @ApiOperation({
    summary: 'Consume a verification token and grant the default owner role',
    description:
      'Consumes the single-use token delivered by the registration ' +
      'email. On success the user is marked verified and granted the ' +
      'system `owner` role. Unknown / expired / already-used tokens ' +
      'surface 400 AUTH_EMAIL_VERIFICATION_INVALID. CSRF is NOT ' +
      'required — the token is the cryptographic proof.',
  })
  @ApiOkResponse({ description: 'User verified and owner role granted.' })
  async verifyEmail(@Body() body: unknown): Promise<{ ok: true }> {
    const schema = z.object({ token: z.string().min(1) });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      const fieldErrors: Record<string, string[]> = {};
      for (const issue of parsed.error.issues) {
        const key =
          issue.path.length > 0 ? issue.path.join('.') : '(root)';
        const bucket = fieldErrors[key] ?? [];
        bucket.push(issue.message);
        fieldErrors[key] = bucket;
      }
      throw new ValidationError('Invalid verify-email payload.', {
        fieldErrors,
      });
    }
    await this.emailVerification.verify(parsed.data.token);
    return { ok: true };
  }

  // ------------------------------------------------------------------
  // POST /auth/forgot-password
  // ------------------------------------------------------------------

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @SkipCsrf()
  @ApiOperation({
    summary: 'Request a password-reset email',
    description:
      'Issues a single-use reset token (60-minute TTL) and delivers it ' +
      'via the `auth.reset` email template. Always returns 200 ok: true, ' +
      'even when the email is not registered, to resist account ' +
      'enumeration. Reissues are throttled to one mail per 60s per ' +
      'user so a click-happy client cannot inflate email volume. CSRF ' +
      'is NOT required on this route — the reset flow is unauthenticated.',
  })
  @ApiBody({ type: ForgotPasswordDto })
  @ApiOkResponse({
    description:
      'Always returns ok: true. No body field signals whether the ' +
      'email resolved to a registered user (enumeration resistance).',
  })
  async forgotPassword(@Body() body: unknown): Promise<{ ok: true }> {
    const input = ForgotPasswordDto.parse(body);
    await this.passwordReset.requestReset(input);
    return { ok: true };
  }

  // ------------------------------------------------------------------
  // POST /auth/reset-password
  // ------------------------------------------------------------------

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @SkipCsrf()
  @ApiOperation({
    summary: 'Consume a reset token and set a new password',
    description:
      'Consumes the single-use token delivered by the password-reset ' +
      'email, updates the password hash, bumps `permVersion`, and ' +
      'revokes every refresh token for the user (requirement 1.9). ' +
      'Unknown / expired / already-used tokens surface 400 ' +
      '`AUTH_PASSWORD_RESET_INVALID`. CSRF is NOT required — the token ' +
      'is the cryptographic proof and the flow is unauthenticated.',
  })
  @ApiBody({ type: ResetPasswordDto })
  @ApiOkResponse({
    description: 'Password updated and all refresh tokens revoked.',
  })
  async resetPassword(@Body() body: unknown): Promise<{ ok: true }> {
    const input = ResetPasswordDto.parse(body);
    await this.passwordReset.confirmReset(input);
    return { ok: true };
  }
}
