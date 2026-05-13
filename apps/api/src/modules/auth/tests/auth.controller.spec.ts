/**
 * Unit tests for {@link AuthController} (task 8.4).
 *
 * These tests drive the controller directly — services are mocked.
 * The scope is the composition wiring (DTO parse, service calls,
 * cookie writes, error propagation), not the logic inside each
 * service (which has its own dedicated spec).
 *
 * Contract coverage:
 *   - `POST /auth/login` validates the body, issues access + refresh
 *     cookies, returns `{ ok, user }`.
 *   - `POST /auth/refresh` rotates, re-signs, sets both cookies.
 *     Rotation failures clear both cookies and bubble the error.
 *   - `POST /auth/logout` revokes the family, clears cookies, is
 *     idempotent when the cookie is missing.
 */

import { describe, expect, it, vi } from 'vitest';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { ErrorCodes } from '../../../errors/error-codes';
import { ValidationError } from '../../../errors/domain-error';
import { AuthController } from '../controllers/auth.controller';
import { REFRESH_COOKIE_NAME } from '../services/auth-cookie.service';
import {
  AuthRefreshRevokedError,
  AuthRefreshTheftDetectedError,
  type RefreshTokenService,
} from '../services/refresh-token.service';
import {
  AuthInvalidCredentialsError,
  type LoginService,
} from '../services/login.service';
import type { TokenSignerService } from '../services/token-signer.service';
import type { AuthCookieService } from '../services/auth-cookie.service';
import type { UserRepository } from '../repositories/user.repository';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface Deps {
  controller: AuthController;
  loginService: { authenticate: ReturnType<typeof vi.fn> };
  signer: { signAccessToken: ReturnType<typeof vi.fn> };
  refresh: {
    issue: ReturnType<typeof vi.fn>;
    rotate: ReturnType<typeof vi.fn>;
    revokeByPresentedToken: ReturnType<typeof vi.fn>;
  };
  cookies: {
    setAccessCookie: ReturnType<typeof vi.fn>;
    setRefreshCookie: ReturnType<typeof vi.fn>;
    setCsrfCookie: ReturnType<typeof vi.fn>;
    clearAuthCookies: ReturnType<typeof vi.fn>;
  };
  users: { findById: ReturnType<typeof vi.fn> };
  registration: { register: ReturnType<typeof vi.fn> };
  emailVerification: { verify: ReturnType<typeof vi.fn> };
  passwordReset: {
    requestReset: ReturnType<typeof vi.fn>;
    confirmReset: ReturnType<typeof vi.fn>;
  };
}

function makeDeps(): Deps {
  const loginService = { authenticate: vi.fn() };
  const signer = { signAccessToken: vi.fn() };
  const refresh = {
    issue: vi.fn(),
    rotate: vi.fn(),
    revokeByPresentedToken: vi.fn(),
  };
  const cookies = {
    setAccessCookie: vi.fn(),
    setRefreshCookie: vi.fn(),
    setCsrfCookie: vi.fn(),
    clearAuthCookies: vi.fn(),
  };
  const users = { findById: vi.fn() };
  const registration = { register: vi.fn() };
  const emailVerification = { verify: vi.fn() };
  const passwordReset = {
    requestReset: vi.fn().mockResolvedValue({ ok: true }),
    confirmReset: vi.fn().mockResolvedValue({ ok: true }),
  };

  const controller = new AuthController(
    loginService as unknown as LoginService,
    signer as unknown as TokenSignerService,
    refresh as unknown as RefreshTokenService,
    cookies as unknown as AuthCookieService,
    users as unknown as UserRepository,
    registration as unknown as import('../services/registration.service').RegistrationService,
    emailVerification as unknown as import('../services/email-verification.service').EmailVerificationService,
    passwordReset as unknown as import('../services/password-reset.service').PasswordResetService,
  );

  return {
    controller,
    loginService,
    signer,
    refresh,
    cookies,
    users,
    registration,
    emailVerification,
    passwordReset,
  };
}

