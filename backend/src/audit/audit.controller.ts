import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import { AuditService } from './audit.service';
import { AuditLogsQueryDto } from './dto/audit-logs-query.dto';
import { ApiPage } from '../common/serialization/api-response.decorators';
import { AuditLogResponse } from './dto/audit-log-response.dto';

@ApiTags('Admin')
@Controller('admin/audit-logs')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Roles(UserRole.ADMIN)
  @ApiPage(AuditLogResponse)
  @Get()
  list(@Query() query: AuditLogsQueryDto) {
    return this.auditService.list(query);
  }
}
