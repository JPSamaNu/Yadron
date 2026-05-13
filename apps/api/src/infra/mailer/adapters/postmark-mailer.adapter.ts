/**
 * `PostmarkMailerAdapter` — production adapter stub (task 5.5).
 *
 * The real Postmark integration ships in Phase 1. For now the stub
 * throws a deterministic `MAIL_ADAPTER_NOT_IMPLEMENTED` error on the
 * first `send` call so a misconfigured production deploy fails fast
 * instead of silently swallowing messages.
 *
 * The token is read from config at construction time (even though it
 * is unused) so boot-time misconfiguration (e.g. `MAIL_DRIVER=postmark`
 * without `MAIL_POSTMARK_TOKEN`) surfaces in a single log line rather
 * than on the first send attempt.
 *
 * Design refs: §4.2 (`infra/mailer`). Requirement refs: 1.1, 1.8, 4.1.
 */

import { Injectable, Logger } from '@nestjs/common';

import { ConfigService } from '../../config/config.service';

import {
  type AdapterSendInput,
  type IMailerAdapter,
  MAIL_ADAPTER_NOT_IMPLEMENTED_MESSAGE,
  type SendResult,
} from '../mailer.types';

@Injectable()
export class PostmarkMailerAdapter implements IMailerAdapter {
  private readonly logger = new Logger(PostmarkMailerAdapter.name);

  constructor(private readonly configService: ConfigService) {
    if (this.configService.mailPostmarkToken === undefined) {
      this.logger.warn(
        'MAIL_DRIVER=postmark but MAIL_POSTMARK_TOKEN is unset — every send will throw MAIL_ADAPTER_NOT_IMPLEMENTED until the Phase 1 integration lands.',
      );
    } else {
      this.logger.warn(
        'PostmarkMailerAdapter is a stub — the real integration ships in Phase 1. Sends will throw MAIL_ADAPTER_NOT_IMPLEMENTED.',
      );
    }
  }

  async send(_input: AdapterSendInput): Promise<SendResult> {
    throw new Error(MAIL_ADAPTER_NOT_IMPLEMENTED_MESSAGE);
  }
}