function makeReply(): FastifyReply {
  return {} as FastifyReply;
}

function makeRequest(
  cookies: Record<string, string | undefined> = {},
): FastifyRequest {
  return { cookies } as unknown as FastifyRequest;
}

const PRINCIPAL = {
  userId: '00000000-0000-0000-0000-000000000001',
  accountId: '00000000-0000-0000-0000-000000000002',
  permVersion: 5,
};

// ---------------------------------------------------------------------------
// POST /auth/login
// ---------------------------------------------------------------------------

describe('AuthController.login', () => {
  it('authenticates, issues access + refresh cookies, and returns the user', async () => {
    const { controller, loginService, signer, refresh, cookies } = makeDeps();
    loginService.authenticate.mockResolvedValue(PRINCIPAL);
    signer.signAccessToken.mockResolvedValue('signed-jwt');
    refresh.issue.mockResolvedValue({
      token: 'raw-refresh',
      tokenId: 'rt-1',
      familyId: 'fam-1',
      userId: PRINCIPAL.userId,
      expiresAt: new Date(),
    });

    const reply = makeReply();
    const body = await controller.login(
      { email: 'Owner@Example.MX', password: 'pw' },
      reply,
    );

    expect(body).toEqual({
      ok: true,
      user: { userId: PRINCIPAL.userId, accountId: PRINCIPAL.accountId },
    });
    // LoginService receives the DTO-normalized email (lower-cased).
    expect(loginService.authenticate).toHaveBeenCalledWith({
      email: 'owner@example.mx',
      password: 'pw',
    });
    expect(signer.signAccessToken).toHaveBeenCalledWith({
      userId: PRINCIPAL.userId,
      accountId: PRINCIPAL.accountId,
      permVersion: PRINCIPAL.permVersion,
    });
    expect(refresh.issue).toHaveBeenCalledWith({ userId: PRINCIPAL.userId });
    expect(cookies.setAccessCookie).toHaveBeenCalledWith(reply, 'signed-jwt');
    expect(cookies.setRefreshCookie).toHaveBeenCalledWith(
      reply,
      'raw-refresh',
    );
    // Task 8.5 — login must issue a fresh CSRF cookie so the client
    // has a value to echo on the next mutating request.
    expect(cookies.setCsrfCookie).toHaveBeenCalledWith(reply);
  });

  it('rejects malformed bodies with ValidationError before hitting LoginService', async () => {
    const { controller, loginService } = makeDeps();

    const err = await controller
      .login({ email: 'not-an-email', password: 'pw' }, makeReply())
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ValidationError);
    expect((err as ValidationError).code).toBe(ErrorCodes.VALIDATION_FAILED);
    expect(loginService.authenticate).not.toHaveBeenCalled();
  });

  it('propagates AuthInvalidCredentialsError without touching cookies', async () => {
    const { controller, loginService, cookies } = makeDeps();
    loginService.authenticate.mockRejectedValue(
      new AuthInvalidCredentialsError('nope'),
    );

    const err = await controller
      .login({ email: 'owner@example.mx', password: 'pw' }, makeReply())
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AuthInvalidCredentialsError);
    expect(cookies.setAccessCookie).not.toHaveBeenCalled();
    expect(cookies.setRefreshCookie).not.toHaveBeenCalled();
  });

  it('rejects missing password field with ValidationError', async () => {
    const { controller } = makeDeps();
    const err = await controller
      .login({ email: 'owner@example.mx' }, makeReply())
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ValidationError);
  });
});

// ---------------------------------------------------------------------------
// POST /auth/refresh
// ---------------------------------------------------------------------------

