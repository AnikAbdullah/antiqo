import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { OffersService } from './offers.service';
import { OffersQueryDto } from './dto/offers-query.dto';
import { SubmitOfferDto } from './dto/submit-offer.dto';
import {
  ApiData,
  ApiPage,
} from '../common/serialization/api-response.decorators';
import {
  OfferInCartResponse,
  OfferResponse,
  OfferWithProductResponse,
} from './dto/offer-responses.dto';

@ApiTags('Offers')
@Controller('offers')
export class OffersController {
  constructor(private readonly offersService: OffersService) {}

  @Roles(UserRole.BUYER)
  @ApiData(OfferResponse)
  @Post()
  submit(@CurrentUser() current: AuthUser, @Body() dto: SubmitOfferDto) {
    return this.offersService.submit(current.userId, dto);
  }

  @Roles(UserRole.BUYER)
  @ApiPage(OfferWithProductResponse)
  @Get('mine')
  listMine(@CurrentUser() current: AuthUser, @Query() query: OffersQueryDto) {
    return this.offersService.listMine(current.userId, query);
  }

  @Roles(UserRole.SELLER)
  @ApiData(OfferWithProductResponse)
  @Patch(':id/accept')
  accept(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.offersService.accept(current.userId, id);
  }

  @Roles(UserRole.SELLER)
  @ApiData(OfferWithProductResponse)
  @Patch(':id/reject')
  reject(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.offersService.reject(current.userId, id);
  }

  @Roles(UserRole.BUYER)
  @ApiData(OfferInCartResponse)
  @Patch(':id/use')
  use(@CurrentUser() current: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.offersService.applyToCart(current.userId, id);
  }
}
