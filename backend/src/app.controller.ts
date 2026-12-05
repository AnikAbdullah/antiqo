import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AppService } from './app.service';
import { Public } from './common/decorators/public.decorator';
import { ApiData } from './common/serialization/api-response.decorators';
import { HealthResponse } from './health-response.dto';

// Unversioned: uptime checks and Docker's health check call these.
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
  @ApiData(HealthResponse)
  @Get('health')
  getHealth() {
    return this.appService.getHealth();
  }
}
