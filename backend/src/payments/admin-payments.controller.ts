import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import { PaymentsQueryDto, RefundsQueryDto } from './dto/payments-query.dto';
import { PaymentsService } from './payments.service';

@Roles(UserRole.ADMIN)
@Controller('admin')
export class AdminPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('payments')
  list(@Query() query: PaymentsQueryDto) {
    return this.payments.list(query);
  }

  @Get('refunds')
  listRefunds(@Query() query: RefundsQueryDto) {
    return this.payments.listRefunds(query);
  }

  @Post('refunds/:id/retry')
  retry(@Param('id', ParseIntPipe) id: number) {
    return this.payments.retryRefund(id);
  }
}
