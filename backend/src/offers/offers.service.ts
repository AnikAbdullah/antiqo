import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, In, LessThan, Repository } from 'typeorm';
import { CartItem } from '../cart/entities/cart-item.entity';
import { pageWindow } from '../common/dto/pagination-query.dto';
import { OfferStatus } from '../common/enums/offer-status.enum';
import { ProductStatus } from '../common/enums/product-status.enum';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { fromPaisa, toPaisa } from '../common/utils/money.util';
import { Product } from '../products/entities/product.entity';
import { Shop } from '../shops/entities/shop.entity';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { Offer } from './entities/offer.entity';
import { OffersQueryDto } from './dto/offers-query.dto';
import { SubmitOfferDto } from './dto/submit-offer.dto';
import { assertOfferUsable, isOfferExpired } from './offer-rules';
import { coded } from '../common/errors/error-codes';

const ACCEPTANCE_WINDOW_MS = 1000 * 60 * 60 * 48;

@Injectable()
export class OffersService {
  private readonly logger = new Logger(OffersService.name);

  constructor(
    @InjectRepository(Offer)
    private readonly offers: Repository<Offer>,
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(Shop)
    private readonly shops: Repository<Shop>,
    @InjectRepository(CartItem)
    private readonly cartItems: Repository<CartItem>,
    private readonly notifications: NotificationsService,
  ) {}

  async submit(buyerId: number, dto: SubmitOfferDto) {
    const product = await this.products.findOne({
      where: { id: dto.productId },
      relations: { shop: true },
    });
    if (!product) {
      throw new NotFoundException('Product not found.');
    }
    if (product.status !== ProductStatus.ACTIVE) {
      throw new BadRequestException(
        coded('PRODUCT_UNAVAILABLE', 'This product is not available.'),
      );
    }
    if (product.shop.sellerId === buyerId) {
      throw new BadRequestException(
        coded(
          'SELF_NOT_ALLOWED',
          'You cannot make an offer on your own product.',
        ),
      );
    }
    if (dto.quantity > product.stock) {
      throw new BadRequestException(
        coded(
          'STOCK_INSUFFICIENT',
          `Only ${product.stock} of "${product.title}" in stock.`,
        ),
      );
    }
    const offered = toPaisa(dto.price);
    const listPrice = toPaisa(product.price);
    if (offered <= 0) {
      throw new BadRequestException(
        coded('OFFER_PRICE_INVALID', 'An offer must be more than zero.'),
      );
    }
    if (offered >= listPrice) {
      throw new BadRequestException(
        coded(
          'OFFER_PRICE_INVALID',
          `An offer must be below the list price of ${product.price}.`,
        ),
      );
    }
    const open = await this.offers.findOne({
      where: {
        buyerId,
        productId: product.id,
        status: In([OfferStatus.PENDING, OfferStatus.ACCEPTED]),
      },
    });
    if (open && !isOfferExpired(open)) {
      throw new ConflictException(
        coded(
          'OFFER_ALREADY_OPEN',
          'You already have an open offer on this product.',
        ),
      );
    }

    const saved = await this.offers.save(
      this.offers.create({
        buyerId,
        productId: product.id,
        quantity: dto.quantity,
        price: fromPaisa(offered),
      }),
    );
    await this.notifications.notify(product.shop.sellerId, {
      type: NotificationType.OFFER_NEW,
      title: `New offer on ${product.title}`,
      body: `৳${saved.price} each for ${saved.quantity} (list price ৳${product.price}).`,
      link: `/seller/offers/${saved.id}`,
      data: { offerId: saved.id, productId: product.id },
    });
    return saved;
  }

  async listMine(
    buyerId: number,
    query: OffersQueryDto,
  ): Promise<PaginatedResult<Offer>> {
    await this.expireStale({ buyerId });
    const { page, limit, skip, order } = pageWindow(query);
    const [items, total] = await this.offers.findAndCount({
      where: { buyerId, ...(query.status ? { status: query.status } : {}) },
      relations: { product: true },
      order: { createdAt: order, id: order },
      skip,
      take: limit,
    });
    return { items, total, page, limit };
  }

  async listForSeller(sellerId: number, query: OffersQueryDto) {
    const shop = await this.shops.findOne({ where: { sellerId } });
    if (!shop) {
      throw new NotFoundException('You do not have a shop yet.');
    }
    await this.expireStale({ product: { shopId: shop.id } });
    const { page, limit, skip, order } = pageWindow(query);
    const [rows, total] = await this.offers.findAndCount({
      where: {
        product: { shopId: shop.id },
        ...(query.status ? { status: query.status } : {}),
      },
      relations: { product: true, buyer: true },
      order: { createdAt: order, id: order },
      skip,
      take: limit,
    });
    const items = rows.map(({ buyer, ...offer }) => ({
      ...offer,
      buyer: { id: buyer.id, name: buyer.name },
    }));
    return { items, total, page, limit };
  }

  async accept(sellerId: number, id: number) {
    const offer = await this.findSellerOffer(sellerId, id);
    if (offer.status !== OfferStatus.PENDING) {
      throw new BadRequestException(
        coded('OFFER_NOT_PENDING', 'Only a pending offer can be accepted.'),
      );
    }
    offer.status = OfferStatus.ACCEPTED;
    offer.expiresAt = new Date(Date.now() + ACCEPTANCE_WINDOW_MS);
    const saved = await this.offers.save(offer);
    await this.notifyBuyer(saved, 'accepted');
    return saved;
  }

