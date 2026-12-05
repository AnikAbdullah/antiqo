import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  PaginationQueryDto,
  pageWindow,
} from '../common/dto/pagination-query.dto';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { OrderStatus } from '../common/enums/order-status.enum';
import { PaymentMethod } from '../common/enums/payment-method.enum';
import { PaymentStatus } from '../common/enums/payment-status.enum';
import { ReturnStatus } from '../common/enums/return-status.enum';
import { toPaisa } from '../common/utils/money.util';
import { MailService } from '../mail/mail.service';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { Order } from '../orders/entities/order.entity';
import { PaymentsService } from '../payments/payments.service';
import { User } from '../users/entities/user.entity';
import { returnUpdateNotice } from './close-refunded-return';
import { Return } from './entities/return.entity';
import { CreateReturnDto } from './dto/create-return.dto';
import { InspectReturnDto } from './dto/inspect-return.dto';
import { RecordRefundDto } from './dto/record-refund.dto';
import { coded } from '../common/errors/error-codes';

const DAY_MS = 1000 * 60 * 60 * 24;

@Injectable()
export class ReturnsService {
  private readonly windowDays: number;

  constructor(
    @InjectRepository(Return)
    private readonly returns: Repository<Return>,
    @InjectRepository(Order)
    private readonly orders: Repository<Order>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly mail: MailService,
    private readonly payments: PaymentsService,
    private readonly notifications: NotificationsService,
    config: ConfigService,
  ) {
    this.windowDays = Number(config.get<string>('RETURN_WINDOW_DAYS') ?? '7');
  }

  async findAll(query: PaginationQueryDto): Promise<PaginatedResult<Return>> {
    const { page, limit, skip, order } = pageWindow(query);
    const [items, total] = await this.returns.findAndCount({
      relations: { order: true },
      order: { createdAt: order, id: order },
      skip,
      take: limit,
    });
    return { items, total, page, limit };
  }

  async create(buyerId: number, dto: CreateReturnDto) {
    const order = await this.orders.findOne({ where: { id: dto.orderId } });
    if (!order) {
      throw new NotFoundException('Order not found.');
    }
    if (order.buyerId !== buyerId) {
      throw new ForbiddenException(
        coded('NOT_OWNER', 'This order is not yours.'),
      );
    }
    if (order.status !== OrderStatus.DELIVERED) {
      throw new BadRequestException(
        coded('ORDER_STATUS_INVALID', 'You can only return a delivered order.'),
      );
    }
    const deliveredAt = order.deliveredAt ?? order.updatedAt;
    if (Date.now() > deliveredAt.getTime() + this.windowDays * DAY_MS) {
      throw new BadRequestException(
        coded(
          'RETURN_WINDOW_CLOSED',
          `The return window (${this.windowDays} days after delivery) has closed.`,
        ),
      );
    }
    const existing = await this.returns.findOne({
      where: { orderId: dto.orderId },
    });
    if (existing) {
      throw new ConflictException(
        coded(
          'RETURN_EXISTS',
          'A return has already been requested for this order.',
        ),
      );
    }
    const saved = await this.returns.save(
      this.returns.create({ orderId: dto.orderId, reason: dto.reason.trim() }),
    );
    await this.notifications.notifyAdmins({
      type: NotificationType.RETURN_REQUESTED,
      title: `Return requested for order #${order.id}`,
      body: (saved.reason ?? 'No reason given.').slice(0, 200),
      link: `/admin/returns/${saved.id}`,
      data: { returnId: saved.id, orderId: order.id },
    });
    return saved;
  }

  async inspect(id: number, dto: InspectReturnDto) {
    const record = await this.returns.findOne({ where: { id } });
    if (!record) {
      throw new NotFoundException('Return not found.');
    }
    if (record.status !== ReturnStatus.REQUESTED) {
      throw new BadRequestException(
        coded(
          'RETURN_STATUS_INVALID',
          'Only a requested return can be inspected.',
        ),
      );
    }
    record.status = ReturnStatus.INSPECTED;
    record.resaleFit = dto.resaleFit;
    const saved = await this.returns.save(record);
    await this.notifyBuyer(saved.orderId, saved.id, saved.status);
    return saved;
  }

  // Refunds an inspected return: online orders through the gateway, cash
  // orders as a manual refund record. PaymentsService records the refund
  // and, in the same transaction, closes the return (closeRefundedReturn).
  // Two admins refunding at once get REFUND_EXISTS for the second.
  async recordRefund(id: number, dto: RecordRefundDto) {
    const refundPaisa = toPaisa(dto.amount);
    const record = await this.returns.findOne({ where: { id } });
    if (!record) {
      throw new NotFoundException('Return not found.');
    }
    if (record.status !== ReturnStatus.INSPECTED) {
      throw new BadRequestException(
        coded('RETURN_STATUS_INVALID', 'Refund requires an inspected return.'),
      );
    }
    const order = await this.orders.findOne({ where: { id: record.orderId } });
    if (!order) {
      throw new NotFoundException('Order not found.');
    }
    if (
      order.paymentStatus !== PaymentStatus.COD_COLLECTED &&
      order.paymentStatus !== PaymentStatus.PAID
    ) {
      throw new BadRequestException(
        coded(
          'PAYMENT_STATE_INVALID',
          order.paymentMethod === PaymentMethod.COD
            ? 'Refund requires COD to be collected first.'
            : 'This order has no completed payment to refund.',
        ),
      );
    }
    if (refundPaisa <= 0) {
      throw new BadRequestException(
        coded('REFUND_AMOUNT_INVALID', 'A refund must be more than zero.'),
      );
    }
    if (refundPaisa > toPaisa(order.total)) {
      throw new BadRequestException(
        coded(
          'REFUND_AMOUNT_INVALID',
          `A refund cannot exceed the amount paid (${order.total}).`,
        ),
      );
    }

    // Throws (and leaves a failed refund row) if the gateway refuses.
    await this.payments.refundOrder(order.id, refundPaisa, `Return #${id}`, id);

    const saved = await this.returns.findOneOrFail({ where: { id } });
    await this.notifyBuyer(saved.orderId, saved.id, saved.status);
    return saved;
  }

  private async notifyBuyer(
    orderId: number,
    returnId: number,
    status: ReturnStatus,
  ) {
    const order = await this.orders.findOne({ where: { id: orderId } });
    if (!order) {
      return;
    }
    const buyer = await this.users.findOne({ where: { id: order.buyerId } });
    if (buyer) {
      await this.mail.sendReturnUpdate(buyer.email, returnId, status);
    }
    await this.notifications.notify(
      order.buyerId,
      returnUpdateNotice(orderId, returnId, status),
    );
  }
}
