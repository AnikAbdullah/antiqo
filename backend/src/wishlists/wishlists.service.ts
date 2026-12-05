import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  PaginationQueryDto,
  pageWindow,
} from '../common/dto/pagination-query.dto';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { Product } from '../products/entities/product.entity';
import { isOnSale, ON_SALE_RELATIONS } from '../products/on-sale';
import { Wishlist } from './entities/wishlist.entity';

@Injectable()
export class WishlistsService {
  constructor(
    @InjectRepository(Wishlist)
    private readonly wishlists: Repository<Wishlist>,
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
  ) {}

  async add(userId: number, productId: number) {
    // Only what the public can see; anything else looks missing.
    const product = await this.products.findOne({
      where: { id: productId },
      relations: ON_SALE_RELATIONS,
    });
    if (!product || !isOnSale(product, product.shop)) {
      throw new NotFoundException('Product not found.');
    }
    const existing = await this.wishlists.findOne({
      where: { userId, productId },
    });
    if (existing) {
      return existing;
    }
    const entry = this.wishlists.create({ userId, productId });
    return this.wishlists.save(entry);
  }

  async list(
    userId: number,
    query: PaginationQueryDto,
  ): Promise<PaginatedResult<Wishlist>> {
    const { page, limit, skip, order } = pageWindow(query);
    const [items, total] = await this.wishlists.findAndCount({
      where: { userId },
      relations: { product: true },
      order: { createdAt: order, productId: order },
      skip,
      take: limit,
    });
    return { items, total, page, limit };
  }

  async remove(userId: number, productId: number) {
    const entry = await this.wishlists.findOne({
      where: { userId, productId },
    });
    if (!entry) {
      throw new NotFoundException('This product is not in your wishlist.');
    }
    await this.wishlists.remove(entry);
    return { removed: true };
  }
}
