import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  ParseIntPipe,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { ReviewsService } from './reviews.service';
import { CreateReviewDto } from './dto/create-review.dto';
import { ShopReviewsQueryDto } from './dto/shop-reviews-query.dto';
import {
  ApiData,
  ApiPage,
} from '../common/serialization/api-response.decorators';
import { ReviewResponse, ShopReviewResponse } from './dto/review-responses.dto';

@ApiTags('Reviews')
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Roles(UserRole.BUYER)
  @ApiData(ReviewResponse)
  @Post()
  create(@CurrentUser() current: AuthUser, @Body() dto: CreateReviewDto) {
    return this.reviewsService.create(current.userId, dto);
  }

  @Public()
  @ApiPage(ShopReviewResponse)
  @Get()
  listByShop(@Query() query: ShopReviewsQueryDto) {
    return this.reviewsService.listByShop(query);
  }

  @Roles(UserRole.ADMIN)
  @ApiData(ReviewResponse)
  @Patch(':id/moderate')
  moderate(@Param('id', ParseIntPipe) id: number) {
    return this.reviewsService.moderate(id);
  }

  @Roles(UserRole.ADMIN)
  @ApiData(ReviewResponse)
  @Patch(':id/restore')
  restore(@Param('id', ParseIntPipe) id: number) {
    return this.reviewsService.restore(id);
  }
}
