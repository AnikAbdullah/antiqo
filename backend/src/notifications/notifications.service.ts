import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { pageWindow } from '../common/dto/pagination-query.dto';
import { UserRole } from '../common/enums/user-role.enum';
import { UserStatus } from '../common/enums/user-status.enum';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { User } from '../users/entities/user.entity';
import { NotificationsQueryDto } from './dto/notifications-query.dto';
import { Notification } from './entities/notification.entity';
import { NewNotification, NotificationType } from './notification-types';
import { NotificationsGateway } from './notifications.gateway';

// Stores in-app notifications and pushes them to connected clients.
// Sending one never fails the action that caused it: errors are logged.
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(Notification)
    private readonly notifications: Repository<Notification>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly gateway: NotificationsGateway,
  ) {}

  async notify(
    userIds: number | Array<number | null | undefined>,
    notification: NewNotification,
  ): Promise<void> {
    const ids = [
      ...new Set((Array.isArray(userIds) ? userIds : [userIds]).filter(isId)),
    ];
    if (ids.length === 0) {
      return;
    }
    try {
      const saved = await this.notifications.save(
        ids.map((userId) =>
          this.notifications.create({
            userId,
            type: notification.type,
            title: notification.title.slice(0, 160),
            body: notification.body.slice(0, 500),
            link: notification.link ?? null,
            data: notification.data ?? null,
          }),
        ),
      );
      for (const row of saved) {
        await this.push(row);
      }
    } catch (error) {
      this.logger.error(
        `Could not store a ${notification.type} notification: ${String(error)}`,
      );
    }
  }

  async notifyAdmins(notification: NewNotification, exceptUserId?: number) {
    const admins = await this.users.find({
      select: { id: true },
      where: { role: UserRole.ADMIN, status: UserStatus.ACTIVE },
    });
    await this.notify(
      admins.map((a) => a.id).filter((id) => id !== exceptUserId),
      notification,
    );
  }

  // A busy conversation would otherwise flood the list, so an unread
  // chat notification for the same conversation is refreshed instead.
  async notifyChat(
    userIds: number[],
    conversationId: number,
    notification: NewNotification,
  ) {
    const fresh: number[] = [];
    for (const userId of new Set(userIds)) {
      try {
        const existing = await this.notifications
          .createQueryBuilder('n')
          .where('n.userId = :userId', { userId })
          .andWhere('n.type = :type', { type: NotificationType.CHAT_MESSAGE })
          .andWhere('n.readAt IS NULL')
          .andWhere(`n.data ->> 'conversationId' = :cid`, {
            cid: String(conversationId),
          })
          .getOne();
        if (!existing) {
          fresh.push(userId);
          continue;
        }
        existing.title = notification.title.slice(0, 160);
        existing.body = notification.body.slice(0, 500);
        existing.createdAt = new Date();
        await this.push(await this.notifications.save(existing));
      } catch (error) {
        this.logger.error(`Chat notification failed: ${String(error)}`);
      }
    }
    await this.notify(fresh, {
      ...notification,
      data: { ...notification.data, conversationId },
    });
  }

  async list(
    userId: number,
    query: NotificationsQueryDto,
  ): Promise<PaginatedResult<Notification>> {
    const { page, limit, skip, order } = pageWindow(query);
    const [items, total] = await this.notifications.findAndCount({
      where: {
        userId,
        ...(query.unread === true ? { readAt: IsNull() } : {}),
      },
      order: { createdAt: order, id: order },
      skip,
      take: limit,
    });
    return { items, total, page, limit };
  }

  async unreadCount(userId: number) {
    return {
      count: await this.notifications.count({
        where: { userId, readAt: IsNull() },
      }),
    };
  }

  async markRead(userId: number, id: number) {
    const row = await this.notifications.findOne({ where: { id, userId } });
    if (!row) {
      throw new NotFoundException('Notification not found.');
    }
    if (!row.readAt) {
      row.readAt = new Date();
      await this.notifications.save(row);
      await this.pushUnread(userId);
    }
    return row;
  }

  async markAllRead(userId: number) {
    const result = await this.notifications.update(
      { userId, readAt: IsNull() },
      { readAt: new Date() },
    );
    await this.pushUnread(userId);
    return { updated: result.affected ?? 0 };
  }

  async markConversationRead(userId: number, conversationId: number) {
    const rows = await this.notifications
      .createQueryBuilder('n')
      .select('n.id')
      .where('n.userId = :userId', { userId })
      .andWhere('n.type = :type', { type: NotificationType.CHAT_MESSAGE })
      .andWhere('n.readAt IS NULL')
      .andWhere(`n.data ->> 'conversationId' = :cid`, {
        cid: String(conversationId),
      })
      .getMany();
    if (rows.length > 0) {
      await this.notifications.update(
        { id: In(rows.map((r) => r.id)) },
        { readAt: new Date() },
      );
      await this.pushUnread(userId);
    }
  }

  private async push(row: Notification) {
    this.gateway.push(row.userId, 'notification:new', row);
    await this.pushUnread(row.userId);
  }

  private async pushUnread(userId: number) {
    const { count } = await this.unreadCount(userId);
    this.gateway.push(userId, 'notification:unread', { count });
  }
}

function isId(value: number | null | undefined): value is number {
  return typeof value === 'number' && value > 0;
}
