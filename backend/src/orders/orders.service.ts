import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Address } from '../addresses/entities/address.entity';
import { CartItem } from '../cart/entities/cart-item.entity';
import {
  PaginationQueryDto,
  pageWindow,
} from '../common/dto/pagination-query.dto';
import { OfferStatus } from '../common/enums/offer-status.enum';
import { OrderStatus } from '../common/enums/order-status.enum';
import { PaymentMethod } from '../common/enums/payment-method.enum';
import { PaymentStatus } from '../common/enums/payment-status.enum';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { fromPaisa, toPaisa } from '../common/utils/money.util';
import { MailService } from '../mail/mail.service';
import { Offer } from '../offers/entities/offer.entity';
import { assertOfferUsable } from '../offers/offer-rules';
import { Product } from '../products/entities/product.entity';
import { isOnSale } from '../products/on-sale';
import { PaymentsService } from '../payments/payments.service';
import { SettingsService } from '../settings/settings.service';
import { Shop } from '../shops/entities/shop.entity';
import { User } from '../users/entities/user.entity';
import { CheckoutDto } from './dto/checkout.dto';
import { SellerOrdersQueryDto } from './dto/seller-orders-query.dto';
import { OrderItem } from './entities/order-item.entity';
import { CancelledBy, Order } from './entities/order.entity';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { cancelLockedOrder } from './order-release';
import { assertCanMove } from './order-state';
import { coded } from '../common/errors/error-codes';

