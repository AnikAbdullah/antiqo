import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import {
  DataSource,
  EntityManager,
  In,
  LessThan,
  Not,
  Repository,
} from 'typeorm';
import { pageWindow } from '../common/dto/pagination-query.dto';
import { OrderStatus } from '../common/enums/order-status.enum';
import { PaymentMethod } from '../common/enums/payment-method.enum';
import { PaymentStatus } from '../common/enums/payment-status.enum';
import { RefundStatus } from '../common/enums/refund-status.enum';
import { TransactionStatus } from '../common/enums/transaction-status.enum';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { fromPaisa, toPaisa } from '../common/utils/money.util';
import { createToken } from '../common/utils/token.util';
import { MailService } from '../mail/mail.service';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { currentRequestId } from '../common/logging/request-context';
import { PAYMENTS_QUEUE } from '../queue/queues';
import { withTimeout } from '../queue/with-timeout';
import { Shop } from '../shops/entities/shop.entity';
import { Order } from '../orders/entities/order.entity';
import { OrderItem } from '../orders/entities/order-item.entity';
import { cancelLockedOrder } from '../orders/order-release';
import { User } from '../users/entities/user.entity';
import {
  closeRefundedReturn,
  returnUpdateNotice,
} from '../returns/close-refunded-return';
import { ReturnStatus } from '../common/enums/return-status.enum';
import { splitEarnings } from './commission';
import { PaymentsQueryDto, RefundsQueryDto } from './dto/payments-query.dto';
import { Payment } from './entities/payment.entity';
import { Refund } from './entities/refund.entity';
import { PAYMENT_PROVIDER } from './providers/payment-provider.interface';
import type {
  PaymentProvider,
  VerifiedPayment,
} from './providers/payment-provider.interface';
import { GatewayError } from './providers/sslcommerz.provider';
import { coded } from '../common/errors/error-codes';

export type PaymentOutcome = 'paid' | 'failed' | 'cancelled';

// What happened when an overdue order was looked at. 'retry' means the
// gateway could not be asked whether it was paid.
export type ExpiryOutcome = 'expired' | 'paid' | 'retry' | 'skipped';

export const EXPIRE_ORDER_JOB = 'expire-order';

export interface CallbackResult {
  outcome: PaymentOutcome;
  orderId: number | null;
  message: string;
}

