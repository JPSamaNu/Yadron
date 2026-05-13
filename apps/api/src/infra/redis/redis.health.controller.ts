/**
 * `/healthz/redis` sub-probe (task 5.1).
 *
 * Mounted at `/healthz/redis` (outside the `/api/v1` global prefix — see
 * `main.ts`) so platform readiness checks can reach it without knowing
 * about API versioning, matching the pattern used by the root `/healthz`
 * liveness probe.
 *
 * Requirement 25.3 — the readiness surface covers PostgreSQL and Redis
 * reachability. This controller is the Redis half of that contract; the
 * aggregated `/readyz` endpoint will compose this probe with Prisma's
 * equivalent in a later task.
 *
 * Shape mirrors the `RedisPingResult` interface so callers (load
 * balancers, uptime checks, the composite `/readyz`) can parse the body
 * with a single interface.
 */

import { Controller, Get, HttpCode } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

import { RedisService, type RedisPingResult } from './redis.service';

@ApiTags('health')
@Controller('healthz/redis')
export class RedisHealthController {
  constructor(private readonly redis: RedisService) {}

  @Get()
  // Keep the status at 200 regardless of the probe result — the body's
  // `ok: false` is how we signal failure to the caller. Returning a 5xx
  // would make log aggregators flag every Redis blip as an API error.
  @HttpCode(200)
  @ApiOperation({
    summary: 'Redis readiness sub-probe',
    description:
      'Unauthenticated readiness endpoint that pings Redis and reports ' +
      'round-trip latency. Always responds 200; inspect `ok` in the body ' +
      'to distinguish healthy from degraded.',
  })
  @ApiOkResponse({
    description: 'Probe result (200 regardless of Redis state).',
    schema: {
      type: 'object',
      properties: {
        ok: { type: 'boolean', example: true },
        latencyMs: { type: 'number', example: 2 },
      },
      required: ['ok', 'latencyMs'],
    },
  })
  ping(): Promise<RedisPingResult> {
    return this.redis.ping();
  }
}
