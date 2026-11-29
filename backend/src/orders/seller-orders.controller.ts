import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { SellerOrdersQueryDto } from './dto/seller-orders-query.dto';
import { OrdersService } from './orders.service';

@Roles(UserRole.SELLER)
@Controller('seller/orders')
export class SellerOrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  list(@CurrentUser() current: AuthUser, @Query() query: SellerOrdersQueryDto) {
    return this.ordersService.listForSeller(current.userId, query);
  }

  @Get(':id')
  getOne(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.ordersService.getForSeller(current.userId, id);
  }
}
