import { Body, Controller, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { ReportsService } from './reports.service';
import { CreateReportDto } from './dto/create-report.dto';
import { ApiData } from '../common/serialization/api-response.decorators';
import { ReportResponse } from './dto/report-responses.dto';

@ApiTags('Reports')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @ApiData(ReportResponse)
  @Post()
  create(@CurrentUser() current: AuthUser, @Body() dto: CreateReportDto) {
    return this.reportsService.create(current, dto);
  }
}
