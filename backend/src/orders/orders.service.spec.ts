import { ApprovalStatus } from '../common/enums/approval-status.enum';
import { OfferStatus } from '../common/enums/offer-status.enum';
import { OrderStatus } from '../common/enums/order-status.enum';
import { PaymentMethod } from '../common/enums/payment-method.enum';
import { PaymentStatus } from '../common/enums/payment-status.enum';
import { ProductStatus } from '../common/enums/product-status.enum';
import { UserStatus } from '../common/enums/user-status.enum';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { Offer } from '../offers/entities/offer.entity';
import { PaymentsService } from '../payments/payments.service';
import { Product } from '../products/entities/product.entity';
import { SettingsService } from '../settings/settings.service';
import { Shop } from '../shops/entities/shop.entity';
import {
  asRepo,
  dataSourceWith,
  mockManager,
  mockRepo,
} from '../../test/unit/mocks';
import { refusal } from '../../test/unit/errors';
import { Order } from './entities/order.entity';
import { OrdersService } from './orders.service';

const BUYER = 7;
const SELLER = 20;
interface TestShop {
  id: number;
  sellerId: number;
  approvalStatus: ApprovalStatus;
  deletedAt: Date | null;
  seller: { status: UserStatus };
}
const openShop = (id = 1): TestShop => ({
  id,
  sellerId: SELLER,
  approvalStatus: ApprovalStatus.APPROVED,
  deletedAt: null,
  seller: { status: UserStatus.ACTIVE },
});
const product = (change: Partial<Product> = {}) =>
  ({
    id: 3,
    shopId: 1,
    title: 'Teak Chair',
    price: '1000.00',
    stock: 2,
    status: ProductStatus.ACTIVE,
    deletedAt: null,
    ...change,
  }) as Product;

function setup() {
  const orders = mockRepo();
  const orderItems = mockRepo();
  const cartItems = mockRepo();
  const addresses = mockRepo();
  const shops = mockRepo();
  const users = mockRepo();
  const manager = mockManager();
  const payments = {
    assertOnlineAvailable: jest.fn(),
    earningsFor: jest.fn(() => ({
      commission: '100.00',
      sellerEarnings: '900.00',
    })),
    refundOrder: jest.fn(),
    closeOpenAttempts: jest.fn(),
  };
  const notify = jest.fn();
  const service = new OrdersService(
    asRepo(orders),
    asRepo(orderItems),
    asRepo(cartItems),
    asRepo(addresses),
    asRepo(shops),
    asRepo(users),
    dataSourceWith(manager),
    { sendOrderConfirmation: jest.fn() } as unknown as MailService,
    { getDeliveryFee: () => Promise.resolve(60) } as unknown as SettingsService,
    payments as unknown as PaymentsService,
    { notify } as unknown as NotificationsService,
  );
  addresses.findOne.mockResolvedValue({
    id: 1,
    recipientName: 'Ben',
    city: 'Dhaka',
  });
  shops.findOne.mockResolvedValue(openShop());
  return {
    service,
    orders,
    cartItems,
    addresses,
    shops,
    manager,
    payments,
    notify,
  };
}

// The products and offers checkout will find, by entity.
function stock(
  manager: ReturnType<typeof mockManager>,
  products: Product[],
  offers: Partial<Offer>[] = [],
  shops: TestShop[] = [openShop()],
) {
  manager.findOne.mockImplementation(
    (entity: unknown, { where }: { where: { id: number } }) =>
      Promise.resolve(
        entity === Product
          ? (products.find((p) => p.id === where.id) ?? null)
          : entity === Offer
            ? (offers.find((o) => o.id === where.id) ?? null)
            : null,
      ),
  );
  manager.findOneOrFail.mockImplementation(
    (entity: unknown, { where }: { where: { id: number } }) =>
      entity === Shop
        ? Promise.resolve(shops.find((s) => s.id === where.id))
        : Promise.reject(new Error('unexpected')),
  );
}

const checkoutCod = (s: OrdersService) => s.checkout(BUYER, { addressId: 1 });

