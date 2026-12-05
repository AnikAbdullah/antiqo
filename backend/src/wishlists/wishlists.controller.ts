import {
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { WishlistsService } from './wishlists.service';
import {
  ApiData,
  ApiPage,
} from '../common/serialization/api-response.decorators';
import { RemovedResponse } from '../common/dto/common-responses.dto';
import {
  WishlistEntryResponse,
  WishlistItemResponse,
} from './dto/wishlist-responses.dto';

@ApiTags('Wishlist')
@Controller('wishlists')
export class WishlistsController {
  constructor(private readonly wishlistsService: WishlistsService) {}

  @Roles(UserRole.BUYER)
  @ApiData(WishlistEntryResponse)
  @Post(':productId')
  add(
    @CurrentUser() current: AuthUser,
    @Param('productId', ParseIntPipe) productId: number,
  ) {
    return this.wishlistsService.add(current.userId, productId);
  }

  @Roles(UserRole.BUYER)
  @ApiPage(WishlistItemResponse)
  @Get()
  list(@CurrentUser() current: AuthUser, @Query() query: PaginationQueryDto) {
    return this.wishlistsService.list(current.userId, query);
  }

  @Roles(UserRole.BUYER)
  @ApiData(RemovedResponse)
  @Delete(':productId')
  remove(
    @CurrentUser() current: AuthUser,
    @Param('productId', ParseIntPipe) productId: number,
  ) {
    return this.wishlistsService.remove(current.userId, productId);
  }
}
