import { Expose, Type } from 'class-transformer';
import { UserRefResponse } from '../../common/dto/common-responses.dto';
import { ApprovalStatus } from '../../common/enums/approval-status.enum';
import { UserStatus } from '../../common/enums/user-status.enum';
import { ProductCardResponse } from '../../products/dto/product-responses.dto';

// The seller's own shop, and shop moderation results.
export class ShopResponse {
  @Expose() id: number;
  @Expose() sellerId: number;
  @Expose() name: string;
  @Expose() description: string | null;
  @Expose() approvalStatus: ApprovalStatus;
  @Expose() rejectionReason: string | null;
  @Expose() ratingAverage: number | null;
  @Expose() ratingCount: number;
  @Expose() createdAt: Date;
  @Expose() updatedAt: Date;
}

export class PublicShopResponse {
  @Expose() id: number;
  @Expose() name: string;
  @Expose() description: string | null;
  @Expose() ratingAverage: number | null;
  @Expose() ratingCount: number;
  @Expose() createdAt: Date;
  @Expose() @Type(() => UserRefResponse) seller: UserRefResponse;
}

// GET /shops/:id
export class ShopPageResponse {
  @Expose() @Type(() => PublicShopResponse) shop: PublicShopResponse;

  @Expose()
  @Type(() => ProductCardResponse)
  products: ProductCardResponse[];

  /** Active products in the shop. */
  @Expose() productCount: number;
}

export class ShopClosedResponse {
  @Expose() closed: boolean;
  @Expose() productsRemoved: number;
}

export class ShopSellerResponse {
  @Expose() id: number;
  @Expose() name: string;
  @Expose() email: string;
  @Expose() status: UserStatus;
}

// GET /admin/shops
export class AdminShopResponse extends ShopResponse {
  @Expose() deletedAt: Date | null;
  @Expose() productCount: number;
  @Expose() @Type(() => ShopSellerResponse) seller: ShopSellerResponse;
}
