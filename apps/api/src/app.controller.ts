import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';

/**
 * Root liveness/readiness probe.
 *
 * Registered at `/healthz` (outside the `/api/v1` global prefix — see `main.ts`)
 * so platform healthcheckers can reach it without knowing about API versioning.
 *
 * Requirement 25.3 — service exposes an unauthenticated health endpoint.
 */
@ApiTags('health')
@Controller('healthz')
export class AppController {
  @Get()
  @ApiOperation({
    summary: 'Liveness probe',
    description:
      'Unauthenticated liveness endpoint used by load balancers and uptime ' +
      'monitors. Responds 200 when the process is accepting requests.',
  })
  @ApiOkResponse({
    description: 'Process is alive.',
    schema: {
      type: 'object',
      properties: { ok: { type: 'boolean', example: true } },
      required: ['ok'],
    },
  })
  healthz(): { ok: true } {
    return { ok: true };
  }
}
