import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { NotificationsQueryDto } from './dto/notifications-query.dto';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(
    @CurrentUser() current: AuthUser,
    @Query() query: NotificationsQueryDto,
  ) {
    return this.notifications.list(current.userId, query);
  }

  @Get('unread-count')
  unreadCount(@CurrentUser() current: AuthUser) {
    return this.notifications.unreadCount(current.userId);
  }

  @Patch('read-all')
  readAll(@CurrentUser() current: AuthUser) {
    return this.notifications.markAllRead(current.userId);
  }

  @Patch(':id/read')
  read(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.notifications.markRead(current.userId, id);
  }
}
