import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { pageWindow } from '../common/dto/pagination-query.dto';
import { OrderStatus } from '../common/enums/order-status.enum';
import { Order } from '../orders/entities/order.entity';
import { Review } from './entities/review.entity';
import { ShopReviewsQueryDto } from './dto/shop-reviews-query.dto';
import { CreateReviewDto } from './dto/create-review.dto';
import { coded } from '../common/errors/error-codes';

@Injectable()
export class ReviewsService {
  constructor(
    @InjectRepository(Review)
    private readonly reviews: Repository<Review>,
    @InjectRepository(Order)
    private readonly orders: Repository<Order>,
  ) {}

  async create(buyerId: number, dto: CreateReviewDto) {
    const order = await this.orders.findOne({
      where: { id: dto.orderId, buyerId },
    });
    if (!order) {
      throw new NotFoundException('Order not found.');
    }
    if (order.status !== OrderStatus.DELIVERED) {
      throw new BadRequestException(
        coded(
          'REVIEW_NOT_ALLOWED',
          'You can review an order once it has been delivered.',
        ),
      );
    }
    const existing = await this.reviews.findOne({
      where: { orderId: order.id },
    });
    if (existing) {
      throw new ConflictException(
        coded('REVIEW_EXISTS', 'You have already reviewed this order.'),
      );
    }
    const review = await this.reviews.save(
      this.reviews.create({
        buyerId,
        shopId: order.shopId,
        orderId: order.id,
        rating: dto.rating,
        body: dto.body.trim(),
      }),
    );
    await this.refreshShopRating(review.shopId);
    return review;
  }

  async listByShop(query: ShopReviewsQueryDto) {
    const { page, limit, skip, order } = pageWindow(query);
    const [rows, total] = await this.reviews.findAndCount({
      where: { shopId: query.shopId, visible: true },
      relations: { buyer: true },
      order: { createdAt: order, id: order },
      skip,
      take: limit,
    });
    const items = rows.map(({ buyer, ...review }) => ({
      id: review.id,
      shopId: review.shopId,
      rating: review.rating,
      body: review.body,
      createdAt: review.createdAt,
      buyer: { id: buyer.id, name: buyer.name },
    }));
    return { items, total, page, limit };
  }

  moderate(id: number) {
    return this.setVisible(id, false);
  }

  restore(id: number) {
    return this.setVisible(id, true);
  }

  private async setVisible(id: number, visible: boolean) {
    const review = await this.reviews.findOne({ where: { id } });
    if (!review) {
      throw new NotFoundException('Review not found.');
    }
    review.visible = visible;
    const saved = await this.reviews.save(review);
    await this.refreshShopRating(saved.shopId);
    return saved;
  }

  // Recounts the shop's visible reviews into shops.ratingAverage and
  // ratingCount. The shop row is locked first so two reviews saved at the
  // same time cannot leave a stale count.
  async refreshShopRating(shopId: number) {
    await this.reviews.manager.transaction(async (manager) => {
      await manager.query('SELECT 1 FROM "shops" WHERE "id" = $1 FOR UPDATE', [
        shopId,
      ]);
      await manager.query(
        `UPDATE "shops"
         SET "ratingAverage" = r."average", "ratingCount" = r."count"
         FROM (
           SELECT ROUND(AVG("rating")::numeric, 1) AS "average", COUNT(*)::int AS "count"
           FROM "reviews"
           WHERE "shopId" = $1 AND "visible" = true
         ) r
         WHERE "shops"."id" = $1`,
        [shopId],
      );
    });
  }
}