const STATUS_MESSAGES: Partial<Record<OrderStatus, string>> = {
  [OrderStatus.CONFIRMED]:
    'The seller confirmed your order and is preparing it.',
  [OrderStatus.SHIPPED]: 'Your order is on its way.',
  [OrderStatus.DELIVERED]: 'Your order was delivered. Enjoy it!',
};

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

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
    private readonly payments: PaymentsService,
    private readonly notifications: NotificationsService,
  ) {}

  async checkout(buyerId: number, dto: CheckoutDto) {
    const online = dto.paymentMethod === PaymentMethod.ONLINE;
    if (online) {
      this.payments.assertOnlineAvailable();
    }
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
      throw new BadRequestException(coded('CART_EMPTY', 'Your cart is empty.'));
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
        // Locked on its own: FOR UPDATE cannot cover an outer join.
        const shop = await manager.findOneOrFail(Shop, {
          where: { id: product.shopId },
          relations: { seller: true },
        });
        if (!isOnSale(product, shop)) {
          throw new ConflictException(
            coded(
              'PRODUCT_UNAVAILABLE',
              `"${product.title}" is no longer available. Remove it from your cart.`,
            ),
          );
        }
        if (shopId === null) {
          shopId = product.shopId;
        } else if (product.shopId !== shopId) {
          throw new BadRequestException(
            coded(
              'CART_SINGLE_SHOP',
              'Your cart can only hold items from one shop.',
            ),
          );
        }
        if (product.stock < cartItem.quantity) {
          throw new ConflictException(
            coded(
              'STOCK_INSUFFICIENT',
              `Not enough stock for "${product.title}".`,
            ),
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
          ...(online
            ? {
                paymentMethod: PaymentMethod.ONLINE,
                status: OrderStatus.AWAITING_PAYMENT,
                paymentStatus: PaymentStatus.UNPAID,
                paymentDueAt: this.payments.paymentDeadline(),
              }
            : {}),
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

    if (online) {
      // Stock is reserved; the buyer now has until paymentDueAt to pay. If
      // the gateway is down the order stays open and can be paid with
      // POST /orders/:id/pay.
      await this.payments.scheduleExpiry(placed);
      try {
        const payment = await this.payments.startPayment(buyerId, placed.id);
        return { ...placed, payment };
      } catch (error) {
        if (!(error instanceof HttpException)) {
          throw error;
        }
        return { ...placed, payment: null, paymentError: error.message };
      }
    }

    const buyer = await this.users.findOne({ where: { id: buyerId } });
    if (buyer) {
      await this.mail.sendOrderConfirmation(
        buyer.email,
        placed.id,
        placed.total,
      );
    }
    await this.notifySeller(placed.shopId, {
      type: NotificationType.ORDER_PLACED,
      title: `New order #${placed.id}`,
      body: `A cash-on-delivery order for ৳${placed.total} is waiting for you to confirm.`,
      link: `/seller/orders/${placed.id}`,
      data: { orderId: placed.id },
    });
    return placed;
  }

  pay(buyerId: number, id: number) {
    return this.payments.startPayment(buyerId, id);
  }

  async listForBuyer(
    buyerId: number,
    query: PaginationQueryDto,
  ): Promise<PaginatedResult<Order>> {
    const { page, limit, skip, order } = pageWindow(query);
    const [items, total] = await this.orders.findAndCount({
      where: { buyerId },
      relations: { shop: true },
      order: { createdAt: order, id: order },
      skip,
      take: limit,
    });
    return { items, total, page, limit };
  }

  async getForBuyer(buyerId: number, id: number) {
    const order = await this.orders.findOne({
      where: { id, buyerId },
      relations: { shop: true },
    });
    if (!order) {
      throw new NotFoundException('Order not found.');
    }
    const [items, money] = await Promise.all([
      this.itemsOf(order.id),
      this.payments.listForOrder(order.id),
    ]);
    return { ...order, items, ...money };
  }

  async listForSeller(
    sellerId: number,
    query: SellerOrdersQueryDto,
  ): Promise<PaginatedResult<Order>> {
    const shop = await this.ownShop(sellerId);
    const { page, limit, skip, order } = pageWindow(query);
    // Orders still waiting for online payment are not the seller's business yet.
    const statuses = (
      query.status ? [query.status] : Object.values(OrderStatus)
    ).filter((status) => status !== OrderStatus.AWAITING_PAYMENT);
    const [items, total] = await this.orders.findAndCount({
      where: { shopId: shop.id, status: In(statuses) },
      order: { createdAt: order, id: order },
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
        throw new ForbiddenException(
          coded('NOT_OWNER', 'This order is not for your shop.'),
        );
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
    if (order.paymentMethod !== PaymentMethod.COD) {
      throw new BadRequestException(
        coded('PAYMENT_STATE_INVALID', 'This order was paid online.'),
      );
    }
    if (order.status !== OrderStatus.DELIVERED) {
      throw new BadRequestException(
        coded(
          'ORDER_STATUS_INVALID',
          'Cash can only be recorded on a delivered order.',
        ),
      );
    }
    const result = await this.orders.update(
      { id: order.id, paymentStatus: PaymentStatus.COD_PENDING },
      {
        paymentStatus: PaymentStatus.COD_COLLECTED,
        ...this.payments.earningsFor(order),
      },
    );
    if (!result.affected) {
      throw new BadRequestException(
        coded(
          'PAYMENT_STATE_INVALID',
          'Payment is already settled for this order.',
        ),
      );
    }
    return this.orders.findOneOrFail({ where: { id: order.id } });
  }

  private async cancel(
    id: number,
    by: CancelledBy,
    checkOwner: (order: Order) => void,
  ) {
    const { cancelled, wasPaidOnline, wasAwaitingPayment } =
      await this.dataSource.transaction(async (manager) => {
        const order = await manager.findOne(Order, {
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!order) {
          throw new NotFoundException('Order not found.');
        }
        checkOwner(order);
        const allowed =
          by === 'buyer'
            ? [OrderStatus.PENDING, OrderStatus.AWAITING_PAYMENT]
            : [OrderStatus.PENDING];
        if (!allowed.includes(order.status)) {
          throw new BadRequestException(
            coded(
              'ORDER_STATUS_INVALID',
              by === 'seller'
                ? 'Only a pending order can be rejected.'
                : 'Only a pending or unpaid order can be cancelled.',
            ),
          );
        }
        const wasAwaitingPayment =
          order.status === OrderStatus.AWAITING_PAYMENT;
        const wasPaidOnline =
          order.paymentMethod === PaymentMethod.ONLINE &&
          order.paymentStatus === PaymentStatus.PAID;
        return {
          cancelled: await cancelLockedOrder(manager, order, by),
          wasPaidOnline,
          wasAwaitingPayment,
        };
      });

    if (wasAwaitingPayment) {
      await this.payments.closeOpenAttempts(cancelled.id);
    }
    await this.notifyCancelled(cancelled, by, wasAwaitingPayment);
    if (!wasPaidOnline) {
      return cancelled;
    }
    // A paid online order gets its money back automatically.
    try {
      const refund = await this.payments.refundOrder(
        cancelled.id,
        toPaisa(cancelled.total),
        by === 'seller'
          ? 'Order rejected by the seller'
          : 'Order cancelled by the buyer',
        null,
      );
      const order = await this.orders.findOneOrFail({ where: { id } });
      return { ...order, refund };
    } catch (error) {
      this.logger.error(
        `Refund for cancelled order ${id} failed: ${(error as Error).message}`,
      );
      return { ...cancelled, refundError: (error as Error).message };
    }
  }

  private async moveStatus(
    order: Order,
    from: OrderStatus,
    to: OrderStatus,
    extra: Partial<Order> = {},
  ) {
    assertCanMove(from, to);
    if (order.status !== from) {
      throw new BadRequestException(
        coded(
          'ORDER_STATUS_INVALID',
          `Only a ${from} order can be marked ${to}.`,
        ),
      );
    }
    const result = await this.orders.update(
      { id: order.id, status: from },
      { status: to, ...extra },
    );
    if (!result.affected) {
      throw new ConflictException(
        coded(
          'ORDER_CHANGED',
          'This order changed in the meantime. Refresh and try again.',
        ),
      );
    }
    await this.notifications.notify(order.buyerId, {
      type: NotificationType.ORDER_STATUS,
      title: `Order #${order.id} ${to}`,
      body: STATUS_MESSAGES[to] ?? `Your order is now ${to}.`,
      link: `/orders/${order.id}`,
      data: { orderId: order.id, status: to },
    });
    return this.orders.findOneOrFail({ where: { id: order.id } });
  }

  private async notifyCancelled(
    order: Order,
    by: CancelledBy,
    wasAwaitingPayment: boolean,
  ) {
    const notice = {
      type: NotificationType.ORDER_CANCELLED,
      title: `Order #${order.id} cancelled`,
      link: `/orders/${order.id}`,
      data: { orderId: order.id, cancelledBy: by },
    };
    if (by === 'seller') {
      await this.notifications.notify(order.buyerId, {
        ...notice,
        body: 'The seller could not take this order. Any payment is refunded.',
      });
    } else if (!wasAwaitingPayment) {
      // The seller never saw an unpaid order, so there is nothing to tell them.
      await this.notifySeller(order.shopId, {
        ...notice,
        body: 'The buyer cancelled this order. Its stock is back on sale.',
        link: `/seller/orders/${order.id}`,
      });
    }
  }

  private async notifySeller(
    shopId: number,
    notice: Parameters<NotificationsService['notify']>[1],
  ) {
    const shop = await this.shops.findOne({ where: { id: shopId } });
    if (shop) {
      await this.notifications.notify(shop.sellerId, notice);
    }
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
    if (!order || order.status === OrderStatus.AWAITING_PAYMENT) {
      throw new NotFoundException('Order not found.');
    }
    const shop = await this.ownShop(sellerId);
    if (order.shopId !== shop.id) {
      throw new ForbiddenException(
        coded('NOT_OWNER', 'This order is not for your shop.'),
      );
    }
    return order;
  }
}
