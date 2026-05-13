import { Global, Module } from '@nestjs/common';

import { ConfigService } from './config.service';
import { type Env, loadEnv } from './env';

/**
 * Injection token for the raw validated `Env` object. Consumers should prefer
 * `ConfigService`; the token exists so the factory can wire it cleanly.
 */
const ENV_TOKEN = Symbol('yadron.env');

/**
 * Global configuration module.
 *
 * Requirement 23.6 — `ConfigService` is the single point of access to env
 * values. `loadEnv()` runs once at boot; an invalid env fails fast with a
 * descriptive zod error before any other module starts.
 *
 * Design refs: §1.20, §4.2.
 */
@Global()
@Module({
  providers: [
    {
      provide: ENV_TOKEN,
      useFactory: (): Env => loadEnv(),
    },
    {
      provide: ConfigService,
      useFactory: (env: Env): ConfigService => new ConfigService(env),
      inject: [ENV_TOKEN],
    },
  ],
  exports: [ConfigService],
})
export class ConfigModule {}
