import { Expose, Type } from 'class-transformer';
import { UserRefResponse } from '../../common/dto/common-responses.dto';

export class ReviewResponse {
  @Expose() id: number;
  @Expose() buyerId: number;
  @Expose() shopId: number;
  @Expose() orderId: number | null;
  /** 1 to 5. */
  @Expose() rating: number;
  @Expose() body: string;
  /** False once moderated away. */
  @Expose() visible: boolean;
  @Expose() createdAt: Date;
  @Expose() updatedAt: Date;
}

// GET /reviews?shopId=
export class ShopReviewResponse {
  @Expose() id: number;
  @Expose() shopId: number;
  @Expose() rating: number;
  @Expose() body: string;
  @Expose() createdAt: Date;
  @Expose() @Type(() => UserRefResponse) buyer: UserRefResponse;
}
