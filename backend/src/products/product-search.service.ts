import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager, In } from 'typeorm';
import { Category } from '../categories/entities/category.entity';
import { ApprovalStatus } from '../common/enums/approval-status.enum';
import { ProductStatus } from '../common/enums/product-status.enum';
import { UserStatus } from '../common/enums/user-status.enum';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { ProductSort, SearchProductsDto } from './dto/search-products.dto';
import { ProductImage } from './entities/product-image.entity';
import { Product } from './entities/product.entity';

const DEFAULT_LIMIT = 12;
// How close a mistyped query must be to a title (pg_trgm word similarity,
// 0-1). 0.4 still finds "brss lamp" and "teek chair".
const FUZZY_THRESHOLD = 0.4;

export interface ProductCard {
  id: number;
  title: string;
  price: string;
  stock: number;
  condition: Product['condition'];
  era: string | null;
  year: number | null;
  materials: string[];
  shopId: number;
  categoryId: number;
  createdAt: Date;
  primaryImage: {
    id: number;
    path: string;
    thumbnailPath: string | null;
  } | null;
  shop: {
    id: number;
    name: string;
    ratingAverage: number | null;
    ratingCount: number;
  };
  category: { id: number; name: string; slug: string };
}

export interface SearchOptions {
  // 'all' needs every word (the default); 'any' is a broader retry.
  match?: 'all' | 'any';
}

// The public catalogue: only active, undeleted products from open, approved
// shops whose seller is not suspended. PostgreSQL full-text search over title,
// description, era and materials, plus trigram matching on the title so a
// typo still finds the item. Used by GET /products and the AI assistant.
@Injectable()
export class ProductSearchService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async search(
    query: SearchProductsDto,
    options: SearchOptions = {},
  ): Promise<PaginatedResult<ProductCard>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_LIMIT;
    const text = query.search?.trim() ?? '';
    const categoryIds = await this.categoryFilter(query);

    return this.dataSource.transaction(async (manager) => {
      if (text) {
        // Applies to this transaction only.
        await manager.query(
          `SELECT set_config('pg_trgm.word_similarity_threshold', $1, true)`,
          [String(FUZZY_THRESHOLD)],
        );
      }
      const qb = this.catalogue(manager);

      if (text) {
        const tsquery = `websearch_to_tsquery('english', :tsText)`;
        qb.andWhere(
          new Brackets((w) =>
            w.where(`p.searchVector @@ ${tsquery}`).orWhere(`:text <% p.title`),
          ),
        )
          // Full-text matches rank above fuzzy ones.
          .addSelect(
            `(CASE WHEN p.searchVector @@ ${tsquery} THEN 10 ELSE 0 END)` +
              ` + ts_rank_cd(p.searchVector, ${tsquery})` +
              ` + word_similarity(:text, p.title)`,
            'rank',
          )
          .setParameters({
            text,
            tsText: options.match === 'any' ? anyOf(text) : text,
          });
      }
      if (categoryIds) {
        qb.andWhere('p.categoryId IN (:...categoryIds)', { categoryIds });
      }
      if (query.shopId) {
        qb.andWhere('p.shopId = :shopId', { shopId: query.shopId });
      }
      if (query.condition?.length) {
        qb.andWhere('p.condition IN (:...conditions)', {
          conditions: query.condition,
        });
      }
      if (query.minPrice !== undefined) {
        qb.andWhere('p.price >= :minPrice', { minPrice: query.minPrice });
      }
      if (query.maxPrice !== undefined) {
        qb.andWhere('p.price <= :maxPrice', { maxPrice: query.maxPrice });
      }
      if (query.inStock) {
        qb.andWhere('p.stock > 0');
      }

      const sort = query.sort ?? (text ? ProductSort.RELEVANCE : null);
      switch (sort) {
        case ProductSort.RELEVANCE:
          if (text) {
            qb.orderBy('rank', 'DESC');
          }
          break;
        case ProductSort.PRICE_ASC:
          qb.orderBy('p.price', 'ASC');
          break;
        case ProductSort.PRICE_DESC:
          qb.orderBy('p.price', 'DESC');
          break;
        case ProductSort.RATING:
          qb.orderBy('shop.ratingAverage', 'DESC', 'NULLS LAST').addOrderBy(
            'shop.ratingCount',
            'DESC',
          );
          break;
      }
      qb.addOrderBy('p.createdAt', 'DESC').addOrderBy('p.id', 'DESC');

      // Only many-to-one joins, so offset/limit page the products directly.
      const [products, total] = await Promise.all([
        qb
          .clone()
          .offset((page - 1) * limit)
          .limit(limit)
          .getMany(),
        qb.clone().orderBy().getCount(),
      ]);
      const covers = await primaryImages(
        manager,
        products.map((p) => p.id),
      );
      return {
        items: products.map((p) => toCard(p, covers.get(p.id) ?? null)),
        total,
        page,
        limit,
      };
    });
  }

  // A product as the public sees it: 404 when hidden, removed or its shop
  // is not open for business.
  async findVisible(id: number) {
    const product = await this.catalogue(this.dataSource.manager)
      .andWhere('p.id = :id', { id })
      .leftJoinAndSelect('category.parent', 'parent')
      .getOne();
    if (!product) {
      throw new NotFoundException('Product not found.');
    }
    return product;
  }

  private catalogue(manager: EntityManager) {
    return manager
      .getRepository(Product)
      .createQueryBuilder('p')
      .innerJoinAndSelect('p.shop', 'shop')
      .innerJoin('shop.seller', 'seller')
      .innerJoinAndSelect('p.category', 'category')
      .where('p.status = :active', { active: ProductStatus.ACTIVE })
      .andWhere('p.deletedAt IS NULL')
      .andWhere('shop.deletedAt IS NULL')
      .andWhere('shop.approvalStatus = :approved', {
        approved: ApprovalStatus.APPROVED,
      })
      .andWhere('seller.status = :sellerActive', {
        sellerActive: UserStatus.ACTIVE,
      });
  }

  // A category filter covers its subcategories too.
  private async categoryFilter(query: SearchProductsDto) {
    if (!query.categoryId && !query.category) {
      return null;
    }
    const categories = this.dataSource.getRepository(Category);
    const category = await categories.findOne({
      where: query.categoryId
        ? { id: query.categoryId }
        : { slug: query.category },
    });
    if (!category) {
      throw new NotFoundException('Category not found.');
    }
    const children = await categories.find({
      select: { id: true },
      where: { parentId: category.id },
    });
    return [category.id, ...children.map((c) => c.id)];
  }
}

