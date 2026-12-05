import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { OffersService } from './offers.service';
import { OffersQueryDto } from './dto/offers-query.dto';
import { ApiPage } from '../common/serialization/api-response.decorators';
import { SellerOfferResponse } from './dto/offer-responses.dto';

@Roles(UserRole.SELLER)
@ApiTags('Offers')
@Controller('seller/offers')
export class SellerOffersController {
  constructor(private readonly offersService: OffersService) {}

  @ApiPage(SellerOfferResponse)
  @Get()
  list(@CurrentUser() current: AuthUser, @Query() query: OffersQueryDto) {
    return this.offersService.listForSeller(current.userId, query);
  }
}