describe('AuthController.refreshTokens', () => {
  it('rotates, re-signs the access token, and sets both cookies', async () => {
    const { controller, signer, refresh, cookies, users } = makeDeps();
    refresh.rotate.mockResolvedValue({
      token: 'new-refresh',
      tokenId: 'rt-2',
      familyId: 'fam-1',
      userId: PRINCIPAL.userId,
      expiresAt: new Date(),
    });
    users.findById.mockResolvedValue({
      id: PRINCIPAL.userId,
      accountId: PRINCIPAL.accountId,
      permVersion: PRINCIPAL.permVersion,
      disabledAt: null,
    });
    signer.signAccessToken.mockResolvedValue('fresh-jwt');

    const reply = makeReply();
    const req = makeRequest({ [REFRESH_COOKIE_NAME]: 'presented-refresh' });
    const body = await controller.refreshTokens(req, reply);

    expect(body).toEqual({ ok: true });
    expect(refresh.rotate).toHaveBeenCalledWith('presented-refresh');
    expect(users.findById).toHaveBeenCalledWith(PRINCIPAL.userId);
    expect(signer.signAccessToken).toHaveBeenCalledWith({
      userId: PRINCIPAL.userId,
      accountId: PRINCIPAL.accountId,
      permVersion: PRINCIPAL.permVersion,
    });
    expect(cookies.setAccessCookie).toHaveBeenCalledWith(reply, 'fresh-jwt');
    expect(cookies.setRefreshCookie).toHaveBeenCalledWith(
      reply,
      'new-refresh',
    );
    // Task 8.5 — refresh rotates the CSRF cookie alongside the access
    // token so its lifetime tracks the session, never longer.
    expect(cookies.setCsrfCookie).toHaveBeenCalledWith(reply);
    expect(cookies.clearAuthCookies).not.toHaveBeenCalled();
  });

  it('clears cookies and rethrows when the refresh token is unknown', async () => {
    const { controller, refresh, cookies } = makeDeps();
    refresh.rotate.mockRejectedValue(
      new AuthRefreshRevokedError('unknown'),
    );

    const reply = makeReply();
    const err = await controller
      .refreshTokens(makeRequest({ [REFRESH_COOKIE_NAME]: 'stale' }), reply)
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AuthRefreshRevokedError);
    expect(cookies.clearAuthCookies).toHaveBeenCalledWith(reply);
    expect(cookies.setAccessCookie).not.toHaveBeenCalled();
    expect(cookies.setRefreshCookie).not.toHaveBeenCalled();
  });

  it('clears cookies on theft detection and bubbles the error', async () => {
    const { controller, refresh, cookies } = makeDeps();
    refresh.rotate.mockRejectedValue(
      new AuthRefreshTheftDetectedError('replay'),
    );

    const reply = makeReply();
    const err = await controller
      .refreshTokens(makeRequest({ [REFRESH_COOKIE_NAME]: 'replayed' }), reply)
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AuthRefreshTheftDetectedError);
    expect((err as AuthRefreshTheftDetectedError).code).toBe(
      ErrorCodes.AUTH_REFRESH_THEFT_DETECTED,
    );
    expect(cookies.clearAuthCookies).toHaveBeenCalledWith(reply);
  });

  it('refuses to mint a new access token for a disabled user', async () => {
    const { controller, refresh, signer, users, cookies } = makeDeps();
    refresh.rotate.mockResolvedValue({
      token: 'new-refresh',
      tokenId: 'rt-2',
      familyId: 'fam-1',
      userId: PRINCIPAL.userId,
      expiresAt: new Date(),
    });
    users.findById.mockResolvedValue({
      id: PRINCIPAL.userId,
      accountId: PRINCIPAL.accountId,
      permVersion: PRINCIPAL.permVersion,
      disabledAt: new Date(),
    });

    const err = await controller
      .refreshTokens(
        makeRequest({ [REFRESH_COOKIE_NAME]: 'presented' }),
        makeReply(),
      )
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(AuthRefreshRevokedError);
    expect(signer.signAccessToken).not.toHaveBeenCalled();
    expect(cookies.clearAuthCookies).toHaveBeenCalledOnce();
  });

  it('rotate receives empty string when the cookie is missing (rejects downstream)', async () => {
    const { controller, refresh, cookies } = makeDeps();
    refresh.rotate.mockRejectedValue(
      new AuthRefreshRevokedError('empty'),
    );

    await controller
      .refreshTokens(makeRequest({}), makeReply())
      .catch(() => void 0);

    expect(refresh.rotate).toHaveBeenCalledWith('');
    expect(cookies.clearAuthCookies).toHaveBeenCalledOnce();
  });
});

