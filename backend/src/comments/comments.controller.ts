import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { RequireVerifiedEmail } from '../common/decorators/require-verified-email.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { UserRole } from '../common/enums/user-role.enum';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { CommentsService } from './comments.service';
import {
  CreateCommentDto,
  ReportCommentDto,
  UpdateCommentDto,
} from './dto/comment.dto';

const PostThrottle = () =>
  Throttle({
    default: {
      ttl: 60_000,
      limit: () => Number(process.env.COMMENT_THROTTLE_LIMIT ?? 10),
    },
  });

@Controller()
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Public()
  @Get('products/:id/comments')
  list(
    @Param('id', ParseIntPipe) productId: number,
    @Query() query: PaginationQueryDto,
  ) {
    return this.comments.list(productId, query);
  }

  @PostThrottle()
  @RequireVerifiedEmail()
  @Post('products/:id/comments')
  create(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) productId: number,
    @Body() dto: CreateCommentDto,
  ) {
    return this.comments.create(current, productId, dto);
  }

  @Patch('comments/:id')
  update(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCommentDto,
  ) {
    return this.comments.update(current, id, dto.body);
  }

  @Delete('comments/:id')
  remove(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.comments.remove(current, id);
  }

  @Roles(UserRole.ADMIN, UserRole.SELLER)
  @Patch('comments/:id/hide')
  hide(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.comments.setHidden(current, id, true);
  }

  @Roles(UserRole.ADMIN, UserRole.SELLER)
  @Patch('comments/:id/unhide')
  unhide(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.comments.setHidden(current, id, false);
  }

  @PostThrottle()
  @Post('comments/:id/report')
  report(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReportCommentDto,
  ) {
    return this.comments.report(current, id, dto.reason);
  }
}
