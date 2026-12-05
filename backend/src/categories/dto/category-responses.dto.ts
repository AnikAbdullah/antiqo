import { Expose, Type } from 'class-transformer';

export class CategoryResponse {
  @Expose() id: number;
  @Expose() name: string;
  @Expose() slug: string;
  @Expose() parentId: number | null;
  @Expose() createdAt: Date;
  @Expose() updatedAt: Date;
}

export class CategoryChildResponse extends CategoryResponse {
  /** Active products in this category. */
  @Expose() productCount: number;
}

// GET /categories: top-level categories, each with its children.
export class CategoryTreeResponse extends CategoryChildResponse {
  @Expose()
  @Type(() => CategoryChildResponse)
  children: CategoryChildResponse[];
}

// GET /categories/:key
export class CategoryDetailResponse extends CategoryResponse {
  @Expose()
  @Type(() => CategoryResponse)
  parent: CategoryResponse | null;

  @Expose()
  @Type(() => CategoryResponse)
  children: CategoryResponse[];
}