// ---------------------------------------------------------------------------
// POST /auth/logout
// ---------------------------------------------------------------------------

describe('AuthController.logout', () => {
  it('revokes the family and clears both cookies when a refresh cookie is present', async () => {
    const { controller, refresh, cookies } = makeDeps();
    refresh.revokeByPresentedToken.mockResolvedValue(2);

    const reply = makeReply();
    const body = await controller.logout(
      makeRequest({ [REFRESH_COOKIE_NAME]: 'some-token' }),
      reply,
    );

    expect(body).toEqual({ ok: true });
    expect(refresh.revokeByPresentedToken).toHaveBeenCalledWith('some-token');
    expect(cookies.clearAuthCookies).toHaveBeenCalledWith(reply);
  });

  it('still clears cookies when no refresh cookie is present (idempotent)', async () => {
    const { controller, refresh, cookies } = makeDeps();

    const body = await controller.logout(makeRequest({}), makeReply());

    expect(body).toEqual({ ok: true });
    expect(refresh.revokeByPresentedToken).not.toHaveBeenCalled();
    expect(cookies.clearAuthCookies).toHaveBeenCalledOnce();
  });

  it('swallows revokeByPresentedToken errors and still clears cookies', async () => {
    const { controller, refresh, cookies } = makeDeps();
    refresh.revokeByPresentedToken.mockRejectedValue(new Error('db gone'));

    const body = await controller.logout(
      makeRequest({ [REFRESH_COOKIE_NAME]: 'some-token' }),
      makeReply(),
    );

    expect(body).toEqual({ ok: true });
    expect(cookies.clearAuthCookies).toHaveBeenCalledOnce();
  });
});

// ---------------------------------------------------------------------------
// POST /auth/forgot-password + POST /auth/reset-password (task 8.7)
// ---------------------------------------------------------------------------

describe('AuthController.forgotPassword / AuthController.resetPassword', () => {
  it('forgotPassword normalizes the email and delegates to PasswordResetService.requestReset', async () => {
    const { controller, passwordReset } = makeDeps();

    const body = await controller.forgotPassword({
      email: '  Owner@Example.MX  ',
    });

    expect(body).toEqual({ ok: true });
    // DTO normalizes email → lower-cased + trimmed before handing
    // off to the service.
    expect(passwordReset.requestReset).toHaveBeenCalledWith({
      email: 'owner@example.mx',
    });
  });

  it('resetPassword forwards token + newPassword to PasswordResetService.confirmReset', async () => {
    const { controller, passwordReset } = makeDeps();

    const body = await controller.resetPassword({
      token: 'some-opaque-token',
      newPassword: 'correct horse battery staple',
    });

    expect(body).toEqual({ ok: true });
    expect(passwordReset.confirmReset).toHaveBeenCalledWith({
      token: 'some-opaque-token',
      newPassword: 'correct horse battery staple',
    });
  });

  it('forgotPassword rejects malformed bodies with ValidationError before calling the service', async () => {
    const { controller, passwordReset } = makeDeps();

    const err = await controller
      .forgotPassword({ email: 'not-an-email' })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ValidationError);
    expect((err as ValidationError).code).toBe(ErrorCodes.VALIDATION_FAILED);
    expect(passwordReset.requestReset).not.toHaveBeenCalled();
  });
});
