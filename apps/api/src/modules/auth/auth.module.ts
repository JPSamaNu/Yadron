/**
 * Authentication module (design §1.7, requirements 1.*).
 *
 * Composes the services that make up the platform's auth stack. Task
 * 8.1 seeds it with {@link PasswordHasherService}; subsequent tasks
 * (8.2 Ed25519 signer, 8.3 refresh-token service with family rotation,
 * 8.4 cookie-based controller, 8.5 CSRF double-submit guard, 8.6
 * registration flow, 8.7 password reset, 8.8 rate limiting, 8.9
 * account lock) extend the `providers` / `exports` / `controllers`
 * arrays from here.
 *
 * Unlike `AuditModule`, this one is NOT `@Global()` — auth surfaces
 * are explicitly imported by the HTTP adapter / guard layer that
 * needs them, so the dependency graph stays visible in code review
 * (design §4.2 — `src/modules/*` feature modules declare their
 * imports explicitly; only platform-core `infra/*` providers are
 * global).
 *
 * `ConfigModule` is `@Global()` and therefore does not need to be
 * re-imported here to inject {@link ConfigService}; it is listed in
 * `imports` anyway as documentation of the module's direct
 * dependencies.
 */

import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { ClockModule } from '../../core/clock/clock.module';
import { ConfigModule } from '../../infra/config/config.module';

import { AuthController } from './controllers/auth.controller';
import { CsrfGuard } from './guards/csrf.guard';
import { RefreshTokenRepository } from './repositories/refresh-token.repository';
import { UserRepository } from './repositories/user.repository';
import { AuthCookieService } from './services/auth-cookie.service';
import { EmailVerificationService } from './services/email-verification.service';
import { EmailVerificationTokenStore } from './services/email-verification-token.store';
import { LoginService } from './services/login.service';
import { PasswordHasherService } from './services/password-hasher.service';
import { PasswordResetService } from './services/password-reset.service';
import { PasswordResetTokenStore } from './services/password-reset-token.store';
import { RefreshTokenService } from './services/refresh-token.service';
import { RegistrationService } from './services/registration.service';
import { TokenSignerService } from './services/token-signer.service';
import { TotpService } from './services/totp.service';

@Module({
  imports: [ConfigModule, ClockModule],
  controllers: [AuthController],
  providers: [
    PasswordHasherService,
    TokenSignerService,
    RefreshTokenRepository,
    RefreshTokenService,
    UserRepository,
    LoginService,
    AuthCookieService,
    TotpService,
    EmailVerificationTokenStore,
    RegistrationService,
    EmailVerificationService,
    PasswordResetTokenStore,
    PasswordResetService,
    CsrfGuard,
    { provide: APP_GUARD, useClass: CsrfGuard },
  ],
  exports: [
    PasswordHasherService,
    TokenSignerService,
    RefreshTokenService,
    UserRepository,
    LoginService,
    AuthCookieService,
    TotpService,
    EmailVerificationTokenStore,
    RegistrationService,
    EmailVerificationService,
    PasswordResetTokenStore,
    PasswordResetService,
    CsrfGuard,
  ],
})
export class AuthModule {}
