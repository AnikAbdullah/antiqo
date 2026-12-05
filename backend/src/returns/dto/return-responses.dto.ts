import { Expose, Type } from 'class-transformer';
import { ReturnStatus } from '../../common/enums/return-status.enum';
import { SellerOrderResponse } from '../../orders/dto/order-responses.dto';

export class ReturnResponse {
  @Expose() id: number;
  @Expose() orderId: number;
  @Expose() status: ReturnStatus;
  @Expose() reason: string | null;
  /** Set on inspection: whether the item can be listed again. */
  @Expose() resaleFit: boolean | null;
  @Expose() refundAmount: string | null;
  @Expose() createdAt: Date;
  @Expose() updatedAt: Date;
}

// GET /returns
export class AdminReturnResponse extends ReturnResponse {
  @Expose() @Type(() => SellerOrderResponse) order: SellerOrderResponse;
}
