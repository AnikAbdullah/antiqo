import { ApiProperty } from '@nestjs/swagger';
import { Expose } from 'class-transformer';
import { ExposeJson } from '../../common/serialization/expose';

export class NotificationResponse {
  @Expose() id: number;
  /** e.g. ORDER_PLACED, OFFER_ACCEPTED. */
  @Expose() type: string;
  @Expose() title: string;
  @Expose() body: string;
  /** A frontend path to open, e.g. /orders/12. */
  @Expose() link: string | null;

  /** Ids the notification refers to (orderId, productId, ...). */
  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true })
  @ExposeJson()
  data: Record<string, unknown> | null;

  @Expose() readAt: Date | null;
  @Expose() createdAt: Date;
}

export class UnreadCountResponse {
  @Expose() count: number;
}
