import { ApiProperty } from '@nestjs/swagger';
import { Expose, Type } from 'class-transformer';
import { ExposeJson } from '../../common/serialization/expose';
import type { AssistantRole } from '../entities/assistant-message.entity';

export class AssistantStatusResponse {
  @Expose() enabled: boolean;
  @Expose() model: string | null;
  /** Assistant and listing-helper requests per user per day. */
  @Expose() dailyLimit: number;
}

export class AssistantConversationResponse {
  @Expose() id: number;
  @Expose() title: string;
  @Expose() createdAt: Date;
  @Expose() updatedAt: Date;
}

export class AssistantToolCallResponse {
  @Expose() name: string;

  @ApiProperty({ type: 'object', additionalProperties: true })
  @ExposeJson()
  args: Record<string, unknown>;
}

export class AssistantMessageResponse {
  @Expose() id: number;
  @ApiProperty({ enum: ['user', 'assistant'] })
  @Expose()
  role: AssistantRole;
  @Expose() content: string;

  /** Catalogue lookups the assistant made for this answer. */
  @Expose()
  @Type(() => AssistantToolCallResponse)
  toolCalls: AssistantToolCallResponse[] | null;

  @Expose() createdAt: Date;
}

// GET /assistant/conversations/:id
export class AssistantConversationDetailResponse extends AssistantConversationResponse {
  @Expose()
  @Type(() => AssistantMessageResponse)
  messages: AssistantMessageResponse[];
}

// POST /assistant/chat
export class AssistantReplyResponse {
  @Expose() conversationId: number;

  @Expose()
  @Type(() => AssistantMessageResponse)
  message: AssistantMessageResponse;
}

export class DraftCategoryResponse {
  @Expose() id: number;
  @Expose() name: string;
}

// POST /seller/products/ai-draft
export class ListingDraftResponse {
  @Expose() title: string;
  @Expose() description: string;
  @Expose() tags: string[];
  @Expose() era: string | null;
  @Expose() materials: string[];

  @Expose()
  @Type(() => DraftCategoryResponse)
  category: DraftCategoryResponse | null;
}
