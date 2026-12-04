import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order } from '../orders/entities/order.entity';
import { Product } from '../products/entities/product.entity';
import { Shop } from '../shops/entities/shop.entity';
import { User } from '../users/entities/user.entity';
import { AdminSupportController } from './admin-support.controller';
import { ChatRealtime } from './chat-realtime';
import { ChatGateway } from './chat.gateway';
import { ChatService } from './chat.service';
import { ConversationsController } from './conversations.controller';
import { Conversation } from './entities/conversation.entity';
import { Message } from './entities/message.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Conversation,
      Message,
      Shop,
      Product,
      Order,
      User,
    ]),
  ],
  controllers: [ConversationsController, AdminSupportController],
  providers: [ChatService, ChatGateway, ChatRealtime],
})
export class ChatModule {}
