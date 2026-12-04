import { Injectable, Logger } from '@nestjs/common';
import { Namespace } from 'socket.io';

export const conversationRoom = (id: number) => `conversation:${id}`;
export const chatUserRoom = (id: number) => `user:${id}`;

// Holds the /chat namespace once the gateway starts, so services can emit
// without depending on the gateway (which depends on them).
@Injectable()
export class ChatRealtime {
  private readonly logger = new Logger(ChatRealtime.name);
  private server: Namespace | null = null;

  attach(server: Namespace) {
    this.server = server;
  }

  toConversation(id: number, event: string, payload: unknown) {
    this.emit(conversationRoom(id), event, payload);
  }

  toUser(id: number, event: string, payload: unknown) {
    this.emit(chatUserRoom(id), event, payload);
  }

  private emit(room: string, event: string, payload: unknown) {
    try {
      this.server?.to(room).emit(event, payload);
    } catch (error) {
      this.logger.warn(`Emit ${event} to ${room} failed: ${String(error)}`);
    }
  }
}
