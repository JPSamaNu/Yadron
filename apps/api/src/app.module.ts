import { Module } from '@nestjs/common';

import { AppController } from './app.controller';
import { AuditModule } from './audit/audit.module';
import { ConfigModule } from './infra/config/config.module';
import { HttpClientModule } from './infra/http/http-client.module';
import { LoggerModule } from './infra/logger/logger.module';
import { MailerModule } from './infra/mailer/mailer.module';
import { PrismaModule } from './infra/prisma/prisma.module';
import { QueueModule } from './infra/queue/queue.module';
import { RedisModule } from './infra/redis/redis.module';
import { SentryModule } from './infra/sentry/sentry.module';
import { StorageModule } from './infra/storage/storage.module';
import { AccountsModule } from './modules/accounts/accounts.module';
import { AddressesModule } from './modules/addresses/addresses.module';
import { AuthModule } from './modules/auth/auth.module';
import { BalanceModule } from './modules/balance';
import { CarriersModule } from './modules/carriers/carriers.module';
import { PermissionsModule } from './modules/permissions/permissions.module';
import { QuotingModule } from './modules/quoting/quoting.module';
import { RatesModule } from './modules/rates/rates.module';
import { ShipmentsModule } from './modules/shipments/shipments.module';
import { UsersModule } from './modules/users/users.module';
import { OutboxModule } from './outbox/outbox.module';

/**
 * Root Nest module.
 *
 * Wires the global `ConfigModule` (task 2.2), `LoggerModule` (task 2.4),
 * `SentryModule` (task 2.6), `PrismaModule` (task 3.1), `RedisModule`
 * (task 5.1), `QueueModule` (task 5.2), `StorageModule` (task 5.3),
 * `HttpClientModule` (task 5.4), `MailerModule` (task 5.5),
 * `AuditModule` (task 6.1), and `OutboxModule` (task 7.1) so every
 * other module can inject their public services. Feature modules are
 * added as subsequent tasks land — task 8.1 adds `AuthModule`; task
 * 9.5/9.6 adds `PermissionsModule` which registers the global
 * `PermissionGuard` via `APP_GUARD`.
 */
@Module({
  imports: [
    ConfigModule,
    LoggerModule,
    SentryModule,
    PrismaModule,
    RedisModule,
    QueueModule,
    StorageModule,
    HttpClientModule,
    MailerModule,
    AuditModule,
    OutboxModule,
    BalanceModule,
    AuthModule,
    PermissionsModule,
    AccountsModule,
    UsersModule,
    AddressesModule,
    CarriersModule,
    RatesModule,
    QuotingModule,
    ShipmentsModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
