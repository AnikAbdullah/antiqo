import { Expose, Type } from 'class-transformer';
import { ProductSummaryResponse } from '../../products/dto/product-responses.dto';

export class WishlistEntryResponse {
  @Expose() productId: number;
  @Expose() createdAt: Date;
}

export class WishlistItemResponse extends WishlistEntryResponse {
  @Expose()
  @Type(() => ProductSummaryResponse)
  product: ProductSummaryResponse;
}
