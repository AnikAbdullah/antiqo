import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { ReportsQueryDto } from './dto/reports-query.dto';
import { ResolveReportDto } from './dto/resolve-report.dto';
import { ReportsService } from './reports.service';
import {
  ApiData,
  ApiPage,
} from '../common/serialization/api-response.decorators';
import {
  AdminReportResponse,
  ReportResolvedResponse,
} from './dto/report-responses.dto';

@Roles(UserRole.ADMIN)
@ApiTags('Reports')
@Controller('admin/reports')
export class AdminReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @ApiPage(AdminReportResponse)
  @Get()
  list(@Query() query: ReportsQueryDto) {
    return this.reportsService.list(query);
  }

  @ApiData(ReportResolvedResponse)
  @Patch(':id/resolve')
  resolve(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ResolveReportDto,
  ) {
    return this.reportsService.resolve(current, id, dto);
  }
}
