/**
 * Global Mailer module (task 5.5).
 *
 * Wires `ConfigService#mailDriver` to one of three adapter
 * implementations at boot:
 *   - `log` (default): `LogMailerAdapter` — pino-only, safe for CI.
 *   - `mailhog`: `MailhogMailerAdapter` — nodemailer SMTP to the
 *     local Mailhog sink (`MAIL_HOST:MAIL_PORT`).
 *   - `postmark`: `PostmarkMailerAdapter` — stub, throws on send;
 *     real integration ships in Phase 1.
 *
 * Registered as `@Global()` so feature modules (Auth registration,
 * password reset, sub-user invitation) can inject `MailerService`
 * directly without re-importing this module — same pattern as
 * `PrismaModule`, `RedisModule`, `StorageModule`.
 *
 * Design refs: §4.2 (`infra/mailer`).
 * Requirement refs: 1.1, 1.8, 4.1.
 */

import { Global, Logger, Module } from '@nestjs/common';

import { ConfigModule } from '../config/config.module';
import { ConfigService } from '../config/config.service';

import { LogMailerAdapter } from './adapters/log-mailer.adapter';
import { MailhogMailerAdapter } from './adapters/mailhog-mailer.adapter';
import { PostmarkMailerAdapter } from './adapters/postmark-mailer.adapter';
import { MAILER_ADAPTER, MailerService } from './mailer.service';
import type { IMailerAdapter } from './mailer.types';

/**
 * Factory that materializes the correct adapter based on the
 * configured driver. Kept as an exported function so the future
 * Phase 1 work can unit-test the selection logic without booting
 * Nest.
 */
export function buildMailerAdapter(
  configService: ConfigService,
): IMailerAdapter {
  const driver = configService.mailDriver;
  switch (driver) {
    case 'log':
      return new LogMailerAdapter();
    case 'mailhog':
      return new MailhogMailerAdapter(configService);
    case 'postmark':
      return new PostmarkMailerAdapter(configService);
    default: {
      // Exhaustiveness guard — the zod enum already rejects anything
      // else, but this keeps the factory total if the union widens.
      const _exhaustive: never = driver;
      new Logger('MailerModule').warn(
        `Unknown MAIL_DRIVER=${String(_exhaustive)}, falling back to log adapter.`,
      );
      return new LogMailerAdapter();
    }
  }
}

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: MAILER_ADAPTER,
      useFactory: (configService: ConfigService): IMailerAdapter =>
        buildMailerAdapter(configService),
      inject: [ConfigService],
    },
    MailerService,
  ],
  exports: [MailerService],
})
export class MailerModule {}
