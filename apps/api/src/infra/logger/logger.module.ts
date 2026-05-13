import { Module } from '@nestjs/common';
import { LoggerModule as PinoLoggerModule } from 'nestjs-pino';

import { ConfigModule } from '../config/config.module';
import { ConfigService } from '../config/config.service';

import { buildLoggerOptions } from './logger.config';

/**
 * Global logging module — wires `nestjs-pino` with the options produced by
 * {@link buildLoggerOptions}. Every HTTP request is tagged with a `traceId`
 * (either the inbound `X-Request-Id` header or a generated UUID) and a
 * `request completed` JSON line is emitted on response with the fields
 * requirement 25.1 mandates: `traceId`, `method`, `path`, `statusCode`,
 * `durationMs`, plus `userId`/`accountId` once task 8.4 provides them.
 *
 * Design refs: §1.16 (observability stack), §4.2 (`infra/logger`).
 */
@Module({
  imports: [
    PinoLoggerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        buildLoggerOptions(configService),
    }),
  ],
  exports: [PinoLoggerModule],
})
export class LoggerModule {}
