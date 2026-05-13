/**
 * `LogMailerAdapter` — stdout-only adapter used for unit tests, CI, and
 * local dev when Mailhog isn't running (task 5.5).
 *
 * Emits a single structured pino line per send containing `to`,
 * `from`, and `subject`. We deliberately do NOT log the rendered body
 * (may contain user-controlled strings that aren't interesting in
 * CI and bloat log volume); callers that need to inspect a rendered
 * email use the Mailhog driver or the `render-template.spec` suite.
 *
 * Returns `{ messageId: null }` — there is no MTA round-trip, so no
 * upstream id exists.
 *
 * Design refs: §4.2 (`infra/mailer`). Requirement refs: 1.1, 1.8, 4.1.
 */

import { Injectable, Logger } from '@nestjs/common';

import type {
  AdapterSendInput,
  IMailerAdapter,
  SendResult,
} from '../mailer.types';

@Injectable()
export class LogMailerAdapter implements IMailerAdapter {
  private readonly logger = new Logger(LogMailerAdapter.name);

  async send(input: AdapterSendInput): Promise<SendResult> {
    // Structured single-line log — mirrors the `outbound_http ...`
    // convention from `HttpClientService` so ops greps look the same
    // across infra modules.
    this.logger.log(
      `mailer_send driver=log to=${input.to} from=${input.from} ` +
        `subject=${JSON.stringify(input.rendered.subject)}`,
    );
    return { messageId: null };
  }
}
