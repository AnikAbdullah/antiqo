import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { SellerProductsQueryDto } from './dto/seller-products-query.dto';
import { ProductsService } from './products.service';

@Roles(UserRole.SELLER)
@Controller('seller/products')
export class SellerProductsController {
  constructor(private readonly productsService: ProductsService) {}

  // Includes hidden products, which the public catalogue leaves out.
  @Get()
  list(
    @CurrentUser() current: AuthUser,
    @Query() query: SellerProductsQueryDto,
  ) {
    return this.productsService.listOwn(current.userId, query);
  }
}
