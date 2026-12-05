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
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { RequireVerifiedEmail } from '../common/decorators/require-verified-email.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { CursorQueryDto } from '../common/dto/cursor-query.dto';
import { UserRole } from '../common/enums/user-role.enum';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { CommentsService } from './comments.service';
import {
  CreateCommentDto,
  ReportCommentDto,
  UpdateCommentDto,
} from './dto/comment.dto';
import {
  ApiCursor,
  ApiData,
} from '../common/serialization/api-response.decorators';
import {
  CommentResponse,
  CommentStatusResponse,
  QuestionResponse,
} from './dto/comment-responses.dto';
import { DeletedResponse } from '../common/dto/common-responses.dto';
import { ReportResponse } from '../reports/dto/report-responses.dto';

const PostThrottle = () =>
  Throttle({
    default: {
      ttl: 60_000,
      limit: () => Number(process.env.COMMENT_THROTTLE_LIMIT ?? 10),
    },
  });

@ApiTags('Product questions')
@Controller()
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Public()
  @ApiCursor(QuestionResponse)
  @Get('products/:id/comments')
  list(
    @Param('id', ParseIntPipe) productId: number,
    @Query() query: CursorQueryDto,
  ) {
    return this.comments.list(productId, query);
  }

  @PostThrottle()
  @RequireVerifiedEmail()
  @ApiData(CommentResponse)
  @Post('products/:id/comments')
  create(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) productId: number,
    @Body() dto: CreateCommentDto,
  ) {
    return this.comments.create(current, productId, dto);
  }

  @ApiData(CommentResponse)
  @Patch('comments/:id')
  update(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCommentDto,
  ) {
    return this.comments.update(current, id, dto.body);
  }

  @ApiData(DeletedResponse)
  @Delete('comments/:id')
  remove(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.comments.remove(current, id);
  }

  @Roles(UserRole.ADMIN, UserRole.SELLER)
  @ApiData(CommentStatusResponse)
  @Patch('comments/:id/hide')
  hide(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.comments.setHidden(current, id, true);
  }

  @Roles(UserRole.ADMIN, UserRole.SELLER)
  @ApiData(CommentStatusResponse)
  @Patch('comments/:id/unhide')
  unhide(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.comments.setHidden(current, id, false);
  }

  @PostThrottle()
  @ApiData(ReportResponse)
  @Post('comments/:id/report')
  report(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReportCommentDto,
  ) {
    return this.comments.report(current, id, dto.reason);
  }
}
