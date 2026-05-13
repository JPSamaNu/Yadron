/**
 * Public barrel for the `src/modules/auth` module (design §1.7).
 *
 * Feature modules and the HTTP layer import auth services through
 * this file — never from the `services/` / `repositories/` / `dto/`
 * subfolders directly — so the `boundaries/no-private` ESLint rule
 * keeps the module surface stable as tasks 8.2-8.9 add providers.
 */

export { AuthModule } from './auth.module';
export { PasswordHasherService } from './services/password-hasher.service';
export {
  TokenSignerService,
  AuthTokenInvalidError,
  type AccessTokenPayload,
} from './services/token-signer.service';
export {
  RefreshTokenService,
  AuthRefreshRevokedError,
  AuthRefreshTheftDetectedError,
  type IssuedRefreshToken,
} from './services/refresh-token.service';
export {
  LoginService,
  AuthInvalidCredentialsError,
  AuthUserDisabledError,
  AuthMfaRequiredError,
  type AuthenticatedPrincipal,
} from './services/login.service';
export { TotpService, type GeneratedTotpSecret } from './services/totp.service';
export {
  EmailVerificationTokenStore,
  AuthEmailVerificationInvalidError,
  hashEmailVerificationToken,
  mintEmailVerificationToken,
  type EmailVerificationStoreEntry,
  type IssuedEmailVerificationToken,
} from './services/email-verification-token.store';
export {
  RegistrationService,
  AuthEmailAlreadyRegisteredError,
  type RegistrationResult,
} from './services/registration.service';
export {
  EmailVerificationService,
  type EmailVerificationResult,
} from './services/email-verification.service';
export {
  PasswordResetTokenStore,
  AuthPasswordResetInvalidError,
  hashPasswordResetToken,
  mintPasswordResetToken,
  type PasswordResetStoreEntry,
  type IssuedPasswordResetToken,
} from './services/password-reset-token.store';
export {
  PasswordResetService,
  type PasswordResetResult,
} from './services/password-reset.service';
export { RegisterDto, RegisterSchema, type RegisterInput } from './dto/register.dto';
export {
  ForgotPasswordDto,
  ForgotPasswordSchema,
  type ForgotPasswordInput,
} from './dto/forgot-password.dto';
export {
  ResetPasswordDto,
  ResetPasswordSchema,
  type ResetPasswordInput,
} from './dto/reset-password.dto';
export {
  AuthCookieService,
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  ACCESS_COOKIE_PATH,
  REFRESH_COOKIE_PATH,
  CSRF_COOKIE_PATH,
  type AuthCookieOptions,
  type CsrfCookieOptions,
} from './services/auth-cookie.service';
export { AuthController } from './controllers/auth.controller';
export { UserRepository } from './repositories/user.repository';
export { LoginDto, LoginSchema, type LoginInput } from './dto/login.dto';
export {
  CsrfGuard,
  AuthCsrfMismatchError,
  CSRF_HEADER_NAME,
} from './guards/csrf.guard';
export {
  SkipCsrf,
  SKIP_CSRF_METADATA_KEY,
} from './guards/skip-csrf.decorator';
