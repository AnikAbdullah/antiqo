import { Expose, Type } from 'class-transformer';
import { OfferStatus } from '../../common/enums/offer-status.enum';
import { ProductSummaryResponse } from '../../products/dto/product-responses.dto';

export class CartOfferResponse {
  @Expose() id: number;
  @Expose() price: string;
  @Expose() quantity: number;
  @Expose() status: OfferStatus;
  @Expose() expiresAt: Date | null;
}

export class CartItemResponse {
  @Expose() id: number;
  @Expose() productId: number;
  @Expose() quantity: number;
  /** The accepted offer this line is priced by, if any. */
  @Expose() offerId: number | null;
  @Expose() createdAt: Date;
  @Expose() updatedAt: Date;
}

export class CartItemDetailResponse extends CartItemResponse {
  @Expose()
  @Type(() => ProductSummaryResponse)
  product: ProductSummaryResponse;

  @Expose() @Type(() => CartOfferResponse) offer: CartOfferResponse | null;
}

export class CartLineResponse extends CartItemDetailResponse {
  @Expose() unitPrice: string;
  @Expose() lineTotal: string;
}

// GET /cart
export class CartResponse {
  @Expose() @Type(() => CartLineResponse) items: CartLineResponse[];
  @Expose() itemsTotal: string;
}
