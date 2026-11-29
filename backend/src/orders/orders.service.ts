import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { Address } from '../addresses/entities/address.entity';
import { CartItem } from '../cart/entities/cart-item.entity';
import { pageWindow } from '../common/dto/pagination-query.dto';
import { OfferStatus } from '../common/enums/offer-status.enum';
import { OrderStatus } from '../common/enums/order-status.enum';
import { PaymentStatus } from '../common/enums/payment-status.enum';
import { ProductStatus } from '../common/enums/product-status.enum';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { fromPaisa, toPaisa } from '../common/utils/money.util';
import { MailService } from '../mail/mail.service';
import { Offer } from '../offers/entities/offer.entity';
import { assertOfferUsable } from '../offers/offer-rules';
import { Product } from '../products/entities/product.entity';
import { SettingsService } from '../settings/settings.service';
import { Shop } from '../shops/entities/shop.entity';
import { User } from '../users/entities/user.entity';
import { CheckoutDto } from './dto/checkout.dto';
import { SellerOrdersQueryDto } from './dto/seller-orders-query.dto';
import { OrderItem } from './entities/order-item.entity';
import { CancelledBy, Order } from './entities/order.entity';

@Injectable()
export class OrdersService {
  constructor(
    @InjectRepository(Order)
    private readonly orders: Repository<Order>,
    @InjectRepository(OrderItem)
    private readonly orderItems: Repository<OrderItem>,
    @InjectRepository(CartItem)
    private readonly cartItems: Repository<CartItem>,
    @InjectRepository(Address)
    private readonly addresses: Repository<Address>,
    @InjectRepository(Shop)
    private readonly shops: Repository<Shop>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly mail: MailService,
    private readonly settings: SettingsService,
  ) {}

  async checkout(buyerId: number, dto: CheckoutDto) {
    const address = await this.addresses.findOne({
      where: { id: dto.addressId, userId: buyerId },
    });
    if (!address) {
      throw new NotFoundException('Delivery address not found.');
    }
    const cart = await this.cartItems.find({
      where: { buyerId },
      order: { productId: 'ASC' },
    });
    if (cart.length === 0) {
      throw new BadRequestException('Your cart is empty.');
    }
    const deliveryFeePaisa = toPaisa(await this.settings.getDeliveryFee());

    const placed = await this.dataSource.transaction(async (manager) => {
      let shopId: number | null = null;
      let itemsPaisa = 0;
      const lines: {
        cartItem: CartItem;
        product: Product;
        unitPaisa: number;
        offer: Offer | null;
      }[] = [];

      for (const cartItem of cart) {
        const product = await manager.findOne(Product, {
          where: { id: cartItem.productId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!product) {
          throw new NotFoundException(
            'A product in your cart no longer exists.',
          );
        }
        if (product.status !== ProductStatus.ACTIVE) {
          throw new ConflictException(
            `"${product.title}" is no longer available. Remove it from your cart.`,
          );
        }
        if (shopId === null) {
          shopId = product.shopId;
        } else if (product.shopId !== shopId) {
          throw new BadRequestException(
            'Your cart can only hold items from one shop.',
          );
        }
        if (product.stock < cartItem.quantity) {
          throw new ConflictException(
            `Not enough stock for "${product.title}".`,
          );
        }

        let unitPaisa = toPaisa(product.price);
        let offer: Offer | null = null;
        if (cartItem.offerId) {
          offer = await manager.findOne(Offer, {
            where: { id: cartItem.offerId },
            lock: { mode: 'pessimistic_write' },
          });
          assertOfferUsable(offer, buyerId, product.id, cartItem.quantity);
          unitPaisa = toPaisa(offer.price);
        }

        itemsPaisa += unitPaisa * cartItem.quantity;
        lines.push({ cartItem, product, unitPaisa, offer });
      }

      const order = await manager.save(
        manager.create(Order, {
          buyerId,
          shopId: shopId as number,
          itemsTotal: fromPaisa(itemsPaisa),
          deliveryFee: fromPaisa(deliveryFeePaisa),
          total: fromPaisa(itemsPaisa + deliveryFeePaisa),
          shipping: {
            recipientName: address.recipientName,
            phone: address.phone,
            line1: address.line1,
            line2: address.line2 ?? null,
            city: address.city,
            postalCode: address.postalCode,
          },
        }),
      );

      const items: OrderItem[] = [];
      for (const { cartItem, product, unitPaisa, offer } of lines) {
        product.stock -= cartItem.quantity;
        await manager.save(product);
        items.push(
          await manager.save(
            manager.create(OrderItem, {
              orderId: order.id,
              productId: product.id,
              productTitle: product.title,
              quantity: cartItem.quantity,
              unitPrice: fromPaisa(unitPaisa),
              offerId: offer?.id ?? null,
            }),
          ),
        );
        if (offer) {
          offer.status = OfferStatus.USED;
          await manager.save(offer);
        }
      }

      await manager.remove(cart);
      return { ...order, items };
    });

    const buyer = await this.users.findOne({ where: { id: buyerId } });
    if (buyer) {
      await this.mail.sendOrderConfirmation(
        buyer.email,
        placed.id,
        placed.total,
      );
    }
    return placed;
  }

  listForBuyer(buyerId: number) {
    return this.orders.find({
      where: { buyerId },
      relations: { shop: true },
      order: { createdAt: 'DESC' },
    });
  }

  async getForBuyer(buyerId: number, id: number) {
    const order = await this.orders.findOne({
      where: { id, buyerId },
      relations: { shop: true },
    });
    if (!order) {
      throw new NotFoundException('Order not found.');
    }
    return { ...order, items: await this.itemsOf(order.id) };
  }

  async listForSeller(
    sellerId: number,
    query: SellerOrdersQueryDto,
  ): Promise<PaginatedResult<Order>> {
    const shop = await this.ownShop(sellerId);
    const { page, limit, skip } = pageWindow(query);
    const [items, total] = await this.orders.findAndCount({
      where: {
        shopId: shop.id,
        ...(query.status ? { status: query.status } : {}),
      },
      order: { createdAt: 'DESC' },
      skip,
      take: limit,
    });
    return { items, total, page, limit };
  }

  async getForSeller(sellerId: number, id: number) {
    const order = await this.findSellerOrder(sellerId, id);
    return { ...order, items: await this.itemsOf(order.id) };
  }

  async confirmOrder(sellerId: number, id: number) {
    const order = await this.findSellerOrder(sellerId, id);
    return this.moveStatus(order, OrderStatus.PENDING, OrderStatus.CONFIRMED);
  }

  async markShipped(sellerId: number, id: number) {
    const order = await this.findSellerOrder(sellerId, id);
    return this.moveStatus(order, OrderStatus.CONFIRMED, OrderStatus.SHIPPED);
  }

  async markDelivered(sellerId: number, id: number) {
    const order = await this.findSellerOrder(sellerId, id);
    return this.moveStatus(order, OrderStatus.SHIPPED, OrderStatus.DELIVERED, {
      deliveredAt: new Date(),
    });
  }

  async rejectOrder(sellerId: number, id: number) {
    const shop = await this.ownShop(sellerId);
    return this.cancel(id, 'seller', (order) => {
      if (order.shopId !== shop.id) {
        throw new ForbiddenException('This order is not for your shop.');
      }
    });
  }

  cancelByBuyer(buyerId: number, id: number) {
    return this.cancel(id, 'buyer', (order) => {
      if (order.buyerId !== buyerId) {
        throw new NotFoundException('Order not found.');
      }
    });
  }

  async recordCod(sellerId: number, id: number) {
    const order = await this.findSellerOrder(sellerId, id);
    if (order.status !== OrderStatus.DELIVERED) {
      throw new BadRequestException(
        'Cash can only be recorded on a delivered order.',
      );
    }
    const result = await this.orders.update(
      { id: order.id, paymentStatus: PaymentStatus.COD_PENDING },
      { paymentStatus: PaymentStatus.COD_COLLECTED },
    );
    if (!result.affected) {
      throw new BadRequestException(
        'Payment is already settled for this order.',
      );
    }
    return this.orders.findOneOrFail({ where: { id: order.id } });
  }

  private async cancel(
    id: number,
    by: CancelledBy,
    checkOwner: (order: Order) => void,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const order = await manager.findOne(Order, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!order) {
        throw new NotFoundException('Order not found.');
      }
      checkOwner(order);
      if (order.status !== OrderStatus.PENDING) {
        throw new BadRequestException(
          by === 'seller'
            ? 'Only a pending order can be rejected.'
            : 'Only a pending order can be cancelled.',
        );
      }

      await this.restoreStock(manager, order.id);

      order.status = OrderStatus.CANCELLED;
      order.cancelledAt = new Date();
      order.cancelledBy = by;
      return manager.save(order);
    });
  }

