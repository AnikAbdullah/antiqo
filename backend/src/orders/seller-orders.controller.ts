import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { SellerOrdersQueryDto } from './dto/seller-orders-query.dto';
import { OrdersService } from './orders.service';
import {
  ApiData,
  ApiPage,
} from '../common/serialization/api-response.decorators';
import {
  SellerOrderDetailResponse,
  SellerOrderResponse,
} from './dto/order-responses.dto';

@Roles(UserRole.SELLER)
@ApiTags('Orders')
@Controller('seller/orders')
export class SellerOrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @ApiPage(SellerOrderResponse)
  @Get()
  list(@CurrentUser() current: AuthUser, @Query() query: SellerOrdersQueryDto) {
    return this.ordersService.listForSeller(current.userId, query);
  }

  @ApiData(SellerOrderDetailResponse)
  @Get(':id')
  getOne(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.ordersService.getForSeller(current.userId, id);
  }
}