// Orders this far past their deadline are expired even if the gateway
// cannot be asked whether they were paid.
const FORCE_EXPIRE_AFTER_MS = 60 * 60 * 1000;

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly expiryMinutes: number;
  private readonly commissionPercent: number;

  constructor(
    @InjectRepository(Payment)
    private readonly payments: Repository<Payment>,
    @InjectRepository(Refund)
    private readonly refunds: Repository<Refund>,
    @InjectRepository(Order)
    private readonly orders: Repository<Order>,
    @InjectRepository(OrderItem)
    private readonly orderItems: Repository<OrderItem>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @Inject(PAYMENT_PROVIDER)
    private readonly provider: PaymentProvider,
    private readonly dataSource: DataSource,
    private readonly mail: MailService,
    private readonly notifications: NotificationsService,
    @InjectRepository(Shop)
    private readonly shops: Repository<Shop>,
    @InjectQueue(PAYMENTS_QUEUE)
    private readonly queue: Queue,
    config: ConfigService,
  ) {
    this.expiryMinutes = Number(config.get('PAYMENT_EXPIRY_MINUTES') ?? 30);
    this.commissionPercent = Number(config.get('COMMISSION_PERCENT') ?? 10);
  }

  // ---------- starting a payment

  assertOnlineAvailable() {
    if (!this.provider.isConfigured()) {
      throw new ServiceUnavailableException(
        coded(
          'ONLINE_PAYMENT_UNAVAILABLE',
          'Online payment is not set up on this server. Choose cash on delivery.',
        ),
      );
    }
  }

  paymentDeadline() {
    return new Date(Date.now() + this.expiryMinutes * 60 * 1000);
  }

  earningsFor(order: Pick<Order, 'itemsTotal'>) {
    return splitEarnings(order.itemsTotal, this.commissionPercent);
  }

  // Opens a gateway session for an order that is waiting for payment. Any
  // earlier unfinished attempt for the same order is cancelled first.
  async startPayment(buyerId: number, orderId: number) {
    this.assertOnlineAvailable();
    const order = await this.orders.findOne({
      where: { id: orderId, buyerId },
    });
    if (!order) {
      throw new NotFoundException('Order not found.');
    }
    if (order.status !== OrderStatus.AWAITING_PAYMENT) {
      throw new BadRequestException(
        coded('ORDER_STATUS_INVALID', 'This order is not waiting for payment.'),
      );
    }
    if (!order.paymentDueAt || order.paymentDueAt.getTime() <= Date.now()) {
      throw new BadRequestException(
        coded(
          'PAYMENT_DEADLINE_PASSED',
          'The time to pay for this order has run out.',
        ),
      );
    }

    await this.payments.update(
      { orderId, status: TransactionStatus.INITIATED },
      {
        status: TransactionStatus.CANCELLED,
        failureReason: 'Replaced by a new attempt',
      },
    );

    const amountPaisa = toPaisa(order.total);
    const payment = await this.payments.save(
      this.payments.create({
        orderId,
        provider: this.provider.name,
        tranId: `AQ-${orderId}-${createToken(5)}`,
        amountPaisa,
        currency: 'BDT',
      }),
    );

    const [buyer, items] = await Promise.all([
      this.users.findOneOrFail({ where: { id: buyerId } }),
      this.orderItems.find({ where: { orderId }, order: { id: 'ASC' } }),
    ]);

    try {
      const session = await this.provider.createSession({
        tranId: payment.tranId,
        amountPaisa,
        orderId,
        productName: items
          .map((item) => item.productTitle ?? `Item ${item.productId}`)
          .join(', '),
        itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
        customer: {
          name: order.shipping.recipientName || buyer.name,
          email: buyer.email,
          phone: order.shipping.phone ?? '',
          line1: order.shipping.line1 ?? '',
          city: order.shipping.city ?? '',
          postalCode: order.shipping.postalCode ?? '',
        },
      });
      payment.gatewayUrl = session.gatewayUrl;
      payment.gatewayResponse = session.raw;
      await this.payments.save(payment);
    } catch (error) {
      payment.status = TransactionStatus.FAILED;
      payment.failureReason = (error as Error).message.slice(0, 255);
      await this.payments.save(payment);
      if (error instanceof GatewayError) {
        throw new BadGatewayException(
          coded(
            'GATEWAY_UNAVAILABLE',
            'The payment gateway is not available right now. Try again in a moment.',
          ),
        );
      }
      throw error;
    }

    return {
      paymentId: payment.id,
      tranId: payment.tranId,
      amount: fromPaisa(amountPaisa),
      currency: payment.currency,
      gatewayUrl: payment.gatewayUrl,
      payBy: order.paymentDueAt,
    };
  }

  // ---------- gateway callbacks

  // The browser was sent back to our success URL. The form fields it carries
  // are not trusted: the payment only counts once the gateway's validation
  // API confirms it server-to-server.
  async handleSuccess(
    fields: Record<string, unknown>,
  ): Promise<CallbackResult> {
    const valId = text(fields.val_id);
    const claimedTranId = text(fields.tran_id);
    if (!valId || !claimedTranId) {
      return this.rejected(null, 'The payment details were incomplete.');
    }
    let verified: VerifiedPayment;
    try {
      verified = await this.provider.validate(valId);
    } catch (error) {
      this.logger.error(
        `Could not validate ${claimedTranId}: ${(error as Error).message}`,
      );
      const payment = await this.payments.findOne({
        where: { tranId: claimedTranId },
      });
      return this.rejected(
        payment?.orderId ?? null,
        'We could not confirm the payment with the gateway yet. If money was taken, the order updates automatically within a few minutes.',
      );
    }
    return this.applyVerified(verified, claimedTranId);
  }

  async handleFailure(
    fields: Record<string, unknown>,
    outcome: 'failed' | 'cancelled',
  ): Promise<CallbackResult> {
    const tranId = text(fields.tran_id);
    const payment = tranId
      ? await this.payments.findOne({ where: { tranId } })
      : null;
    if (payment) {
      // Only an unfinished attempt is touched, and the order stays open so
      // the buyer can try again before the deadline.
      await this.payments.update(
        { id: payment.id, status: TransactionStatus.INITIATED },
        {
          status:
            outcome === 'cancelled'
              ? TransactionStatus.CANCELLED
              : TransactionStatus.FAILED,
          failureReason: (
            text(fields.error) ??
            (outcome === 'cancelled' ? 'Cancelled by buyer' : 'Payment failed')
          ).slice(0, 255),
        },
      );
    }
    return {
      outcome,
      orderId: payment?.orderId ?? null,
      message:
        outcome === 'cancelled'
          ? 'Payment was cancelled. You can try again from your order before it expires.'
          : 'Payment did not go through. You can try again from your order before it expires.',
    };
  }

  // Instant Payment Notification: the gateway's own server-to-server call.
  // Needs a public URL (a tunnel when running locally). Repeats are harmless.
  async handleIpn(fields: Record<string, unknown>) {
    const valId = text(fields.val_id);
    if (!valId) {
      const tranId = text(fields.tran_id);
      if (tranId && /FAILED|CANCELLED/i.test(text(fields.status) ?? '')) {
        await this.handleFailure(fields, 'failed');
      }
      return { received: true };
    }
    const verified = await this.provider.validate(valId);
    await this.applyVerified(verified, text(fields.tran_id));
    return { received: true };
  }

  private async applyVerified(
    verified: VerifiedPayment,
    claimedTranId: string | null,
  ): Promise<CallbackResult> {
    if (!verified.valid || !verified.tranId) {
      this.logger.warn(
        `Rejected payment callback: gateway status ${verified.status}`,
      );
      return this.rejected(null, 'The gateway did not confirm this payment.');
    }
    if (claimedTranId && claimedTranId !== verified.tranId) {
      this.logger.warn(
        `Rejected payment callback: claimed ${claimedTranId}, gateway says ${verified.tranId}`,
      );
      return this.rejected(null, 'The payment details did not match.');
    }

    const payment = await this.payments.findOne({
      where: { tranId: verified.tranId },
    });
    if (!payment) {
      return this.rejected(null, 'Unknown payment.');
    }
    if (
      verified.currency !== payment.currency ||
      verified.amountPaisa !== payment.amountPaisa
    ) {
      this.logger.warn(
        `Payment ${payment.tranId}: expected ${payment.amountPaisa} ${payment.currency}, gateway says ${verified.amountPaisa} ${verified.currency}`,
      );
      await this.payments.update(
        { id: payment.id, status: In(UNSETTLED) },
        {
          status: TransactionStatus.FAILED,
          failureReason: 'Amount or currency did not match the order',
        },
      );
      return this.rejected(
        payment.orderId,
        'The amount paid did not match the order.',
      );
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const locked = await manager.findOneOrFail(Payment, {
        where: { id: payment.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!UNSETTLED.includes(locked.status)) {
        return { newlyPaid: false, lateRefund: false };
      }
      const order = await manager.findOneOrFail(Order, {
        where: { id: locked.orderId },
        lock: { mode: 'pessimistic_write' },
      });

      locked.status = TransactionStatus.SUCCEEDED;
      locked.valId = verified.valId;
      locked.bankTranId = verified.bankTranId;
      locked.method = verified.method;
      locked.gatewayResponse = verified.raw;
      locked.failureReason = null;
      locked.paidAt = new Date();
      await manager.save(locked);

      if (order.status !== OrderStatus.AWAITING_PAYMENT) {
        // Money arrived after the order expired, was cancelled, or was
        // already paid by another attempt: it has to go back.
        return { newlyPaid: false, lateRefund: true };
      }
      order.status = OrderStatus.PENDING;
      order.paymentStatus = PaymentStatus.PAID;
      order.paymentDueAt = null;
      Object.assign(order, this.earningsFor(order));
      await manager.save(order);
      await manager.update(
        Payment,
        { orderId: order.id, status: TransactionStatus.INITIATED },
        {
          status: TransactionStatus.CANCELLED,
          failureReason: 'Order paid by another attempt',
        },
      );
      return { newlyPaid: true, lateRefund: false };
    });

    if (result.lateRefund) {
      this.logger.warn(
        `Payment ${payment.tranId} arrived for order ${payment.orderId} that no longer needs it; refunding.`,
      );
      await this.refundPayment(
        payment.id,
        payment.amountPaisa,
        'Payment arrived after the order was closed',
        null,
      ).catch((error: Error) =>
        this.logger.error(
          `Automatic refund for ${payment.tranId} failed: ${error.message}`,
        ),
      );
      return {
        outcome: 'failed',
        orderId: payment.orderId,
        message:
          'This order had already closed, so the payment is being refunded.',
      };
    }
    if (result.newlyPaid) {
      await this.notifyPaid(payment.orderId);
    }
    return {
      outcome: 'paid',
      orderId: payment.orderId,
      message: `Payment received. Order #${payment.orderId} is now with the seller.`,
    };
  }

  private rejected(orderId: number | null, message: string): CallbackResult {
    return { outcome: 'failed', orderId, message };
  }

  private async notifyPaid(orderId: number) {
    const order = await this.orders.findOne({ where: { id: orderId } });
    const buyer = order
      ? await this.users.findOne({ where: { id: order.buyerId } })
      : null;
    if (order && buyer) {
      await this.mail.sendOrderConfirmation(buyer.email, order.id, order.total);
    }
    if (!order) {
      return;
    }
    await this.notifications.notify(order.buyerId, {
      type: NotificationType.PAYMENT_CONFIRMED,
      title: `Payment received for order #${order.id}`,
      body: `We received ৳${order.total}. The seller will confirm your order next.`,
      link: `/orders/${order.id}`,
      data: { orderId: order.id },
    });
    const shop = await this.shops.findOne({ where: { id: order.shopId } });
    if (shop) {
      await this.notifications.notify(shop.sellerId, {
        type: NotificationType.ORDER_PLACED,
        title: `New paid order #${order.id}`,
        body: `An order for ৳${order.total} was paid online and is waiting for you to confirm.`,
        link: `/seller/orders/${order.id}`,
        data: { orderId: order.id },
      });
    }
  }

  // ---------- expiry

  // Unpaid online orders are cancelled after PAYMENT_EXPIRY_MINUTES and their
  // stock released. Each order gets a delayed job on the payments queue that
  // runs when its deadline passes (PaymentsProcessor). Before giving up, the
  // gateway is asked once more in case the buyer paid but never came back to
  // our success page.
  async scheduleExpiry(order: Pick<Order, 'id' | 'paymentDueAt'>) {
    if (!order.paymentDueAt) {
      return;
    }
    const delay = Math.max(0, order.paymentDueAt.getTime() - Date.now());
    try {
      await withTimeout(
        this.queue.add(
          EXPIRE_ORDER_JOB,
          { orderId: order.id, requestId: currentRequestId() },
          // A second past the deadline; one job per order.
          { delay: delay + 1000, jobId: `${EXPIRE_ORDER_JOB}-${order.id}` },
        ),
        2000,
      );
    } catch (error) {
      // The sweep below still expires it, a few minutes later.
      this.logger.warn(
        `Order ${order.id}: could not schedule payment expiry (${(error as Error).message}).`,
      );
    }
  }

  // Run by the delayed job.
  async expireOrder(orderId: number): Promise<ExpiryOutcome> {
    const order = await this.orders.findOne({ where: { id: orderId } });
    if (
      !order ||
      order.status !== OrderStatus.AWAITING_PAYMENT ||
      !order.paymentDueAt ||
      order.paymentDueAt.getTime() > Date.now()
    ) {
      return 'skipped';
    }
    return this.expire(order);
  }

  // A safety net for orders whose job was lost (Redis was down or emptied)
  // and for orders created before the queue existed, such as seeded ones.
  @Cron(CronExpression.EVERY_5_MINUTES, {
    name: 'expire-unpaid-orders',
    waitForCompletion: true,
  })
  async expireOverdue() {
    const overdue = await this.orders.find({
      where: {
        status: OrderStatus.AWAITING_PAYMENT,
        paymentDueAt: LessThan(new Date()),
      },
      order: { paymentDueAt: 'ASC' },
      take: 50,
    });
    let expired = 0;
    for (const order of overdue) {
      if ((await this.expire(order)) === 'expired') {
        expired++;
      }
    }
    if (expired > 0) {
      this.logger.log(`Expired ${expired} unpaid order(s).`);
    }
    return expired;
  }

  private async expire(order: Order): Promise<ExpiryOutcome> {
    const outcome = await this.expireOne(order);
    if (outcome === 'expired') {
      await this.notifications.notify(order.buyerId, {
        type: NotificationType.ORDER_CANCELLED,
        title: `Order #${order.id} cancelled`,
        body: 'Payment was not received in time, so the items went back on sale.',
        link: `/orders/${order.id}`,
        data: { orderId: order.id, cancelledBy: 'system' },
      });
    }
    return outcome;
  }

  private async expireOne(order: Order): Promise<ExpiryOutcome> {
    if (this.provider.isConfigured()) {
      const attempts = await this.payments.find({
        where: { orderId: order.id },
      });
      for (const attempt of attempts) {
        try {
          const found = await this.provider.findByTranId(attempt.tranId);
          if (found) {
            await this.applyVerified(found, attempt.tranId);
            return 'paid';
          }
        } catch (error) {
          const overdueMs = Date.now() - (order.paymentDueAt?.getTime() ?? 0);
          if (overdueMs < FORCE_EXPIRE_AFTER_MS) {
            this.logger.warn(
              `Order ${order.id}: gateway lookup failed (${(error as Error).message}); retrying later.`,
            );
            return 'retry';
          }
        }
      }
    }

    return this.dataSource.transaction(async (manager) => {
      const locked = await manager.findOne(Order, {
        where: { id: order.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!locked || locked.status !== OrderStatus.AWAITING_PAYMENT) {
        return 'skipped';
      }
      await cancelLockedOrder(manager, locked, 'system');
      await manager.update(
        Payment,
        {
          orderId: locked.id,
          status: In([TransactionStatus.INITIATED, TransactionStatus.FAILED]),
        },
        {
          status: TransactionStatus.EXPIRED,
          failureReason: 'Not paid in time',
        },
      );
      return 'expired';
    });
  }

  // Called when an order waiting for payment is cancelled by its buyer.
  async closeOpenAttempts(orderId: number) {
    await this.payments.update(
      { orderId, status: TransactionStatus.INITIATED },
      {
        status: TransactionStatus.CANCELLED,
        failureReason: 'Order cancelled',
      },
    );
  }

  // ---------- refunds

  // Refunds an order: through the gateway when it was paid online, or as a
  // manual cash refund record for cash on delivery. Returns the refund row;
  // throws when the gateway refuses, leaving a failed row for an admin to retry.
  async refundOrder(
    orderId: number,
    amountPaisa: number,
    reason: string,
    returnId: number | null,
  ): Promise<Refund> {
    const order = await this.orders.findOneOrFail({ where: { id: orderId } });
    if (order.paymentMethod === PaymentMethod.COD) {
      return this.dataSource.transaction(async (manager) => {
        await manager.findOneOrFail(Order, {
          where: { id: orderId },
          lock: { mode: 'pessimistic_write' },
        });
        await this.assertReturnNotRefunded(manager, returnId);
        const refund = await manager.save(
          manager.create(Refund, {
            orderId,
            returnId,
            amountPaisa,
            method: 'manual',
            status: RefundStatus.SUCCEEDED,
            reason,
          }),
        );
        if (returnId !== null) {
          await closeRefundedReturn(manager, returnId, amountPaisa);
        }
        return refund;
      });
    }
    const payment = await this.payments.findOne({
      where: {
        orderId,
        status: In([TransactionStatus.SUCCEEDED, TransactionStatus.REFUNDED]),
      },
      order: { paidAt: 'ASC' },
    });
    if (!payment) {
      throw new BadRequestException(
        coded(
          'PAYMENT_STATE_INVALID',
          'This order has no online payment to refund.',
        ),
      );
    }
    return this.refundPayment(payment.id, amountPaisa, reason, returnId);
  }

  private async refundPayment(
    paymentId: number,
    amountPaisa: number,
    reason: string,
    returnId: number | null,
  ): Promise<Refund> {
    const pending = await this.dataSource.transaction(async (manager) => {
      const payment = await manager.findOneOrFail(Payment, {
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });
      await this.assertReturnNotRefunded(manager, returnId);
      await this.assertRefundFits(manager, payment, amountPaisa);
      if (!payment.bankTranId) {
        throw new ConflictException(
          coded(
            'PAYMENT_STATE_INVALID',
            'The payment has no gateway reference.',
          ),
        );
      }
      return manager.save(
        manager.create(Refund, {
          orderId: payment.orderId,
          paymentId,
          returnId,
          amountPaisa,
          method: 'gateway',
          status: RefundStatus.PENDING,
          reason: reason.slice(0, 255),
        }),
      );
    });
    return this.sendRefund(pending);
  }

  private async sendRefund(refund: Refund): Promise<Refund> {
    const payment = await this.payments.findOneOrFail({
      where: { id: refund.paymentId as number },
    });
    let outcome;
    try {
      outcome = await this.provider.refund({
        bankTranId: payment.bankTranId as string,
        amountPaisa: refund.amountPaisa,
        remarks: refund.reason,
        reference: `RF-${refund.id}`,
      });
    } catch (error) {
      outcome = {
        accepted: false,
        pending: false,
        gatewayRefundId: null,
        message: (error as Error).message,
        raw: {},
      };
    }

    if (!outcome.accepted) {
      refund.status = RefundStatus.FAILED;
      refund.failureReason = (
        outcome.message ?? 'Refused by the gateway'
      ).slice(0, 255);
      refund.gatewayResponse = outcome.raw;
      await this.refunds.save(refund);
      throw new BadGatewayException(
        coded(
          'GATEWAY_REFUND_FAILED',
          `The gateway did not accept the refund: ${refund.failureReason}. It is saved as refund #${refund.id} so an admin can retry it.`,
        ),
      );
    }

    return this.dataSource.transaction(async (manager) => {
      refund.status = outcome.pending
        ? RefundStatus.PROCESSING
        : RefundStatus.SUCCEEDED;
      refund.gatewayRefundId = outcome.gatewayRefundId;
      refund.gatewayResponse = outcome.raw;
      refund.failureReason = null;
      await manager.save(refund);

      const locked = await manager.findOneOrFail(Payment, {
        where: { id: payment.id },
        lock: { mode: 'pessimistic_write' },
      });
      locked.refundedPaisa += refund.amountPaisa;
      if (locked.refundedPaisa >= locked.amountPaisa) {
        locked.status = TransactionStatus.REFUNDED;
      }
      await manager.save(locked);

      // A fully refunded payment on an order that was never delivered (a
      // cancellation or a late payment) marks the order refunded too.
      const order = await manager.findOneOrFail(Order, {
        where: { id: locked.orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        locked.status === TransactionStatus.REFUNDED &&
        order.status === OrderStatus.CANCELLED &&
        order.paymentStatus === PaymentStatus.PAID
      ) {
        order.paymentStatus = PaymentStatus.REFUNDED;
        await manager.save(order);
      }
      if (refund.returnId !== null) {
        await closeRefundedReturn(manager, refund.returnId, refund.amountPaisa);
      }
      return refund;
    });
  }

  // What is left of a payment after earlier and in-flight refunds; called
  // with the payment row locked.
  private async assertRefundFits(
    manager: EntityManager,
    payment: Payment,
    amountPaisa: number,
  ) {
    const inFlight = await manager.find(Refund, {
      where: {
        paymentId: payment.id,
        status: In([RefundStatus.PENDING, RefundStatus.PROCESSING]),
      },
    });
    const reserved =
      payment.refundedPaisa +
      inFlight.reduce((sum, refund) => sum + refund.amountPaisa, 0);
    if (amountPaisa <= 0 || reserved + amountPaisa > payment.amountPaisa) {
      throw new BadRequestException(
        coded(
          'REFUND_AMOUNT_INVALID',
          `A refund cannot exceed what is left of the payment (${fromPaisa(payment.amountPaisa - reserved)}).`,
        ),
      );
    }
  }

  // One return gets at most one refund that is not a failed attempt.
  private async assertReturnNotRefunded(
    manager: EntityManager,
    returnId: number | null,
  ) {
    if (returnId === null) {
      return;
    }
    const existing = await manager.count(Refund, {
      where: { returnId, status: Not(RefundStatus.FAILED) },
    });
    if (existing > 0) {
      throw new ConflictException(
        coded('REFUND_EXISTS', 'This return already has a refund.'),
      );
    }
  }

  // Sends a refused gateway refund again. Checked again first, under the
  // payment's lock, because things may have moved on since it failed: the
  // return may have been refunded by a later attempt, or the payment
  // refunded in other ways.
  async retryRefund(refundId: number) {
    const refund = await this.refunds.findOne({ where: { id: refundId } });
    if (!refund) {
      throw new NotFoundException('Refund not found.');
    }
    if (refund.status !== RefundStatus.FAILED || refund.method !== 'gateway') {
      throw new BadRequestException(
        coded(
          'REFUND_NOT_RETRYABLE',
          'Only a failed gateway refund can be retried.',
        ),
      );
    }
    const claimed = await this.dataSource.transaction(async (manager) => {
      const payment = await manager.findOneOrFail(Payment, {
        where: { id: refund.paymentId as number },
        lock: { mode: 'pessimistic_write' },
      });
      const current = await manager.findOneOrFail(Refund, {
        where: { id: refundId },
        lock: { mode: 'pessimistic_write' },
      });
      if (current.status !== RefundStatus.FAILED) {
        throw new ConflictException('This refund is already being retried.');
      }
      await this.assertReturnNotRefunded(manager, current.returnId);
      await this.assertRefundFits(manager, payment, current.amountPaisa);
      current.status = RefundStatus.PENDING;
      return manager.save(current);
    });
    const sent = await this.sendRefund(claimed);
    if (sent.returnId !== null) {
      await this.notifyReturnRefunded(sent.orderId, sent.returnId);
    }
    return sent;
  }

  private async notifyReturnRefunded(orderId: number, returnId: number) {
    const order = await this.orders.findOne({ where: { id: orderId } });
    if (!order) {
      return;
    }
    const buyer = await this.users.findOne({ where: { id: order.buyerId } });
    if (buyer) {
      await this.mail.sendReturnUpdate(
        buyer.email,
        returnId,
        ReturnStatus.REFUNDED,
      );
    }
    await this.notifications.notify(
      order.buyerId,
      returnUpdateNotice(orderId, returnId, ReturnStatus.REFUNDED),
    );
  }

  // ---------- reading

  listForOrder(orderId: number) {
    return Promise.all([
      this.payments.find({ where: { orderId }, order: { id: 'ASC' } }),
      this.refunds.find({ where: { orderId }, order: { id: 'ASC' } }),
    ]).then(([payments, refunds]) => ({ payments, refunds }));
  }

  async list(query: PaymentsQueryDto): Promise<PaginatedResult<Payment>> {
    const { page, limit, skip, order } = pageWindow(query);
    const [items, total] = await this.payments.findAndCount({
      where: {
        ...(query.status ? { status: query.status } : {}),
        ...(query.orderId ? { orderId: query.orderId } : {}),
      },
      order: { id: order },
      skip,
      take: limit,
    });
    return { items, total, page, limit };
  }

  async listRefunds(query: RefundsQueryDto): Promise<PaginatedResult<Refund>> {
    const { page, limit, skip, order } = pageWindow(query);
    const [items, total] = await this.refunds.findAndCount({
      where: {
        ...(query.status ? { status: query.status } : {}),
        ...(query.orderId ? { orderId: query.orderId } : {}),
      },
      order: { id: order },
      skip,
      take: limit,
    });
    return { items, total, page, limit };
  }
}

const UNSETTLED = [
  TransactionStatus.INITIATED,
  TransactionStatus.FAILED,
  TransactionStatus.CANCELLED,
  TransactionStatus.EXPIRED,
];

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}
