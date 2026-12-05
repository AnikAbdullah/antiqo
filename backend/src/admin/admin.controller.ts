import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import { AdminService } from './admin.service';
import {
  AdminOrdersQueryDto,
  AdminProductsQueryDto,
  AdminShopsQueryDto,
  AdminUsersQueryDto,
} from './dto/admin-query.dto';
import {
  ApiData,
  ApiPage,
} from '../common/serialization/api-response.decorators';
import {
  AdminUserResponse,
  DashboardResponse,
} from './dto/admin-responses.dto';
import { AdminOrderResponse } from '../orders/dto/order-responses.dto';
import { AdminProductResponse } from '../products/dto/product-responses.dto';
import { AdminShopResponse } from '../shops/dto/shop-responses.dto';

@Roles(UserRole.ADMIN)
@ApiTags('Admin')
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @ApiData(DashboardResponse)
  @Get('dashboard')
  dashboard() {
    return this.admin.dashboard();
  }

  @ApiPage(AdminUserResponse)
  @Get('users')
  users(@Query() query: AdminUsersQueryDto) {
    return this.admin.users(query);
  }

  // ?status=pending is the queue of shop applications.
  @ApiPage(AdminShopResponse)
  @Get('shops')
  shops(@Query() query: AdminShopsQueryDto) {
    return this.admin.shops(query);
  }

  @ApiPage(AdminOrderResponse)
  @Get('orders')
  orders(@Query() query: AdminOrdersQueryDto) {
    return this.admin.orders(query);
  }

  @ApiPage(AdminProductResponse)
  @Get('products')
  products(@Query() query: AdminProductsQueryDto) {
    return this.admin.products(query);
  }
}
