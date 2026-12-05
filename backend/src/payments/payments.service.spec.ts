import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { OrderStatus } from '../common/enums/order-status.enum';
import { PaymentMethod } from '../common/enums/payment-method.enum';
import { RefundStatus } from '../common/enums/refund-status.enum';
import { TransactionStatus } from '../common/enums/transaction-status.enum';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  asRepo,
  config,
  dataSourceWith,
  mockManager,
  mockRepo,
} from '../../test/unit/mocks';
import { refusal } from '../../test/unit/errors';
import { PaymentsService } from './payments.service';
import { GatewayError } from './providers/sslcommerz.provider';

const BUYER = 7;

function setup() {
  const payments = mockRepo();
  const refunds = mockRepo();
  const orders = mockRepo();
  const orderItems = mockRepo();
  const users = mockRepo();
  const shops = mockRepo();
  const manager = mockManager();
  const provider = {
    name: 'test',
    isConfigured: jest.fn(() => true),
    createSession: jest.fn(),
    validate: jest.fn(),
    findByTranId: jest.fn(),
    refund: jest.fn(),
  };
  const service = new PaymentsService(
    asRepo(payments),
    asRepo(refunds),
    asRepo(orders),
    asRepo(orderItems),
    asRepo(users),
    provider,
    dataSourceWith(manager),
    {} as MailService,
    { notify: jest.fn() } as unknown as NotificationsService,
    asRepo(shops),
    { add: jest.fn() } as unknown as Queue,
    config() as unknown as ConfigService,
  );
  return {
    service,
    payments,
    refunds,
    orders,
    users,
    orderItems,
    manager,
    provider,
  };
}

const awaiting = (change: object = {}) => ({
  id: 5,
  buyerId: BUYER,
  status: OrderStatus.AWAITING_PAYMENT,
  paymentDueAt: new Date(Date.now() + 60_000),
  total: '1060.00',
  shipping: { recipientName: 'Ben' },
  ...change,
});

const verified = (change: object = {}) => ({
  valid: true,
  tranId: 'AQ-5-abcde',
  amountPaisa: 106000,
  currency: 'BDT',
  valId: 'VAL-1',
  bankTranId: 'BANK-1',
  method: 'card',
  status: 'VALID',
  raw: {},
  ...change,
});

