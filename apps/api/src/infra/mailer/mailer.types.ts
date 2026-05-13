/**
 * Public types for the transactional mailer (task 5.5).
 *
 * Design refs: §4.2 (`infra/mailer`) — this is the only place feature
 * modules look up the template contract. Auth (task 8.6, 8.7) and
 * Users (task 4.1 invitation flow) depend on {@link TemplateId} and
 * the per-template data shapes defined here; adapters (log / mailhog
 * / postmark) consume {@link IMailerAdapter}.
 *
 * Requirement refs:
 *   - 1.1 — verification email on registration (`auth.verify`).
 *   - 1.8 — password-reset token email (`auth.reset`).
 *   - 4.1 — sub-user invitation email (`auth.invitation`).
 *
 * Everything in this file is framework-agnostic so the renderer and
 * adapters can import it without pulling in NestJS decorators.
 */

/**
 * Canonical set of transactional templates the API emits in P0.
 *
 * Extending this union is intentionally friction-heavy: every new
 * template requires a data shape in {@link TemplateDataMap} AND a
 * rendering branch in `renderTemplate`, which guarantees the type
 * checker (and the `render-template.spec.ts` snapshot suite) catch
 * half-wired templates at compile time.
 */
export type TemplateId = 'auth.verify' | 'auth.reset' | 'auth.invitation';

/**
 * Data shape for `auth.verify` (requirement 1.1).
 *
 * The verification URL is opaque to the mailer — auth services (task
 * 8.6) construct it with a single-use token and pass the full URL
 * string so this layer never has to know token encoding details.
 */
export interface AuthVerifyData {
  /** User's chosen display name. HTML-escaped in the rendered output. */
  displayName: string;
  /** Fully-qualified verification link (includes the single-use token). */
  verificationUrl: string;
}

/**
 * Data shape for `auth.reset` (requirement 1.8).
 *
 * Token TTL lives in the data payload so copy stays accurate if
 * operators later tune the 60-minute window without a code change
 * to the template.
 */
export interface AuthResetData {
  /** User's display name. HTML-escaped in the rendered output. */
  displayName: string;
  /** Fully-qualified password-reset link (includes the single-use token). */
  resetUrl: string;
  /** Token validity window, in minutes. Surfaced in the copy. */
  expiresInMinutes: number;
}

/**
 * Data shape for `auth.invitation` (requirement 4.1).
 *
 * `inviterName` and `accountName` are both user-controlled. Rendering
 * HTML-escapes them so a crafted account name cannot inject markup
 * into the recipient's inbox.
 */
export interface AuthInvitationData {
  /** Display name of the user who created the invitation. */
  inviterName: string;
  /** Account (org) the invitee is being invited into. */
  accountName: string;
  /** Fully-qualified acceptance link (includes the single-use token). */
  acceptanceUrl: string;
}

/**
 * Per-template data contract. Keys MUST match {@link TemplateId} so
 * `SendEmailInput<T>` can discriminate on the template id and narrow
 * `data` to the correct interface without a cast.
 */
export interface TemplateDataMap {
  'auth.verify': AuthVerifyData;
  'auth.reset': AuthResetData;
  'auth.invitation': AuthInvitationData;
}

/**
 * Input accepted by `MailerService#send`. The generic parameter lets
 * TypeScript narrow `data` to the matching shape so callers cannot
 * pass an `auth.reset` payload against the `auth.verify` template.
 */
export interface SendEmailInput<T extends TemplateId = TemplateId> {
  /** Recipient email. One-address-per-call by design — bulk sends are a
   *  separate concern handled by a future Notifications module. */
  to: string;
  /** Discriminant picking the template. */
  template: T;
  /** Template-specific data. Narrowed by `T`. */
  data: TemplateDataMap[T];
}

/**
 * Output of `renderTemplate`. Every transactional email ships with a
 * plain-text alternative so downstream MTAs and text-only clients
 * (still common in logistics ops) render something useful.
 */
export interface RenderedTemplate {
  /** Subject line (no trailing newline). */
  subject: string;
  /** Plain-text body (UTF-8). */
  text: string;
  /** HTML body (UTF-8). User-controlled fields are escaped. */
  html: string;
}

/**
 * Result of a successful send.
 *
 * `messageId` is the upstream provider's id (SMTP Message-ID for
 * mailhog / nodemailer, Postmark message id in Phase 1) when
 * available, or `null` for the log adapter which never talks to an
 * MTA. Callers that persist audit trails for sent mails can store
 * the string verbatim; a `null` is acceptable and documented.
 */
export interface SendResult {
  messageId: string | null;
}

/**
 * Input handed to an adapter. The service renders the template and
 * resolves the `from` address before delegation, so adapters never
 * touch the template registry or the env — that keeps each adapter
 * small and trivial to unit-test.
 */
export interface AdapterSendInput {
  /** Recipient email. */
  to: string;
  /** Sender email (resolved from `MAIL_FROM`). */
  from: string;
  /** Pre-rendered subject / text / html triple. */
  rendered: RenderedTemplate;
}

/**
 * Adapter boundary. Log / Mailhog / Postmark each implement this in
 * their own file, and {@link MailerService} picks one at construction
 * time based on `ConfigService#mailDriver`.
 */
export interface IMailerAdapter {
  send(input: AdapterSendInput): Promise<SendResult>;
}

/**
 * Error message emitted by the Postmark adapter stub (Phase 1 placeholder).
 *
 * Shared constant so the service test can assert against it without
 * duplicating the string literal.
 */
export const MAIL_ADAPTER_NOT_IMPLEMENTED_MESSAGE =
  'MAIL_ADAPTER_NOT_IMPLEMENTED: the Postmark adapter will ship in Phase 1; set MAIL_DRIVER=log or MAIL_DRIVER=mailhog until then.';
