/**
 * Unit tests for {@link renderTemplate} (task 5.5).
 *
 * Covers:
 *   - every template renders the expected Mexican-Spanish subject
 *   - the template-specific data (names, URLs, TTL) appears in BOTH
 *     the `text` and `html` bodies, so callers reliably surface it
 *     to every MUA regardless of preference.
 *   - user-controlled strings are HTML-escaped in the `html` body
 *     (and left verbatim in the `text` body, where there is nothing
 *     to escape).
 *   - rendering is deterministic — no timestamps or random ids
 *     creep into the output, so a future snapshot would be stable.
 *
 * Design refs: §4.2 (`infra/mailer`). Requirement refs: 1.1, 1.8, 4.1.
 */

import { describe, expect, it } from 'vitest';

import { escapeHtml, renderTemplate } from '../render-template';

describe('escapeHtml', () => {
  it('escapes the five OWASP-recommended characters', () => {
    expect(escapeHtml('<script>"&\'</script>')).toBe(
      '&lt;script&gt;&quot;&amp;&#39;&lt;/script&gt;',
    );
  });

  it('leaves plain ASCII untouched', () => {
    expect(escapeHtml('hola mundo')).toBe('hola mundo');
  });

  it('leaves non-ASCII letters (é, ñ) untouched', () => {
    // Mexican Spanish copy is common in this codebase; make sure
    // `renderTemplate` doesn't mangle it.
    expect(escapeHtml('Julián Peña')).toBe('Julián Peña');
  });
});

describe('renderTemplate auth.verify (requirement 1.1)', () => {
  const base = {
    displayName: 'Julián',
    verificationUrl: 'https://app.yadron.dev/verify?token=abc123',
  };

  it('uses the expected Mexican-Spanish subject', () => {
    const { subject } = renderTemplate('auth.verify', base);
    expect(subject).toBe('Verifica tu correo en Yadron');
  });

  it('includes the verification URL in both the text and html bodies', () => {
    const out = renderTemplate('auth.verify', base);
    expect(out.text).toContain(base.verificationUrl);
    expect(out.html).toContain(base.verificationUrl);
  });

  it('includes the display name in both the text and html bodies', () => {
    const out = renderTemplate('auth.verify', base);
    expect(out.text).toContain('Julián');
    expect(out.html).toContain('Julián');
  });

  it('escapes HTML-sensitive characters in the display name (html only)', () => {
    const out = renderTemplate('auth.verify', {
      ...base,
      displayName: '<script>alert(1)</script>',
    });
    // Plain-text body keeps the raw value — nothing to escape there.
    expect(out.text).toContain('<script>alert(1)</script>');
    // HTML body escapes it to harmless entities.
    expect(out.html).not.toContain('<script>alert(1)</script>');
    expect(out.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('is deterministic — no timestamps or random ids in the output', () => {
    const a = renderTemplate('auth.verify', base);
    const b = renderTemplate('auth.verify', base);
    expect(a).toEqual(b);
  });
});

describe('renderTemplate auth.reset (requirement 1.8)', () => {
  const base = {
    displayName: 'María',
    resetUrl: 'https://app.yadron.dev/reset?token=xyz789',
    expiresInMinutes: 60,
  };

  it('uses the expected Mexican-Spanish subject', () => {
    const { subject } = renderTemplate('auth.reset', base);
    expect(subject).toBe('Restablece tu contraseña de Yadron');
  });

  it('includes the reset URL and TTL in both bodies', () => {
    const out = renderTemplate('auth.reset', base);
    expect(out.text).toContain(base.resetUrl);
    expect(out.html).toContain(base.resetUrl);
    expect(out.text).toContain('60');
    expect(out.html).toContain('60');
  });

  it('escapes HTML-sensitive characters in the display name (html only)', () => {
    const out = renderTemplate('auth.reset', {
      ...base,
      displayName: 'A"B&C<D>',
    });
    expect(out.text).toContain('A"B&C<D>');
    expect(out.html).toContain('A&quot;B&amp;C&lt;D&gt;');
    expect(out.html).not.toContain('A"B&C<D>');
  });
});

describe('renderTemplate auth.invitation (requirement 4.1)', () => {
  const base = {
    inviterName: 'Ana',
    accountName: 'Logística Norte SA',
    acceptanceUrl: 'https://app.yadron.dev/invite?token=def456',
  };

  it('uses the expected Mexican-Spanish subject', () => {
    const { subject } = renderTemplate('auth.invitation', base);
    expect(subject).toBe('Invitación a unirte a Yadron');
  });

  it('includes the inviter name, account name, and URL in both bodies', () => {
    const out = renderTemplate('auth.invitation', base);
    expect(out.text).toContain(base.inviterName);
    expect(out.text).toContain(base.accountName);
    expect(out.text).toContain(base.acceptanceUrl);
    expect(out.html).toContain(base.inviterName);
    expect(out.html).toContain(base.accountName);
    expect(out.html).toContain(base.acceptanceUrl);
  });

  it('escapes HTML-sensitive characters in BOTH user-controlled fields', () => {
    const out = renderTemplate('auth.invitation', {
      inviterName: 'O"Reilly',
      accountName: 'Jones & <Co>',
      acceptanceUrl: base.acceptanceUrl,
    });
    // Text keeps raw values.
    expect(out.text).toContain('O"Reilly');
    expect(out.text).toContain('Jones & <Co>');
    // HTML escapes both.
    expect(out.html).toContain('O&quot;Reilly');
    expect(out.html).toContain('Jones &amp; &lt;Co&gt;');
    expect(out.html).not.toContain('O"Reilly');
    expect(out.html).not.toContain('Jones & <Co>');
  });

  it('uses a language-tagged HTML shell', () => {
    const { html } = renderTemplate('auth.invitation', base);
    // The shell declares es-MX so downstream clients can pick the
    // right language for screenreader + hyphenation heuristics.
    expect(html).toContain('lang="es-MX"');
  });
});