describe('PaymentsService', () => {
  describe('starting a payment', () => {
    it('opens a gateway session for the order total, replacing older attempts', async () => {
      const { service, payments, orders, users, provider } = setup();
      orders.findOne.mockResolvedValue(awaiting());
      users.findOneOrFail.mockResolvedValue({ name: 'Ben', email: 'ben@test' });
      provider.createSession.mockResolvedValue({
        gatewayUrl: 'https://pay',
        raw: {},
      });
      const started = await service.startPayment(BUYER, 5);
      expect(payments.update).toHaveBeenCalledWith(
        { orderId: 5, status: TransactionStatus.INITIATED },
        expect.objectContaining({ status: TransactionStatus.CANCELLED }),
      );
      expect(provider.createSession).toHaveBeenCalledWith(
        expect.objectContaining({ amountPaisa: 106000, orderId: 5 }),
      );
      expect(started).toMatchObject({
        amount: '1060.00',
        gatewayUrl: 'https://pay',
      });
    });

    it.each([
      [
        'an order that is not waiting for payment',
        awaiting({ status: OrderStatus.PENDING }),
        '400 ORDER_STATUS_INVALID',
      ],
      [
        'after the deadline',
        awaiting({ paymentDueAt: new Date(Date.now() - 1) }),
        '400 PAYMENT_DEADLINE_PASSED',
      ],
      ['an order that is not yours', null, '404'],
    ])('refuses %s', async (_what, order, expected) => {
      const { service, orders } = setup();
      orders.findOne.mockResolvedValue(order);
      await expect(refusal(service.startPayment(BUYER, 5))).resolves.toBe(
        expected,
      );
    });

    it('says so when online payment is not set up', async () => {
      const { service, provider } = setup();
      provider.isConfigured.mockReturnValue(false);
      await expect(refusal(service.startPayment(BUYER, 5))).resolves.toBe(
        '503 ONLINE_PAYMENT_UNAVAILABLE',
      );
    });

    it('keeps a failed attempt on record when the gateway is down', async () => {
      const { service, payments, orders, users, provider } = setup();
      orders.findOne.mockResolvedValue(awaiting());
      users.findOneOrFail.mockResolvedValue({ name: 'Ben', email: 'ben@test' });
      provider.createSession.mockRejectedValue(new GatewayError('timeout'));
      await expect(refusal(service.startPayment(BUYER, 5))).resolves.toBe(
        '502 GATEWAY_UNAVAILABLE',
      );
      expect(payments.save).toHaveBeenLastCalledWith(
        expect.objectContaining({
          status: TransactionStatus.FAILED,
          failureReason: 'timeout',
        }),
      );
    });
  });

  describe('the success redirect', () => {
    it('ignores a redirect without the gateway ids', async () => {
      const { service, provider } = setup();
      await expect(
        service.handleSuccess({ tran_id: 'AQ-5-abcde' }),
      ).resolves.toMatchObject({
        outcome: 'failed',
      });
      expect(provider.validate).not.toHaveBeenCalled();
    });

    it.each([
      [
        'the gateway does not confirm it',
        verified({ valid: false }),
        'did not confirm',
      ],
      [
        'it names another transaction',
        verified({ tranId: 'AQ-6-zzzzz' }),
        'did not match',
      ],
    ])('rejects a payment when %s', async (_why, answer, message) => {
      const { service, provider, payments } = setup();
      provider.validate.mockResolvedValue(answer);
      const result = await service.handleSuccess({
        tran_id: 'AQ-5-abcde',
        val_id: 'VAL-1',
      });
      expect(result.outcome).toBe('failed');
      expect(result.message).toContain(message);
      expect(payments.findOne).not.toHaveBeenCalled();
    });

    it('marks the attempt failed when the amount is wrong', async () => {
      const { service, provider, payments, manager } = setup();
      provider.validate.mockResolvedValue(verified({ amountPaisa: 100 }));
      payments.findOne.mockResolvedValue({
        id: 1,
        orderId: 5,
        tranId: 'AQ-5-abcde',
        amountPaisa: 106000,
        currency: 'BDT',
      });
      const result = await service.handleSuccess({
        tran_id: 'AQ-5-abcde',
        val_id: 'VAL-1',
      });
      expect(result).toMatchObject({ outcome: 'failed', orderId: 5 });
      expect(payments.update).toHaveBeenCalledWith(
        expect.objectContaining({ id: 1 }),
        expect.objectContaining({ status: TransactionStatus.FAILED }),
      );
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('tells the buyer to wait when the gateway cannot be asked', async () => {
      const { service, provider } = setup();
      provider.validate.mockRejectedValue(new GatewayError('down'));
      const result = await service.handleSuccess({
        tran_id: 'AQ-5-abcde',
        val_id: 'VAL-1',
      });
      expect(result.message).toMatch(/could not confirm/);
    });
  });

  describe('refunds', () => {
    it('only retries a failed gateway refund', async () => {
      const { service, refunds } = setup();
      await expect(refusal(service.retryRefund(1))).resolves.toBe('404');
      refunds.findOne.mockResolvedValue({
        id: 1,
        status: RefundStatus.SUCCEEDED,
        method: 'gateway',
      });
      await expect(refusal(service.retryRefund(1))).resolves.toBe(
        '400 REFUND_NOT_RETRYABLE',
      );
      refunds.findOne.mockResolvedValue({
        id: 1,
        status: RefundStatus.FAILED,
        method: 'manual',
      });
      await expect(refusal(service.retryRefund(1))).resolves.toBe(
        '400 REFUND_NOT_RETRYABLE',
      );
    });

    it('will not retry once the return has another refund', async () => {
      const { service, refunds, manager, provider } = setup();
      const failed = {
        id: 1,
        paymentId: 2,
        returnId: 3,
        amountPaisa: 100,
        status: RefundStatus.FAILED,
        method: 'gateway',
      };
      refunds.findOne.mockResolvedValue(failed);
      manager.findOneOrFail.mockImplementation(() =>
        Promise.resolve({ ...failed }),
      );
      manager.count.mockResolvedValue(1);
      await expect(refusal(service.retryRefund(1))).resolves.toBe(
        '409 REFUND_EXISTS',
      );
      expect(provider.refund).not.toHaveBeenCalled();
    });

    it('needs a completed payment to refund an online order', async () => {
      const { service, orders } = setup();
      orders.findOneOrFail.mockResolvedValue({
        id: 5,
        paymentMethod: PaymentMethod.ONLINE,
      });
      await expect(
        refusal(service.refundOrder(5, 100, 'test', null)),
      ).resolves.toBe('400 PAYMENT_STATE_INVALID');
    });
  });

  describe('expiry', () => {
    it.each([
      ['a paid order', awaiting({ status: OrderStatus.PENDING })],
      ['an order still inside its deadline', awaiting()],
      ['a missing order', null],
    ])('skips %s', async (_what, order) => {
      const { service, orders, manager } = setup();
      orders.findOne.mockResolvedValue(order);
      await expect(service.expireOrder(5)).resolves.toBe('skipped');
      expect(manager.save).not.toHaveBeenCalled();
    });
  });
});
