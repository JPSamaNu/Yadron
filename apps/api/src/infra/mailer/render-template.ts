/**
 * Pure template renderer for the transactional mailer (task 5.5).
 *
 * Rendering stays a plain function (no DI, no I/O, no `Date.now`) so
 * the three templates are deterministic and the `render-template.spec`
 * snapshot suite compares byte-for-byte across runs. User-controlled
 * strings are HTML-escaped before interpolation into the `html` body;
 * the `text` body is plain UTF-8 and needs no escaping.
 *
 * Copy is Mexican Spanish per the project's product language
 * (`"Verifica tu correo"`, `"Restablece tu contraseña"`,
 * `"Invitación a unirte"`).
 *
 * Design refs: §4.2 (`infra/mailer`).
 * Requirement refs: 1.1 (verification email), 1.8 (password-reset
 * email), 4.1 (sub-user invitation email).
 */

import type {
  AuthInvitationData,
  AuthResetData,
  AuthVerifyData,
  RenderedTemplate,
  TemplateDataMap,
  TemplateId,
} from './mailer.types';

/**
 * HTML-escape a user-controlled string before interpolating into the
 * `html` body. Covers the five OWASP-cheatsheet-recommended chars;
 * the text body does not need escaping because it is rendered as
 * plain text by every MUA.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Wrap a plain-text body in a minimal HTML skeleton. Kept inline to
 * avoid a separate CSS pipeline — transactional emails in P0 only need
 * to render text cleanly on desktop + mobile clients. Phase 2 can
 * replace this with a proper MJML pipeline without breaking the
 * renderer contract.
 */
function htmlShell(title: string, bodyHtml: string): string {
  // `title` is rendered in `<title>` (screenreader + inbox preview) and
  // also as an `<h1>`. Both consume the already-escaped value.
  const safeTitle = escapeHtml(title);
  return (
    `<!doctype html>` +
    `<html lang="es-MX">` +
    `<head>` +
    `<meta charset="utf-8">` +
    `<title>${safeTitle}</title>` +
    `</head>` +
    `<body>` +
    `<h1>${safeTitle}</h1>` +
    bodyHtml +
    `</body>` +
    `</html>`
  );
}

/**
 * Render the `auth.verify` template (requirement 1.1).
 *
 * The verification URL is not escaped — it is a URL, and we build it
 * ourselves upstream. `displayName` is user-controlled and therefore
 * escaped before interpolation.
 */
function renderVerify(data: AuthVerifyData): RenderedTemplate {
  const subject = 'Verifica tu correo en Yadron';
  const name = data.displayName;
  const url = data.verificationUrl;
  const safeName = escapeHtml(name);

  const text =
    `Hola ${name},\n\n` +
    `Gracias por registrarte en Yadron. ` +
    `Para activar tu cuenta, confirma tu correo en la siguiente liga:\n\n` +
    `${url}\n\n` +
    `Si no creaste esta cuenta, ignora este mensaje.\n\n` +
    `— Equipo Yadron`;

  const html = htmlShell(
    'Verifica tu correo',
    `<p>Hola ${safeName},</p>` +
      `<p>Gracias por registrarte en Yadron. ` +
      `Para activar tu cuenta, confirma tu correo con el siguiente enlace:</p>` +
      `<p><a href="${url}">Verificar mi correo</a></p>` +
      `<p>O copia y pega esta liga en tu navegador: ${url}</p>` +
      `<p>Si no creaste esta cuenta, ignora este mensaje.</p>` +
      `<p>— Equipo Yadron</p>`,
  );

  return { subject, text, html };
}

/**
 * Render the `auth.reset` template (requirement 1.8).
 *
 * `expiresInMinutes` is rendered as an integer — callers should pass
 * a whole-minute value (typically `60`). We do not clamp here so an
 * unusual value surfaces clearly in the inbox instead of being
 * silently rewritten.
 */
function renderReset(data: AuthResetData): RenderedTemplate {
  const subject = 'Restablece tu contraseña de Yadron';
  const name = data.displayName;
  const url = data.resetUrl;
  const ttl = data.expiresInMinutes;
  const safeName = escapeHtml(name);

  const text =
    `Hola ${name},\n\n` +
    `Recibimos una solicitud para restablecer tu contraseña. ` +
    `Puedes hacerlo con la siguiente liga, válida durante ${ttl} minutos:\n\n` +
    `${url}\n\n` +
    `Si tú no solicitaste este cambio, ignora este mensaje y tu contraseña permanecerá igual.\n\n` +
    `— Equipo Yadron`;

  const html = htmlShell(
    'Restablece tu contraseña',
    `<p>Hola ${safeName},</p>` +
      `<p>Recibimos una solicitud para restablecer tu contraseña. ` +
      `Puedes hacerlo con el siguiente enlace, válido durante <strong>${ttl}</strong> minutos:</p>` +
      `<p><a href="${url}">Restablecer mi contraseña</a></p>` +
      `<p>O copia y pega esta liga en tu navegador: ${url}</p>` +
      `<p>Si tú no solicitaste este cambio, ignora este mensaje y tu contraseña permanecerá igual.</p>` +
      `<p>— Equipo Yadron</p>`,
  );

  return { subject, text, html };
}

/**
 * Render the `auth.invitation` template (requirement 4.1).
 *
 * Both `inviterName` and `accountName` are user-controlled and
 * therefore HTML-escaped before interpolation into the HTML body.
 */
function renderInvitation(data: AuthInvitationData): RenderedTemplate {
  const subject = 'Invitación a unirte a Yadron';
  const inviter = data.inviterName;
  const account = data.accountName;
  const url = data.acceptanceUrl;
  const safeInviter = escapeHtml(inviter);
  const safeAccount = escapeHtml(account);

  const text =
    `Hola,\n\n` +
    `${inviter} te invitó a unirte a la cuenta "${account}" en Yadron como sub-usuario. ` +
    `Acepta la invitación y define tu contraseña con la siguiente liga:\n\n` +
    `${url}\n\n` +
    `Si no esperabas esta invitación, ignora este mensaje.\n\n` +
    `— Equipo Yadron`;

  const html = htmlShell(
    'Invitación a unirte',
    `<p>Hola,</p>` +
      `<p><strong>${safeInviter}</strong> te invitó a unirte a la cuenta ` +
      `<strong>${safeAccount}</strong> en Yadron como sub-usuario. ` +
      `Acepta la invitación y define tu contraseña con el siguiente enlace:</p>` +
      `<p><a href="${url}">Aceptar invitación</a></p>` +
      `<p>O copia y pega esta liga en tu navegador: ${url}</p>` +
      `<p>Si no esperabas esta invitación, ignora este mensaje.</p>` +
      `<p>— Equipo Yadron</p>`,
  );

  return { subject, text, html };
}

/**
 * Exhaustiveness helper. A stray `TemplateId` added to the union but
 * not to the switch below causes a compile error here rather than a
 * silent fall-through to a generic "unknown template" branch.
 */
function assertNever(value: never): never {
  throw new Error(`Unhandled mailer template id: ${String(value)}`);
}

/**
 * Render a transactional email. Pure function — the same input always
 * produces the same output, which is what the snapshot suite relies
 * on.
 */
export function renderTemplate<T extends TemplateId>(
  template: T,
  data: TemplateDataMap[T],
): RenderedTemplate {
  switch (template) {
    case 'auth.verify':
      return renderVerify(data as AuthVerifyData);
    case 'auth.reset':
      return renderReset(data as AuthResetData);
    case 'auth.invitation':
      return renderInvitation(data as AuthInvitationData);
    default:
      return assertNever(template);
  }
}