  async reject(sellerId: number, id: number) {
    const offer = await this.findSellerOffer(sellerId, id);
    if (offer.status !== OfferStatus.PENDING) {
      throw new BadRequestException(
        coded('OFFER_NOT_PENDING', 'Only a pending offer can be rejected.'),
      );
    }
    offer.status = OfferStatus.REJECTED;
    const saved = await this.offers.save(offer);
    await this.notifyBuyer(saved, 'rejected');
    return saved;
  }

  private async notifyBuyer(offer: Offer, outcome: 'accepted' | 'rejected') {
    await this.notifications.notify(offer.buyerId, {
      type: NotificationType.OFFER_ANSWERED,
      title: `Your offer on ${offer.product.title} was ${outcome}`,
      body:
        outcome === 'accepted'
          ? `Add it to your cart at ৳${offer.price} before ${offer.expiresAt?.toISOString() ?? 'it expires'}.`
          : 'The seller turned it down. You can make a new offer.',
      link: `/offers/${offer.id}`,
      data: { offerId: offer.id, status: outcome },
    });
  }

  async applyToCart(buyerId: number, id: number) {
    const offer = await this.offers.findOne({
      where: { id },
      relations: { product: true },
    });
    if (offer?.status === OfferStatus.ACCEPTED && isOfferExpired(offer)) {
      offer.status = OfferStatus.EXPIRED;
      await this.offers.save(offer);
    }
    assertOfferUsable(
      offer,
      buyerId,
      offer?.productId ?? 0,
      offer?.quantity ?? 0,
    );

    const product = offer.product;
    if (product.status !== ProductStatus.ACTIVE) {
      throw new BadRequestException(
        coded('PRODUCT_UNAVAILABLE', 'This product is not available.'),
      );
    }
    if (offer.quantity > product.stock) {
      throw new BadRequestException(
        coded(
          'STOCK_INSUFFICIENT',
          `Only ${product.stock} of "${product.title}" in stock.`,
        ),
      );
    }
    const anyItem = await this.cartItems.findOne({
      where: { buyerId },
      relations: { product: true },
    });
    if (anyItem && anyItem.product.shopId !== product.shopId) {
      throw new BadRequestException(
        coded(
          'CART_SINGLE_SHOP',
          'Your cart can only hold items from one shop. Clear it first.',
        ),
      );
    }

    const line =
      (await this.cartItems.findOne({
        where: { buyerId, productId: product.id },
      })) ?? this.cartItems.create({ buyerId, productId: product.id });
    line.quantity = offer.quantity;
    line.offerId = offer.id;
    const saved = await this.cartItems.save(line);
    return {
      cartItemId: saved.id,
      productId: product.id,
      quantity: saved.quantity,
      unitPrice: offer.price,
      listPrice: product.price,
      offerExpiresAt: offer.expiresAt,
    };
  }

  // An accepted offer that was not ordered within the acceptance window
  // expires, and the buyer is told. Runs every 10 minutes, and also just
  // before offers are listed so a list is never out of date.
  @Cron(CronExpression.EVERY_10_MINUTES, {
    name: 'expire-offers',
    waitForCompletion: true,
  })
  async expireAccepted() {
    const expired = await this.expireStale({});
    if (expired > 0) {
      this.logger.log(`Expired ${expired} accepted offer(s).`);
    }
    return expired;
  }

  private async expireStale(scope: FindOptionsWhere<Offer>) {
    const stale = await this.offers.find({
      where: {
        ...scope,
        status: OfferStatus.ACCEPTED,
        expiresAt: LessThan(new Date()),
      },
      relations: { product: true },
      take: 200,
    });
    if (stale.length === 0) {
      return 0;
    }
    // Only offers still accepted change, so an offer used in an order a
    // moment ago is left alone and nobody is told twice.
    const result = await this.offers
      .createQueryBuilder()
      .update(Offer)
      .set({ status: OfferStatus.EXPIRED })
      .where('id IN (:...ids)', { ids: stale.map((offer) => offer.id) })
      .andWhere('status = :accepted', { accepted: OfferStatus.ACCEPTED })
      .returning(['id'])
      .execute();
    const expired = new Set(
      (result.raw as Array<{ id: number }>).map((row) => row.id),
    );
    for (const offer of stale.filter((o) => expired.has(o.id))) {
      await this.notifications.notify(offer.buyerId, {
        type: NotificationType.OFFER_EXPIRED,
        title: `Your offer on ${offer.product.title} expired`,
        body: 'It was not ordered within 48 hours. You can make a new offer.',
        link: `/offers/${offer.id}`,
        data: { offerId: offer.id, status: OfferStatus.EXPIRED },
      });
    }
    return expired.size;
  }

  private async findSellerOffer(sellerId: number, id: number) {
    const offer = await this.offers.findOne({
      where: { id },
      relations: { product: true },
    });
    if (!offer) {
      throw new NotFoundException('Offer not found.');
    }
    const shop = await this.shops.findOne({ where: { sellerId } });
    if (!shop || offer.product.shopId !== shop.id) {
      throw new ForbiddenException(
        coded('NOT_OWNER', 'This offer is not for your shop.'),
      );
    }
    return offer;
  }
}
