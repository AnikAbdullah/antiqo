import { ConfigService } from '@nestjs/config';
import { OrderStatus } from '../common/enums/order-status.enum';
import { PaymentMethod } from '../common/enums/payment-method.enum';
import { PaymentStatus } from '../common/enums/payment-status.enum';
import { ReturnStatus } from '../common/enums/return-status.enum';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PaymentsService } from '../payments/payments.service';
import { asRepo, config, mockRepo } from '../../test/unit/mocks';
import { refusal } from '../../test/unit/errors';
import { ReturnsService } from './returns.service';

const DAY = 24 * 60 * 60 * 1000;
const BUYER = 7;

const delivered = (daysAgo: number, change: object = {}) => ({
  id: 5,
  buyerId: BUYER,
  status: OrderStatus.DELIVERED,
  deliveredAt: new Date(Date.now() - daysAgo * DAY),
  updatedAt: new Date(),
  paymentMethod: PaymentMethod.ONLINE,
  paymentStatus: PaymentStatus.PAID,
  total: '1060.00',
  ...change,
});

function setup() {
  const returns = mockRepo();
  const orders = mockRepo();
  const users = mockRepo();
  const refundOrder = jest.fn().mockResolvedValue({ id: 1 });
  const service = new ReturnsService(
    asRepo(returns),
    asRepo(orders),
    asRepo(users),
    { sendReturnUpdate: jest.fn() } as unknown as MailService,
    { refundOrder } as unknown as PaymentsService,
    {
      notify: jest.fn(),
      notifyAdmins: jest.fn(),
    } as unknown as NotificationsService,
    config({ RETURN_WINDOW_DAYS: '7' }) as unknown as ConfigService,
  );
  return { service, returns, orders, refundOrder };
}

const request = (s: ReturnsService, buyer = BUYER) =>
  s.create(buyer, { orderId: 5, reason: '  Arrived broken.  ' });

describe('ReturnsService', () => {
  describe('requesting a return', () => {
    it('accepts one within the window after delivery', async () => {
      const { service, returns, orders } = setup();
      orders.findOne.mockResolvedValue(delivered(6));
      await expect(refusal(request(service))).resolves.toBe('allowed');
      expect(returns.save).toHaveBeenCalledWith({
        orderId: 5,
        reason: 'Arrived broken.',
      });
    });

    it.each([
      ["someone else's order", delivered(1), 8, '403 NOT_OWNER'],
      [
        'an order not delivered yet',
        delivered(1, { status: OrderStatus.SHIPPED }),
        BUYER,
        '400 ORDER_STATUS_INVALID',
      ],
      ['after the window', delivered(8), BUYER, '400 RETURN_WINDOW_CLOSED'],
    ])('refuses %s', async (_what, order, buyer, expected) => {
      const { service, orders } = setup();
      orders.findOne.mockResolvedValue(order);
      await expect(refusal(request(service, buyer))).resolves.toBe(expected);
    });

    it('allows one return per order', async () => {
      const { service, returns, orders } = setup();
      orders.findOne.mockResolvedValue(delivered(1));
      returns.findOne.mockResolvedValue({ id: 1 });
      await expect(refusal(request(service))).resolves.toBe(
        '409 RETURN_EXISTS',
      );
    });
  });

  describe('inspecting', () => {
    it('only inspects a requested return', async () => {
      const { service, returns } = setup();
      returns.findOne.mockResolvedValue({
        id: 1,
        status: ReturnStatus.INSPECTED,
      });
      await expect(
        refusal(service.inspect(1, { resaleFit: true })),
      ).resolves.toBe('400 RETURN_STATUS_INVALID');
    });
  });

  describe('refunding', () => {
    const inspected = { id: 1, orderId: 5, status: ReturnStatus.INSPECTED };

    it('refunds through PaymentsService, tied to the return', async () => {
      const { service, returns, orders, refundOrder } = setup();
      returns.findOne.mockResolvedValue(inspected);
      returns.findOneOrFail.mockResolvedValue({
        ...inspected,
        status: ReturnStatus.REFUNDED,
      });
      orders.findOne.mockResolvedValue(delivered(1));
      await service.recordRefund(1, { amount: 1000.5 });
      expect(refundOrder).toHaveBeenCalledWith(5, 100050, 'Return #1', 1);
    });

    it.each([
      [
        'a return not inspected yet',
        { status: ReturnStatus.REQUESTED },
        {},
        100,
        '400 RETURN_STATUS_INVALID',
      ],
      [
        'cash not collected yet',
        {},
        {
          paymentMethod: PaymentMethod.COD,
          paymentStatus: PaymentStatus.COD_PENDING,
        },
        100,
        '400 PAYMENT_STATE_INVALID',
      ],
      [
        'an order already refunded',
        {},
        { paymentStatus: PaymentStatus.REFUNDED },
        100,
        '400 PAYMENT_STATE_INVALID',
      ],
      ['nothing', {}, {}, 0, '400 REFUND_AMOUNT_INVALID'],
      ['more than was paid', {}, {}, 1060.01, '400 REFUND_AMOUNT_INVALID'],
    ])(
      'refuses to refund %s',
      async (_what, record, order, amount, expected) => {
        const { service, returns, orders, refundOrder } = setup();
        returns.findOne.mockResolvedValue({ ...inspected, ...record });
        orders.findOne.mockResolvedValue(delivered(1, order));
        await expect(
          refusal(service.recordRefund(1, { amount })),
        ).resolves.toBe(expected);
        expect(refundOrder).not.toHaveBeenCalled();
      },
    );
  });
});
