/**
 * `MailhogMailerAdapter` — dispatches transactional email through
 * nodemailer against a local Mailhog SMTP sink (task 5.5).
 *
 * Intended environment:
 *   - `docker-compose.dev.yml` exposes Mailhog at `mailhog:1025` (SMTP)
 *     and `http://localhost:8025` (web UI). Developers run the API
 *     locally with `MAIL_DRIVER=mailhog` and inspect every sent
 *     message in the Mailhog inbox.
 *   - No authentication. TLS is disabled. Do NOT use this adapter
 *     against any real mail gateway.
 *
 * Requirement refs: 1.1 (verification), 1.8 (password reset), 4.1
 * (sub-user invitation). Design refs: §4.2 (`infra/mailer`).
 */

import { Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';

import { ConfigService } from '../../config/config.service';

import type {
  AdapterSendInput,
  IMailerAdapter,
  SendResult,
} from '../mailer.types';

@Injectable()
export class MailhogMailerAdapter implements IMailerAdapter {
  private readonly logger = new Logger(MailhogMailerAdapter.name);
  private readonly transport: Transporter;

  constructor(private readonly configService: ConfigService) {
    this.transport = createTransport({
      host: configService.mailHost,
      port: configService.mailPort,
      // Mailhog speaks plain SMTP on 1025. We also turn TLS negotiation
      // off explicitly so nodemailer does not attempt STARTTLS against
      // a sink that doesn't understand it (which would throw at send
      // time rather than at boot).
      secure: false,
      ignoreTLS: true,
      // Mailhog accepts any credentials — including none at all. Leave
      // `auth` undefined so nodemailer uses the anonymous path.
    });
  }

  async send(input: AdapterSendInput): Promise<SendResult> {
    const info = await this.transport.sendMail({
      from: input.from,
      to: input.to,
      subject: input.rendered.subject,
      text: input.rendered.text,
      html: input.rendered.html,
    });

    // nodemailer normalizes `messageId` to `<id@host>` and fills it
    // for every successful send. Guard anyway so we never crash on a
    // future transport that returns an empty string.
    const messageId =
      typeof info.messageId === 'string' && info.messageId.length > 0
        ? info.messageId
        : null;

    this.logger.log(
      `mailer_send driver=mailhog to=${input.to} from=${input.from} ` +
        `subject=${JSON.stringify(input.rendered.subject)} ` +
        `messageId=${messageId ?? '-'}`,
    );

    return { messageId };
  }
}
