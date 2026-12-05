import { Expose, Type } from 'class-transformer';
import { UserRefResponse } from '../../common/dto/common-responses.dto';
import { OfferStatus } from '../../common/enums/offer-status.enum';
import { ProductSummaryResponse } from '../../products/dto/product-responses.dto';

export class OfferResponse {
  @Expose() id: number;
  @Expose() buyerId: number;
  @Expose() productId: number;
  @Expose() quantity: number;
  /** Offered unit price in taka. */
  @Expose() price: string;
  @Expose() status: OfferStatus;
  /** Set when accepted: the offer price holds until then. */
  @Expose() expiresAt: Date | null;
  @Expose() createdAt: Date;
  @Expose() updatedAt: Date;
}

export class OfferWithProductResponse extends OfferResponse {
  @Expose()
  @Type(() => ProductSummaryResponse)
  product: ProductSummaryResponse;
}

// GET /seller/offers
export class SellerOfferResponse extends OfferWithProductResponse {
  @Expose() @Type(() => UserRefResponse) buyer: UserRefResponse;
}

// PATCH /offers/:id/use
export class OfferInCartResponse {
  @Expose() cartItemId: number;
  @Expose() productId: number;
  @Expose() quantity: number;
  @Expose() unitPrice: string;
  @Expose() listPrice: string;
  @Expose() offerExpiresAt: Date;
}
