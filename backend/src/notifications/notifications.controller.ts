import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { NotificationsQueryDto } from './dto/notifications-query.dto';
import { NotificationsService } from './notifications.service';
import {
  ApiData,
  ApiPage,
} from '../common/serialization/api-response.decorators';
import { UpdatedCountResponse } from '../common/dto/common-responses.dto';
import {
  NotificationResponse,
  UnreadCountResponse,
} from './dto/notification-responses.dto';

@ApiTags('Notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @ApiPage(NotificationResponse)
  @Get()
  list(
    @CurrentUser() current: AuthUser,
    @Query() query: NotificationsQueryDto,
  ) {
    return this.notifications.list(current.userId, query);
  }

  @ApiData(UnreadCountResponse)
  @Get('unread-count')
  unreadCount(@CurrentUser() current: AuthUser) {
    return this.notifications.unreadCount(current.userId);
  }

  @ApiData(UpdatedCountResponse)
  @Patch('read-all')
  readAll(@CurrentUser() current: AuthUser) {
    return this.notifications.markAllRead(current.userId);
  }

  @ApiData(NotificationResponse)
  @Patch(':id/read')
  read(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.notifications.markRead(current.userId, id);
  }
}
