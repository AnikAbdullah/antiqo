import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import { PaymentsQueryDto, RefundsQueryDto } from './dto/payments-query.dto';
import { PaymentsService } from './payments.service';
import {
  ApiData,
  ApiPage,
} from '../common/serialization/api-response.decorators';
import { PaymentResponse, RefundResponse } from './dto/payment-responses.dto';

@Roles(UserRole.ADMIN)
@ApiTags('Payments')
@Controller('admin')
export class AdminPaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @ApiPage(PaymentResponse)
  @Get('payments')
  list(@Query() query: PaymentsQueryDto) {
    return this.payments.list(query);
  }

  @ApiPage(RefundResponse)
  @Get('refunds')
  listRefunds(@Query() query: RefundsQueryDto) {
    return this.payments.listRefunds(query);
  }

  @ApiData(RefundResponse)
  @Post('refunds/:id/retry')
  retry(@Param('id', ParseIntPipe) id: number) {
    return this.payments.retryRefund(id);
  }
}
