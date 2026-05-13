/**
 * Global HTTP client module (task 5.4).
 *
 * Registers {@link HttpClientService} as a global provider so every
 * carrier / PAC / payment-gateway adapter can inject it without
 * re-importing this module. Mirrors the `PrismaModule` / `RedisModule`
 * pattern from design §4.2.
 */

import { Global, Module } from '@nestjs/common';

import { ConfigModule } from '../config/config.module';

import { HttpClientService } from './http-client.service';

@Global()
@Module({
  imports: [ConfigModule],
  providers: [HttpClientService],
  exports: [HttpClientService],
})
export class HttpClientModule {}
