import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import {
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { AppService } from './app.service';
import { Public } from './common/decorators/public.decorator';
import { ApiData } from './common/serialization/api-response.decorators';
import { HealthResponse, LivenessResponse } from './health-response.dto';

// Unversioned: uptime checks, Docker's health check and load balancers call
// these.
@ApiTags('Health')
@Controller({ version: VERSION_NEUTRAL })
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Public()
  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Public()
  @ApiOperation({
    summary: 'Readiness: database and Redis',
    description:
      '`ok`, or `degraded` without Redis. 503 with `DATABASE_DOWN` without the database, or `SHUTTING_DOWN` once shutdown has begun. `/health` and `/health/ready` are the same check.',
  })
  @ApiData(HealthResponse)
  @ApiServiceUnavailableResponse({
    description: '`DATABASE_DOWN` or `SHUTTING_DOWN`.',
  })
  @Get(['health', 'health/ready'])
  getReadiness() {
    return this.appService.getReadiness();
  }

  @Public()
  @ApiOperation({
    summary: 'Liveness: the process answers',
    description: 'Checks nothing else, so a database outage does not fail it.',
  })
  @ApiData(LivenessResponse)
  @Get('health/live')
  getLiveness() {
    return this.appService.getLiveness();
  }
}
