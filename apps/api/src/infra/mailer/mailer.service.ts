/**
 * `MailerService` — the single entry point for transactional email
 * across the API (task 5.5).
 *
 * Design refs: §4.2 (`infra/mailer`). Requirement refs: 1.1
 * (verification email on registration), 1.8 (password-reset token
 * email), 4.1 (sub-user invitation email).
 *
 * Responsibilities:
 *   - Select the adapter at construction time based on
 *     `ConfigService#mailDriver`. A later runtime swap (A/B, tenant
 *     override) would require a factory, not a getter — out of scope
 *     for P0.
 *   - Render the requested template via the pure {@link renderTemplate}
 *     helper.
 *   - Resolve the `From:` address (`ConfigService#mailFrom`) so
 *     adapters never have to read config themselves.
 *   - Delegate the actual transport to the chosen adapter.
 *
 * Callers (Auth registration task 8.6, password reset task 8.7, Users
 * invitation task 4.1 in Phase 1) inject `MailerService` and call
 * `send({ to, template, data })`. Failures surface as rejected
 * promises; callers wrap in their own retry/outbox as needed.
 */

import { Inject, Injectable, Logger } from '@nestjs/common';

import { ConfigService } from '../config/config.service';

import {
  type IMailerAdapter,
  type SendEmailInput,
  type SendResult,
  type TemplateId,
} from './mailer.types';
import { renderTemplate } from './render-template';

/**
 * DI token used by `MailerModule` to wire the correct adapter instance
 * into the service. A symbol avoids colliding with anything in the
 * string-token namespace.
 */
export const MAILER_ADAPTER = Symbol('yadron.mailer.adapter');

@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);

  constructor(
    private readonly configService: ConfigService,
    @Inject(MAILER_ADAPTER) private readonly adapter: IMailerAdapter,
  ) {
    // `adapter` is an object implementing `IMailerAdapter`; its
    // runtime constructor name is read reflectively so this service
    // doesn't need a static dependency on the concrete adapter
    // classes (each lives in its own file).
    const adapterName = (
      adapter as { constructor?: { name?: string } }
    ).constructor?.name ?? 'UnknownAdapter';
    this.logger.log(
      `MailerService initialized driver=${configService.mailDriver} ` +
        `from=${configService.mailFrom} adapter=${adapterName}`,
    );
  }

  /**
   * Dispatch a transactional email. Validates `to` minimally and
   * renders the template via the pure helper before delegating to the
   * active adapter.
   *
   * The generic parameter `T extends TemplateId` lets TypeScript
   * narrow `data` to the correct per-template shape, so callers can't
   * pass `auth.reset` fields against `auth.verify`.
   */
  async send<T extends TemplateId>(
    input: SendEmailInput<T>,
  ): Promise<SendResult> {
    if (typeof input.to !== 'string' || input.to.trim() === '') {
      throw new Error('MailerService#send: `to` must be a non-empty string.');
    }

    const rendered = renderTemplate(input.template, input.data);
    return this.adapter.send({
      to: input.to,
      from: this.configService.mailFrom,
      rendered,
    });
  }
}
