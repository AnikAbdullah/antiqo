import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { HttpException, HttpStatus } from '@nestjs/common';
import { Namespace, Socket } from 'socket.io';
import {
  AuthedSocket,
  isExpired,
  SocketAuthService,
} from '../realtime/socket-auth.service';
import { parsePayload, wsHandle } from '../realtime/ws-response';
import { ChatRealtime, chatUserRoom, conversationRoom } from './chat-realtime';
import { ChatService } from './chat.service';
import { ConversationRefDto, SocketSendDto, TypingDto } from './dto/chat.dto';
import { coded } from '../common/errors/error-codes';

type ChatSocket = AuthedSocket<{ joined: Set<number> }>;

// Live chat on the /chat namespace. Connect with `auth: { token }`.
// Client -> server (all acknowledged with { success, data | message }):
//   conversation:join  { conversationId }   -> { online: number[] }
//   conversation:leave { conversationId }
//   message:send       { conversationId, body }
//   message:read       { conversationId }
//   typing             { conversationId, typing }
// Server -> client:
//   message:new, message:read, typing, presence, ticket:status,
//   conversation:updated (to your user room, for unread badges)
@WebSocketGateway({ namespace: '/chat' })
export class ChatGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  // userId -> number of open sockets (single process; see docs/realtime.md)
  private readonly online = new Map<number, number>();

  constructor(
    private readonly auth: SocketAuthService,
    private readonly chat: ChatService,
    private readonly realtime: ChatRealtime,
  ) {}

  afterInit(server: Namespace) {
    this.auth.checkBeforeConnect(server);
    this.realtime.attach(server);
  }

  // Synchronous on purpose: everything a handler needs is in place before
  // the socket's first event can be read.
  handleConnection(socket: Socket) {
    const user = this.auth.userOf(socket);
    if (!user) {
      socket.emit('error', {
        statusCode: 401,
        code: 'UNAUTHORIZED',
        message: 'Please log in.',
      });
      socket.disconnect(true);
      return;
    }
    socket.data = { user, joined: new Set<number>() };
    void socket.join(chatUserRoom(user.userId));
    this.online.set(user.userId, (this.online.get(user.userId) ?? 0) + 1);
  }

  handleDisconnect(socket: Socket) {
    const data = (socket as ChatSocket).data as ChatSocket['data'] | undefined;
    if (!data?.user) {
      return;
    }
    const userId = data.user.userId;
    const left = (this.online.get(userId) ?? 1) - 1;
    if (left > 0) {
      this.online.set(userId, left);
      return;
    }
    this.online.delete(userId);
    for (const conversationId of data.joined) {
      this.realtime.toConversation(conversationId, 'presence', {
        conversationId,
        userId,
        online: false,
      });
    }
  }

  @SubscribeMessage('conversation:join')
  join(@ConnectedSocket() socket: ChatSocket, @MessageBody() body: unknown) {
    return wsHandle(async () => {
      this.assertFresh(socket);
      const { conversationId } = await parsePayload(ConversationRefDto, body);
      const { conversation } = await this.chat.access(
        socket.data.user,
        conversationId,
      );
      await socket.join(conversationRoom(conversationId));
      socket.data.joined.add(conversationId);
      socket.to(conversationRoom(conversationId)).emit('presence', {
        conversationId,
        userId: socket.data.user.userId,
        online: true,
      });
      return {
        conversationId,
        online: this.chat
          .participantIds(conversation)
          .filter(
            (id) => id !== socket.data.user.userId && this.online.has(id),
          ),
      };
    });
  }

  @SubscribeMessage('conversation:leave')
  leave(@ConnectedSocket() socket: ChatSocket, @MessageBody() body: unknown) {
    return wsHandle(async () => {
      const { conversationId } = await parsePayload(ConversationRefDto, body);
      await socket.leave(conversationRoom(conversationId));
      socket.data.joined.delete(conversationId);
      return { conversationId };
    });
  }

  @SubscribeMessage('message:send')
  send(@ConnectedSocket() socket: ChatSocket, @MessageBody() body: unknown) {
    return wsHandle(async () => {
      this.assertFresh(socket);
      const dto = await parsePayload(SocketSendDto, body);
      return this.chat.send(socket.data.user, dto.conversationId, dto.body);
    });
  }

  @SubscribeMessage('message:read')
  read(@ConnectedSocket() socket: ChatSocket, @MessageBody() body: unknown) {
    return wsHandle(async () => {
      this.assertFresh(socket);
      const { conversationId } = await parsePayload(ConversationRefDto, body);
      return this.chat.markRead(socket.data.user, conversationId);
    });
  }

  @SubscribeMessage('typing')
  typing(@ConnectedSocket() socket: ChatSocket, @MessageBody() body: unknown) {
    return wsHandle(async () => {
      this.assertFresh(socket);
      const dto = await parsePayload(TypingDto, body);
      // Only sockets that joined (and so passed the access check) may type.
      if (!socket.data.joined.has(dto.conversationId)) {
        throw new HttpException(
          coded('NOT_JOINED', 'Join the conversation first.'),
          HttpStatus.BAD_REQUEST,
        );
      }
      socket.to(conversationRoom(dto.conversationId)).emit('typing', {
        conversationId: dto.conversationId,
        userId: socket.data.user.userId,
        name: socket.data.user.name,
        typing: dto.typing,
      });
      return { conversationId: dto.conversationId };
    });
  }

  // A socket must not outlive its access token: once it expires the client
  // is told to reconnect with a fresh one.
  private assertFresh(socket: ChatSocket) {
    if (isExpired(socket)) {
      socket.emit('auth:expired', {
        code: 'SESSION_EXPIRED',
        message: 'Your session token expired. Reconnect with a new one.',
      });
      setTimeout(() => socket.disconnect(true), 0);
      throw new HttpException(
        coded('SESSION_EXPIRED', 'Your session token expired.'),
        HttpStatus.UNAUTHORIZED,
      );
    }
  }
}
