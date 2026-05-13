/**
 * Unit tests for {@link MailerService} + adapter selection (task 5.5).
 *
 * Covers the contract surfaced in design §4.2 (`infra/mailer`) and
 * requirements 1.1 / 1.8 / 4.1:
 *   - `buildMailerAdapter` picks the right adapter for each driver.
 *   - `MailerService#send` validates `to` is a non-empty string.
 *   - The log adapter emits exactly one pino line containing the
 *     `to`, `from`, and subject, and returns `{ messageId: null }`.
 *   - The Mailhog adapter calls `nodemailer.createTransport` with the
 *     SMTP host/port from `ConfigService` and forwards the rendered
 *     subject / text / html / from / to to `sendMail`, then returns
 *     the upstream `messageId`.
 *   - The Postmark adapter throws `MAIL_ADAPTER_NOT_IMPLEMENTED` on
 *     first send (real integration lands in Phase 1).
 *
 * `nodemailer.createTransport` is mocked so no SMTP socket is opened.
 * The Nest `Logger.log` is spied so assertions don't depend on
 * stdout.
 */

import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ConfigService } from '../../config/config.service';
import { loadEnv } from '../../config/env';
import { LogMailerAdapter } from '../adapters/log-mailer.adapter';
import { MailhogMailerAdapter } from '../adapters/mailhog-mailer.adapter';
import { PostmarkMailerAdapter } from '../adapters/postmark-mailer.adapter';
import { buildMailerAdapter } from '../mailer.module';
import { MailerService } from '../mailer.service';
import {
  MAIL_ADAPTER_NOT_IMPLEMENTED_MESSAGE,
  type SendEmailInput,
} from '../mailer.types';

// ---------------------------------------------------------------------------
// nodemailer mock — one sendMail spy, one createTransport spy so tests can
// assert the Mailhog adapter uses the configured host/port and forwards the
// rendered message verbatim.
// ---------------------------------------------------------------------------

const sendMailMock = vi.fn();
const createTransportMock = vi.fn();

