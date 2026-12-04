import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import { AdminService } from './admin.service';
import {
  AdminOrdersQueryDto,
  AdminProductsQueryDto,
  AdminShopsQueryDto,
  AdminUsersQueryDto,
} from './dto/admin-query.dto';

@Roles(UserRole.ADMIN)
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('dashboard')
  dashboard() {
    return this.admin.dashboard();
  }

  @Get('users')
  users(@Query() query: AdminUsersQueryDto) {
    return this.admin.users(query);
  }

  // ?status=pending is the queue of shop applications.
  @Get('shops')
  shops(@Query() query: AdminShopsQueryDto) {
    return this.admin.shops(query);
  }

  @Get('orders')
  orders(@Query() query: AdminOrdersQueryDto) {
    return this.admin.orders(query);
  }

  @Get('products')
  products(@Query() query: AdminProductsQueryDto) {
    return this.admin.products(query);
  }
}