  private async restoreStock(manager: EntityManager, orderId: number) {
    const items = await manager.find(OrderItem, {
      where: { orderId },
      order: { productId: 'ASC' },
    });
    for (const item of items) {
      const product = await manager.findOne(Product, {
        where: { id: item.productId },
        lock: { mode: 'pessimistic_write' },
      });
      if (product) {
        product.stock += item.quantity;
        await manager.save(product);
      }
      if (item.offerId) {
        await manager.update(
          Offer,
          { id: item.offerId, status: OfferStatus.USED },
          { status: OfferStatus.ACCEPTED },
        );
      }
    }
  }

  private async moveStatus(
    order: Order,
    from: OrderStatus,
    to: OrderStatus,
    extra: Partial<Order> = {},
  ) {
    if (order.status !== from) {
      throw new BadRequestException(
        `Only a ${from} order can be marked ${to}.`,
      );
    }
    const result = await this.orders.update(
      { id: order.id, status: from },
      { status: to, ...extra },
    );
    if (!result.affected) {
      throw new ConflictException(
        'This order changed in the meantime. Refresh and try again.',
      );
    }
    return this.orders.findOneOrFail({ where: { id: order.id } });
  }

  private itemsOf(orderId: number) {
    return this.orderItems.find({
      where: { orderId },
      order: { id: 'ASC' },
    });
  }

  private async ownShop(sellerId: number) {
    const shop = await this.shops.findOne({ where: { sellerId } });
    if (!shop) {
      throw new NotFoundException('You do not have a shop yet.');
    }
    return shop;
  }

  private async findSellerOrder(sellerId: number, id: number) {
    const order = await this.orders.findOne({ where: { id } });
    if (!order) {
      throw new NotFoundException('Order not found.');
    }
    const shop = await this.ownShop(sellerId);
    if (order.shopId !== shop.id) {
      throw new ForbiddenException('This order is not for your shop.');
    }
    return order;
  }
}
