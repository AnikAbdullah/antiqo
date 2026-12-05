import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  OnGatewayConnection,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Namespace, Socket } from 'socket.io';
import { IsNull, Repository } from 'typeorm';
import { SocketAuthService } from '../realtime/socket-auth.service';
import { Notification } from './entities/notification.entity';

export const userRoom = (userId: number) => `user:${userId}`;

// Push channel only: clients listen for `notification:new` and
// `notification:unread`; reading and marking go through REST.
@WebSocketGateway({ namespace: '/notifications' })
export class NotificationsGateway implements OnGatewayConnection {
  private readonly logger = new Logger(NotificationsGateway.name);

  @WebSocketServer()
  server: Namespace;

  constructor(
    private readonly auth: SocketAuthService,
    @InjectRepository(Notification)
    private readonly notifications: Repository<Notification>,
  ) {}

  async handleConnection(socket: Socket) {
    const user = await this.auth.authenticate(socket);
    if (!user) {
      socket.emit('error', {
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Please log in.',
      });
      socket.disconnect(true);
      return;
    }
    socket.data = { user };
    await socket.join(userRoom(user.userId));
    const count = await this.notifications.count({
      where: { userId: user.userId, readAt: IsNull() },
    });
    socket.emit('notification:unread', { count });
  }

  push(userId: number, event: string, payload: unknown) {
    if (!this.server) {
      return;
    }
    try {
      this.server.to(userRoom(userId)).emit(event, payload);
    } catch (error) {
      this.logger.warn(`Push to user ${userId} failed: ${String(error)}`);
    }
  }
}