vi.mock('nodemailer', () => ({
  // Nest lands on `nodemailer.createTransport(...)` — the mocked
  // factory returns an object exposing `sendMail`. Both spies are
  // accessible via the module-scoped vars above so assertions can
  // read `.mock.calls` directly.
  createTransport: (...args: unknown[]) =>
    (createTransportMock as unknown as (...a: unknown[]) => unknown)(...args),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeConfig(
  overrides: Record<string, string | undefined> = {},
): ConfigService {
  return new ConfigService(
    loadEnv({
      NODE_ENV: 'test',
      ...overrides,
    }),
  );
}

function sampleVerifyInput(): SendEmailInput<'auth.verify'> {
  return {
    to: 'user@example.com',
    template: 'auth.verify',
    data: {
      displayName: 'Julián',
      verificationUrl: 'https://app.yadron.dev/verify?token=abc',
    },
  };
}

beforeEach(() => {
  sendMailMock.mockReset();
  createTransportMock.mockReset();
  createTransportMock.mockReturnValue({ sendMail: sendMailMock });
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Adapter selection
// ---------------------------------------------------------------------------

describe('buildMailerAdapter', () => {
  it('returns LogMailerAdapter when MAIL_DRIVER=log (default)', () => {
    const adapter = buildMailerAdapter(makeConfig());
    expect(adapter).toBeInstanceOf(LogMailerAdapter);
  });

  it('returns MailhogMailerAdapter when MAIL_DRIVER=mailhog', () => {
    const adapter = buildMailerAdapter(
      makeConfig({ MAIL_DRIVER: 'mailhog' }),
    );
    expect(adapter).toBeInstanceOf(MailhogMailerAdapter);
  });

  it('returns PostmarkMailerAdapter when MAIL_DRIVER=postmark', () => {
    const adapter = buildMailerAdapter(
      makeConfig({ MAIL_DRIVER: 'postmark' }),
    );
    expect(adapter).toBeInstanceOf(PostmarkMailerAdapter);
  });
});

// ---------------------------------------------------------------------------
// MailerService core contract
// ---------------------------------------------------------------------------

describe('MailerService — input validation', () => {
  it('rejects an empty `to`', async () => {
    const config = makeConfig();
    const service = new MailerService(config, new LogMailerAdapter());
    await expect(
      service.send({
        to: '',
        template: 'auth.verify',
        data: {
          displayName: 'x',
          verificationUrl: 'https://example.com/x',
        },
      }),
    ).rejects.toThrow(/non-empty string/);
  });
});

// ---------------------------------------------------------------------------
// Log adapter
// ---------------------------------------------------------------------------

describe('MailerService + LogMailerAdapter', () => {
  it('emits a single structured pino line containing to/from/subject', async () => {
    const config = makeConfig();
    const adapter = new LogMailerAdapter();
    const service = new MailerService(config, adapter);

    // Spy on Nest's Logger prototype so we capture both the service's
    // init line and the adapter's send line without racing stdout.
    const logSpy = vi.spyOn(Logger.prototype, 'log');

    const result = await service.send(sampleVerifyInput());

    expect(result).toEqual({ messageId: null });
    // Find the mailer_send line specifically — the service also logs
    // an init line at construction, so filter before asserting.
    const sendLines = logSpy.mock.calls
      .map((args) => String(args[0]))
      .filter((msg) => msg.startsWith('mailer_send '));
    expect(sendLines).toHaveLength(1);
    const line = sendLines[0] ?? '';
    expect(line).toContain('driver=log');
    expect(line).toContain('to=user@example.com');
    expect(line).toContain('from=no-reply@yadron.dev');
    expect(line).toContain('"Verifica tu correo en Yadron"');
  });
});

// ---------------------------------------------------------------------------
// Mailhog adapter
// ---------------------------------------------------------------------------

describe('MailerService + MailhogMailerAdapter', () => {
  it('wires nodemailer with MAIL_HOST and MAIL_PORT from config', () => {
    const config = makeConfig({
      MAIL_DRIVER: 'mailhog',
      MAIL_HOST: 'mailhog.test',
      MAIL_PORT: '2525',
    });
    new MailhogMailerAdapter(config);

    expect(createTransportMock).toHaveBeenCalledTimes(1);
    const opts = createTransportMock.mock.calls[0]?.[0] as Record<
      string,
      unknown
    >;
    expect(opts['host']).toBe('mailhog.test');
    expect(opts['port']).toBe(2525);
    expect(opts['secure']).toBe(false);
    expect(opts['ignoreTLS']).toBe(true);
    expect(opts['auth']).toBeUndefined();
  });

  it('forwards the rendered message to nodemailer#sendMail and returns the upstream messageId', async () => {
    sendMailMock.mockResolvedValueOnce({
      messageId: '<abc@mailhog>',
    });

    const config = makeConfig({ MAIL_DRIVER: 'mailhog' });
    const adapter = new MailhogMailerAdapter(config);
    const service = new MailerService(config, adapter);

    const result = await service.send(sampleVerifyInput());

    expect(result).toEqual({ messageId: '<abc@mailhog>' });
    expect(sendMailMock).toHaveBeenCalledTimes(1);
    const call = sendMailMock.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(call['to']).toBe('user@example.com');
    expect(call['from']).toBe('no-reply@yadron.dev');
    expect(call['subject']).toBe('Verifica tu correo en Yadron');
    // Both bodies are forwarded so every MUA can render the message.
    expect(typeof call['text']).toBe('string');
    expect(typeof call['html']).toBe('string');
    expect(String(call['text'])).toContain(
      'https://app.yadron.dev/verify?token=abc',
    );
    expect(String(call['html'])).toContain(
      'https://app.yadron.dev/verify?token=abc',
    );
  });

  it('returns messageId=null when nodemailer omits the upstream id', async () => {
    sendMailMock.mockResolvedValueOnce({});
    const config = makeConfig({ MAIL_DRIVER: 'mailhog' });
    const adapter = new MailhogMailerAdapter(config);
    const service = new MailerService(config, adapter);

    const result = await service.send(sampleVerifyInput());
    expect(result).toEqual({ messageId: null });
  });
});

// ---------------------------------------------------------------------------
// Postmark adapter (Phase 1 stub)
// ---------------------------------------------------------------------------

describe('MailerService + PostmarkMailerAdapter', () => {
  it('throws MAIL_ADAPTER_NOT_IMPLEMENTED on first send', async () => {
    const config = makeConfig({
      MAIL_DRIVER: 'postmark',
      MAIL_POSTMARK_TOKEN: 'pm-token-stub',
    });
    const adapter = new PostmarkMailerAdapter(config);
    const service = new MailerService(config, adapter);

    await expect(service.send(sampleVerifyInput())).rejects.toThrow(
      MAIL_ADAPTER_NOT_IMPLEMENTED_MESSAGE,
    );
  });

  it('throws even when MAIL_POSTMARK_TOKEN is unset (stub, Phase 1 fills it in)', async () => {
    const config = makeConfig({ MAIL_DRIVER: 'postmark' });
    const adapter = new PostmarkMailerAdapter(config);
    const service = new MailerService(config, adapter);

    await expect(service.send(sampleVerifyInput())).rejects.toThrow(
      MAIL_ADAPTER_NOT_IMPLEMENTED_MESSAGE,
    );
  });
});
