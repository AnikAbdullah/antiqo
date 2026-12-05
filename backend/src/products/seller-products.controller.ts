import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { SellerProductsQueryDto } from './dto/seller-products-query.dto';
import { ProductsService } from './products.service';
import { ApiPage } from '../common/serialization/api-response.decorators';
import { SellerProductResponse } from './dto/product-responses.dto';

@Roles(UserRole.SELLER)
@ApiTags('Products')
@Controller('seller/products')
export class SellerProductsController {
  constructor(private readonly productsService: ProductsService) {}

  // Includes hidden products, which the public catalogue leaves out.
  @ApiPage(SellerProductResponse)
  @Get()
  list(
    @CurrentUser() current: AuthUser,
    @Query() query: SellerProductsQueryDto,
  ) {
    return this.productsService.listOwn(current.userId, query);
  }
}
