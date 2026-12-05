import { Expose, Type } from 'class-transformer';
import { CategoryResponse } from '../../categories/dto/category-responses.dto';
import { ShopRefResponse } from '../../common/dto/common-responses.dto';
import { ProductCondition } from '../../common/enums/product-condition.enum';
import { ProductStatus } from '../../common/enums/product-status.enum';

export class ProductImageResponse {
  @Expose() id: number;
  /** A full Cloudinary URL, or /uploads/... on this API when images are stored locally. */
  @Expose() path: string;
  /** A 400 px version, given the same way as `path`. */
  @Expose() thumbnailPath: string | null;
  @Expose() position: number;
}

export class PrimaryImageResponse {
  @Expose() id: number;
  /** A full Cloudinary URL, or /uploads/... on this API when images are stored locally. */
  @Expose() path: string;
  /** A 400 px version, given the same way as `path`. */
  @Expose() thumbnailPath: string | null;
}

export class CategoryRefResponse {
  @Expose() id: number;
  @Expose() name: string;
  @Expose() slug: string;
}

export class CardShopResponse {
  @Expose() id: number;
  @Expose() name: string;
  @Expose() ratingAverage: number | null;
  @Expose() ratingCount: number;
}

// A product in search results and on a shop page.
export class ProductCardResponse {
  @Expose() id: number;
  @Expose() shopId: number;
  @Expose() categoryId: number;
  @Expose() title: string;
  /** Taka, two decimals, as a string. */
  @Expose() price: string;
  @Expose() stock: number;
  @Expose() condition: ProductCondition;
  @Expose() era: string | null;
  @Expose() year: number | null;
  @Expose() materials: string[];
  @Expose() createdAt: Date;

  @Expose()
  @Type(() => PrimaryImageResponse)
  primaryImage: PrimaryImageResponse | null;

  @Expose() @Type(() => CardShopResponse) shop: CardShopResponse;
  @Expose() @Type(() => CategoryRefResponse) category: CategoryRefResponse;
}

// A product inside a cart line, offer or wishlist entry.
export class ProductSummaryResponse {
  @Expose() id: number;
  @Expose() shopId: number;
  @Expose() title: string;
  @Expose() price: string;
  @Expose() stock: number;
  @Expose() condition: ProductCondition;
  @Expose() status: ProductStatus;
}

export class ProductResponse {
  @Expose() id: number;
  @Expose() shopId: number;
  @Expose() categoryId: number;
  @Expose() title: string;
  @Expose() price: string;
  @Expose() stock: number;
  @Expose() condition: ProductCondition;
  @Expose() status: ProductStatus;
  @Expose() description: string | null;
  @Expose() era: string | null;
  @Expose() year: number | null;
  @Expose() materials: string[];
  @Expose() dimensions: string | null;
  @Expose() authenticity: string | null;
  @Expose() createdAt: Date;
  @Expose() updatedAt: Date;
}

// GET /seller/products
export class SellerProductResponse extends ProductResponse {
  @Expose() @Type(() => CategoryResponse) category: CategoryResponse;

  @Expose()
  @Type(() => ProductImageResponse)
  images: ProductImageResponse[];
}

// GET /admin/products
export class AdminProductResponse extends ProductResponse {
  @Expose() @Type(() => ShopRefResponse) shop: ShopRefResponse;
  @Expose() @Type(() => CategoryResponse) category: CategoryResponse;
  @Expose() openReports: number;
  /** Set when the seller deleted the product. */
  @Expose() deletedAt: Date | null;
}

export class DetailShopResponse extends CardShopResponse {
  @Expose() description: string | null;
}

export class DetailCategoryResponse extends CategoryRefResponse {
  @Expose() parentId: number | null;

  @Expose()
  @Type(() => CategoryRefResponse)
  parent: CategoryRefResponse | null;
}

// GET /products/:id
export class ProductDetailResponse extends ProductResponse {
  @Expose()
  @Type(() => ProductImageResponse)
  images: ProductImageResponse[];

  @Expose()
  @Type(() => PrimaryImageResponse)
  primaryImage: PrimaryImageResponse | null;

  @Expose() @Type(() => DetailShopResponse) shop: DetailShopResponse;

  @Expose()
  @Type(() => DetailCategoryResponse)
  category: DetailCategoryResponse;
}
