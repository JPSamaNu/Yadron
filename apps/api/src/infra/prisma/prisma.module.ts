/**
 * Global Prisma module (task 3.1).
 *
 * Exposes {@link PrismaService} as a global provider so every Nest module
 * can `constructor(private readonly prisma: PrismaService)` without
 * re-importing this module. Design §4.2 keeps infra globals out of feature
 * modules' import lists.
 */

import { Global, Module } from '@nestjs/common';

import { ConfigModule } from '../config/config.module';

import { PrismaService } from './prisma.service';

@Global()
@Module({
  imports: [ConfigModule],
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