// "brass lamp" -> "brass or lamp" for websearch_to_tsquery.
function anyOf(text: string) {
  return text
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1)
    .join(' or ');
}

async function primaryImages(manager: EntityManager, productIds: number[]) {
  const covers = new Map<number, ProductImage>();
  if (productIds.length === 0) {
    return covers;
  }
  const images = await manager.getRepository(ProductImage).find({
    where: { productId: In(productIds) },
    order: { position: 'ASC', id: 'ASC' },
  });
  for (const image of images) {
    if (!covers.has(image.productId)) {
      covers.set(image.productId, image);
    }
  }
  return covers;
}

function toCard(p: Product, cover: ProductImage | null): ProductCard {
  return {
    id: p.id,
    title: p.title,
    price: p.price,
    stock: p.stock,
    condition: p.condition,
    era: p.era,
    year: p.year,
    materials: p.materials,
    shopId: p.shopId,
    categoryId: p.categoryId,
    createdAt: p.createdAt,
    primaryImage: cover
      ? {
          id: cover.id,
          path: cover.path,
          thumbnailPath: cover.thumbnailPath,
        }
      : null,
    shop: {
      id: p.shop.id,
      name: p.shop.name,
      ratingAverage: p.shop.ratingAverage,
      ratingCount: p.shop.ratingCount,
    },
    category: {
      id: p.category.id,
      name: p.category.name,
      slug: p.category.slug,
    },
  };
}
