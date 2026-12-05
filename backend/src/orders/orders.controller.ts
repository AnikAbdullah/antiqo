import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireVerifiedEmail } from '../common/decorators/require-verified-email.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { Idempotent } from '../idempotency/idempotent.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { CheckoutDto } from './dto/checkout.dto';
import { OrdersService } from './orders.service';
import {
  ApiData,
  ApiPage,
} from '../common/serialization/api-response.decorators';
import {
  CancelledOrderResponse,
  OrderDetailResponse,
  OrderListItemResponse,
  PlacedOrderResponse,
  RejectedOrderResponse,
  SellerOrderResponse,
} from './dto/order-responses.dto';
import { PaymentSessionResponse } from '../payments/dto/payment-responses.dto';

@ApiTags('Orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Roles(UserRole.BUYER)
  @HttpCode(HttpStatus.CREATED)
  @RequireVerifiedEmail()
  @Idempotent()
  @ApiData(PlacedOrderResponse)
  @Post('checkout')
  checkout(@CurrentUser() current: AuthUser, @Body() dto: CheckoutDto) {
    return this.ordersService.checkout(current.userId, dto);
  }

  @Roles(UserRole.BUYER)
  @ApiPage(OrderListItemResponse)
  @Get()
  list(@CurrentUser() current: AuthUser, @Query() query: PaginationQueryDto) {
    return this.ordersService.listForBuyer(current.userId, query);
  }

  @Roles(UserRole.BUYER)
  @ApiData(OrderDetailResponse)
  @Get(':id')
  getOne(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.ordersService.getForBuyer(current.userId, id);
  }

  @Roles(UserRole.BUYER)
  @HttpCode(HttpStatus.CREATED)
  @Idempotent()
  @ApiData(PaymentSessionResponse)
  @Post(':id/pay')
  pay(@CurrentUser() current: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.ordersService.pay(current.userId, id);
  }

  @Roles(UserRole.BUYER)
  @ApiData(CancelledOrderResponse)
  @Patch(':id/cancel')
  cancel(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.ordersService.cancelByBuyer(current.userId, id);
  }

  @Roles(UserRole.SELLER)
  @ApiData(SellerOrderResponse)
  @Patch(':id/confirm')
  confirm(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.ordersService.confirmOrder(current.userId, id);
  }

  @Roles(UserRole.SELLER)
  @ApiData(RejectedOrderResponse)
  @Patch(':id/reject')
  reject(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.ordersService.rejectOrder(current.userId, id);
  }

  @Roles(UserRole.SELLER)
  @ApiData(SellerOrderResponse)
  @Patch(':id/ship')
  ship(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.ordersService.markShipped(current.userId, id);
  }

  @Roles(UserRole.SELLER)
  @ApiData(SellerOrderResponse)
  @Patch(':id/deliver')
  deliver(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.ordersService.markDelivered(current.userId, id);
  }

  @Roles(UserRole.SELLER)
  @ApiData(SellerOrderResponse)
  @Patch(':id/record-cod')
  recordCod(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.ordersService.recordCod(current.userId, id);
  }
}
