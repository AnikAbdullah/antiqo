import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { RequireVerifiedEmail } from '../common/decorators/require-verified-email.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { ShopsService } from './shops.service';
import { CreateShopDto } from './dto/create-shop.dto';
import { RejectShopDto } from './dto/reject-shop.dto';
import { UpdateShopDto } from './dto/update-shop.dto';
import { ApiData } from '../common/serialization/api-response.decorators';
import {
  ShopClosedResponse,
  ShopPageResponse,
  ShopResponse,
} from './dto/shop-responses.dto';

@ApiTags('Shops')
@Controller('shops')
export class ShopsController {
  constructor(private readonly shopsService: ShopsService) {}

  @RequireVerifiedEmail()
  @ApiData(ShopResponse)
  @Post('apply')
  apply(@CurrentUser() current: AuthUser, @Body() dto: CreateShopDto) {
    return this.shopsService.apply(current.userId, dto);
  }

  @ApiData(ShopResponse)
  @Get('me')
  getOwn(@CurrentUser() current: AuthUser) {
    return this.shopsService.getOwn(current.userId);
  }

  @ApiData(ShopResponse)
  @Patch('me')
  updateOwn(@CurrentUser() current: AuthUser, @Body() dto: UpdateShopDto) {
    return this.shopsService.updateOwn(current.userId, dto);
  }

  // Closes the shop for good (its products are deleted); apply again to
  // reopen it.
  @ApiData(ShopClosedResponse)
  @Delete('me')
  close(@CurrentUser() current: AuthUser) {
    return this.shopsService.close(current.userId);
  }

  @Roles(UserRole.ADMIN)
  @ApiData(ShopResponse)
  @Patch(':id/approve')
  approve(@Param('id', ParseIntPipe) id: number) {
    return this.shopsService.approve(id);
  }

  @Roles(UserRole.ADMIN)
  @ApiData(ShopResponse)
  @Patch(':id/reject')
  reject(@Param('id', ParseIntPipe) id: number, @Body() dto: RejectShopDto) {
    return this.shopsService.reject(id, dto.reason);
  }

  @Public()
  @ApiData(ShopPageResponse)
  @Get(':id')
  getPublicShop(@Param('id', ParseIntPipe) id: number) {
    return this.shopsService.getPublicShop(id);
  }
}
