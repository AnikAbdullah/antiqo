import { Expose, Type } from 'class-transformer';
import {
  ProductRefResponse,
  ShopRefResponse,
  UserRefResponse,
} from '../../common/dto/common-responses.dto';
import { ConversationType } from '../../common/enums/conversation-type.enum';
import { SupportStatus } from '../../common/enums/support-status.enum';

export class LastMessageResponse {
  /** The first 120 characters. */
  @Expose() body: string;
  @Expose() senderId: number;
  @Expose() createdAt: Date;
}

export class ConversationResponse {
  @Expose() id: number;
  @Expose() type: ConversationType;
  /** Support tickets only. */
  @Expose() subject: string | null;
  @Expose() supportStatus: SupportStatus | null;
  @Expose() @Type(() => ShopRefResponse) shop: ShopRefResponse | null;

  @Expose()
  @Type(() => ProductRefResponse)
  product: ProductRefResponse | null;

  @Expose() orderId: number | null;
  @Expose() @Type(() => UserRefResponse) requester: UserRefResponse;

  @Expose()
  @Type(() => UserRefResponse)
  assignedAdmin: UserRefResponse | null;

  @Expose() lastMessageAt: Date | null;

  @Expose()
  @Type(() => LastMessageResponse)
  lastMessage: LastMessageResponse | null;

  /** Messages from the other side not yet read. */
  @Expose() unread: number;
  @Expose() createdAt: Date;
}

// POST /conversations: an existing chat about the same thing is reused.
export class StartedConversationResponse {
  @Expose()
  @Type(() => ConversationResponse)
  conversation: ConversationResponse;

  @Expose() created: boolean;
}

export class ChatMessageResponse {
  @Expose() id: number;
  @Expose() conversationId: number;
  @Expose() senderId: number;
  @Expose() senderName: string;
  @Expose() fromRequester: boolean;
  @Expose() body: string;
  @Expose() readAt: Date | null;
  @Expose() createdAt: Date;
}

export class ReadReceiptResponse {
  @Expose() conversationId: number;
  @Expose() readAt: Date;
  /** Messages marked read. */
  @Expose() updated: number;
}
