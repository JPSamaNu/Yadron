/**
 * `PrismaService` — the single entry point for database access across the
 * API.
 *
 * Design refs:
 *   - §1.4 (PostgreSQL 16) — Prisma is the ORM of record.
 *   - §1.5 — `$queryRaw` is the designated escape hatch for PG-specific
 *     features like `ltree` operators and CTEs.
 *   - §4.2 (`infra/prisma`).
 *
 * Lifecycle:
 *   - `onModuleInit` connects to Postgres if `DATABASE_URL` is configured.
 *     When it is not configured the service stays in an intentionally
 *     lazy state — the process still boots so `/healthz`, config tests,
 *     and the OpenAPI document remain reachable without a database.
 *   - `onModuleDestroy` closes the connection so Nest shutdown hooks
 *     drain cleanly.
 *
 * Callers that require a live connection should invoke `assertReady()`
 * at the top of every method instead of paying the null-check tax at
 * every site.
 */

import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

import { ConfigService } from '../config/config.service';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);
  private connected = false;

  constructor(private readonly configService: ConfigService) {
    const url = configService.databaseUrl;
    super(
      url !== undefined
        ? {
            datasources: { db: { url } },
            log: configService.isDevelopment ? ['warn', 'error'] : ['error'],
          }
        : {
            log: configService.isDevelopment ? ['warn', 'error'] : ['error'],
          },
    );
  }

  async onModuleInit(): Promise<void> {
    if (this.configService.databaseUrl === undefined) {
      this.logger.warn(
        'DATABASE_URL is not configured — PrismaService will refuse queries until set.',
      );
      return;
    }
    await this.$connect();
    this.connected = true;
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.connected) return;
    await this.$disconnect();
    this.connected = false;
  }

  /**
   * Guard used by repository base classes. Throws when the service was
   * constructed without a DATABASE_URL so callers surface a deterministic
   * error instead of Prisma's cryptic connection-pool diagnostics.
   */
  assertReady(): void {
    if (!this.connected) {
      throw new Error(
        'PrismaService is not connected. Set DATABASE_URL and restart the API.',
      );
    }
  }
}
