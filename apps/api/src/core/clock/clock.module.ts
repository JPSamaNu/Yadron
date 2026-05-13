/**
 * Nest module that exposes the production `Clock` globally.
 *
 * Unit tests bypass the module and instantiate `FixedClock` directly;
 * service code reads the token via `@Inject(CLOCK)`.
 */

import { Global, Module } from '@nestjs/common';

import { CLOCK, SystemClock, type Clock } from './clock';

@Global()
@Module({
  providers: [
    {
      provide: CLOCK,
      useFactory: (): Clock => new SystemClock(),
    },
  ],
  exports: [CLOCK],
})
export class ClockModule {}
