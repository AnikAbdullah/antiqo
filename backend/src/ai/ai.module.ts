import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Category } from '../categories/entities/category.entity';
import { OrderItem } from '../orders/entities/order-item.entity';
import { Order } from '../orders/entities/order.entity';
import { Product } from '../products/entities/product.entity';
import { Review } from '../reviews/entities/review.entity';
import { SettingsModule } from '../settings/settings.module';
import { AiUsageService } from './ai-usage.service';
import { AssistantTools } from './assistant-tools';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { AiRequest } from './entities/ai-request.entity';
import { AssistantConversation } from './entities/assistant-conversation.entity';
import { AssistantMessage } from './entities/assistant-message.entity';
import { ListingHelperService } from './listing-helper.service';
import { AI_PROVIDER } from './providers/ai-provider.interface';
import { GeminiProvider } from './providers/gemini.provider';

@Module({
  imports: [
    SettingsModule,
    TypeOrmModule.forFeature([
      AssistantConversation,
      AssistantMessage,
      AiRequest,
      Product,
      Order,
      OrderItem,
      Review,
      Category,
    ]),
  ],
  controllers: [AssistantController],
  providers: [
    AssistantService,
    AssistantTools,
    AiUsageService,
    ListingHelperService,
    { provide: AI_PROVIDER, useClass: GeminiProvider },
  ],
})
export class AiModule {}