describe('OrdersService', () => {
  describe('checkout', () => {
    it('needs one of your addresses and a non-empty cart', async () => {
      const { service, addresses, cartItems } = setup();
      cartItems.find.mockResolvedValue([]);
      await expect(refusal(checkoutCod(service))).resolves.toBe(
        '400 CART_EMPTY',
      );
      addresses.findOne.mockResolvedValue(null);
      await expect(refusal(checkoutCod(service))).resolves.toBe('404');
    });

    it('checks the gateway is set up before an online order', async () => {
      const { service, payments, cartItems } = setup();
      cartItems.find.mockResolvedValue([]);
      await refusal(
        service.checkout(BUYER, {
          addressId: 1,
          paymentMethod: PaymentMethod.ONLINE,
        }),
      );
      expect(payments.assertOnlineAvailable).toHaveBeenCalled();
      await refusal(checkoutCod(service));
      expect(payments.assertOnlineAvailable).toHaveBeenCalledTimes(1);
    });

    it('takes the stock, prices accepted offers and uses them up', async () => {
      const { service, cartItems, manager } = setup();
      const chair = product();
      const lamp = product({ id: 4, price: '500.00', stock: 1 });
      const offer = {
        id: 9,
        buyerId: BUYER,
        productId: 4,
        quantity: 1,
        price: '400.00',
        status: OfferStatus.ACCEPTED,
        expiresAt: new Date(Date.now() + 60_000),
      };
      cartItems.find.mockResolvedValue([
        { productId: 3, quantity: 2, offerId: null },
        { productId: 4, quantity: 1, offerId: 9 },
      ]);
      stock(manager, [chair, lamp], [offer]);

      const placed = await checkoutCod(service);

      expect(placed).toMatchObject({
        itemsTotal: '2400.00',
        deliveryFee: '60.00',
        total: '2460.00',
      });
      expect(chair.stock).toBe(0);
      expect(lamp.stock).toBe(0);
      expect(offer.status).toBe(OfferStatus.USED);
      expect(manager.remove).toHaveBeenCalled();
    });

    it.each([
      [
        'more than is left',
        [product({ stock: 1 })],
        [openShop()],
        '409 STOCK_INSUFFICIENT',
      ],
      [
        'a product no longer on sale',
        [product({ status: ProductStatus.HIDDEN })],
        [openShop()],
        '409 PRODUCT_UNAVAILABLE',
      ],
      [
        'from a shop that closed',
        [product()],
        [{ ...openShop(), deletedAt: new Date() }],
        '409 PRODUCT_UNAVAILABLE',
      ],
    ])('refuses %s', async (_what, products, shops, expected) => {
      const { service, cartItems, manager } = setup();
      cartItems.find.mockResolvedValue([
        { productId: 3, quantity: 2, offerId: null },
      ]);
      stock(manager, products, [], shops);
      await expect(refusal(checkoutCod(service))).resolves.toBe(expected);
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('refuses items from two shops', async () => {
      const { service, cartItems, manager } = setup();
      cartItems.find.mockResolvedValue([
        { productId: 3, quantity: 1, offerId: null },
        { productId: 4, quantity: 1, offerId: null },
      ]);
      stock(
        manager,
        [product(), product({ id: 4, shopId: 2 })],
        [],
        [openShop(1), openShop(2)],
      );
      await expect(refusal(checkoutCod(service))).resolves.toBe(
        '400 CART_SINGLE_SHOP',
      );
    });
  });

  describe('moving an order on', () => {
    const order = (change: Partial<Order> = {}) => ({
      id: 5,
      buyerId: BUYER,
      shopId: 1,
      status: OrderStatus.PENDING,
      ...change,
    });

    it('confirms a pending order of your shop and tells the buyer', async () => {
      const { service, orders, notify } = setup();
      orders.findOne.mockResolvedValue(order());
      orders.findOneOrFail.mockResolvedValue(
        order({ status: OrderStatus.CONFIRMED }),
      );
      await service.confirmOrder(SELLER, 5);
      expect(orders.update).toHaveBeenCalledWith(
        { id: 5, status: OrderStatus.PENDING },
        { status: OrderStatus.CONFIRMED },
      );
      expect(notify).toHaveBeenCalledWith(
        BUYER,
        expect.objectContaining({ title: 'Order #5 confirmed' }),
      );
    });

    it('refuses a step out of order', async () => {
      const { service, orders } = setup();
      orders.findOne.mockResolvedValue(order());
      await expect(refusal(service.markShipped(SELLER, 5))).resolves.toBe(
        '400 ORDER_STATUS_INVALID',
      );
    });

    it('answers ORDER_CHANGED when another request moved it first', async () => {
      const { service, orders } = setup();
      orders.findOne.mockResolvedValue(order());
      orders.update.mockResolvedValue({ affected: 0 });
      await expect(refusal(service.confirmOrder(SELLER, 5))).resolves.toBe(
        '409 ORDER_CHANGED',
      );
    });

    it("hides unpaid orders from the seller and refuses another shop's", async () => {
      const { service, orders, shops } = setup();
      orders.findOne.mockResolvedValue(
        order({ status: OrderStatus.AWAITING_PAYMENT }),
      );
      await expect(refusal(service.getForSeller(SELLER, 5))).resolves.toBe(
        '404',
      );
      orders.findOne.mockResolvedValue(order());
      shops.findOne.mockResolvedValue({ ...openShop(2) });
      await expect(refusal(service.confirmOrder(SELLER, 5))).resolves.toBe(
        '403 NOT_OWNER',
      );
    });
  });

  describe('cancelling', () => {
    const locked = (
      manager: ReturnType<typeof mockManager>,
      change: Partial<Order>,
    ) =>
      manager.findOne.mockResolvedValue({
        id: 5,
        buyerId: BUYER,
        shopId: 1,
        status: OrderStatus.PENDING,
        paymentMethod: PaymentMethod.COD,
        ...change,
      });

    it.each([
      [OrderStatus.PENDING, 'allowed'],
      [OrderStatus.AWAITING_PAYMENT, 'allowed'],
      [OrderStatus.CONFIRMED, '400 ORDER_STATUS_INVALID'],
    ])('lets a buyer cancel a %s order: %s', async (status, expected) => {
      const { service, manager } = setup();
      locked(manager, { status });
      await expect(refusal(service.cancelByBuyer(BUYER, 5))).resolves.toBe(
        expected,
      );
    });

    it("treats another buyer's order as missing", async () => {
      const { service, manager } = setup();
      locked(manager, {});
      await expect(refusal(service.cancelByBuyer(8, 5))).resolves.toBe('404');
    });

    it('lets the seller reject only a pending order of their own shop', async () => {
      const { service, manager, shops } = setup();
      locked(manager, { status: OrderStatus.AWAITING_PAYMENT });
      await expect(refusal(service.rejectOrder(SELLER, 5))).resolves.toBe(
        '400 ORDER_STATUS_INVALID',
      );
      locked(manager, { shopId: 2 });
      await expect(refusal(service.rejectOrder(SELLER, 5))).resolves.toBe(
        '403 NOT_OWNER',
      );
      shops.findOne.mockResolvedValue(openShop());
      locked(manager, {});
      await expect(refusal(service.rejectOrder(SELLER, 5))).resolves.toBe(
        'allowed',
      );
    });

    it('refunds a paid online order automatically', async () => {
      const { service, manager, payments, orders } = setup();
      locked(manager, {
        paymentMethod: PaymentMethod.ONLINE,
        paymentStatus: PaymentStatus.PAID,
        total: '1060.00',
      });
      manager.save.mockImplementation((o: object) => Promise.resolve(o));
      orders.findOneOrFail.mockResolvedValue({ id: 5 });
      await service.cancelByBuyer(BUYER, 5);
      expect(payments.refundOrder).toHaveBeenCalledWith(
        5,
        106000,
        'Order cancelled by the buyer',
        null,
      );
    });
  });

  describe('cash on delivery', () => {
    const delivered = {
      id: 5,
      shopId: 1,
      status: OrderStatus.DELIVERED,
      paymentMethod: PaymentMethod.COD,
      itemsTotal: '1000.00',
    };

    it('records the cash once, on a delivered cash order', async () => {
      const { service, orders } = setup();
      orders.findOne.mockResolvedValue(delivered);
      orders.findOneOrFail.mockResolvedValue(delivered);
      await service.recordCod(SELLER, 5);
      expect(orders.update).toHaveBeenCalledWith(
        { id: 5, paymentStatus: PaymentStatus.COD_PENDING },
        {
          paymentStatus: PaymentStatus.COD_COLLECTED,
          commission: '100.00',
          sellerEarnings: '900.00',
        },
      );
      orders.update.mockResolvedValue({ affected: 0 });
      await expect(refusal(service.recordCod(SELLER, 5))).resolves.toBe(
        '400 PAYMENT_STATE_INVALID',
      );
    });

    it('refuses an online order or one not delivered', async () => {
      const { service, orders } = setup();
      orders.findOne.mockResolvedValue({
        ...delivered,
        paymentMethod: PaymentMethod.ONLINE,
      });
      await expect(refusal(service.recordCod(SELLER, 5))).resolves.toBe(
        '400 PAYMENT_STATE_INVALID',
      );
      orders.findOne.mockResolvedValue({
        ...delivered,
        status: OrderStatus.SHIPPED,
      });
      await expect(refusal(service.recordCod(SELLER, 5))).resolves.toBe(
        '400 ORDER_STATUS_INVALID',
      );
    });
  });
});
