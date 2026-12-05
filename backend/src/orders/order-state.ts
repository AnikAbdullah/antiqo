import { BadRequestException } from '@nestjs/common';
import { OrderStatus } from '../common/enums/order-status.enum';
import { coded } from '../common/errors/error-codes';

// Every allowed order status change, in one place.
const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  [OrderStatus.AWAITING_PAYMENT]: [OrderStatus.PENDING, OrderStatus.CANCELLED],
  [OrderStatus.PENDING]: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
  [OrderStatus.CONFIRMED]: [OrderStatus.SHIPPED],
  [OrderStatus.SHIPPED]: [OrderStatus.DELIVERED],
  [OrderStatus.DELIVERED]: [],
  [OrderStatus.CANCELLED]: [],
};

export function canMove(from: OrderStatus, to: OrderStatus) {
  return TRANSITIONS[from].includes(to);
}

export function assertCanMove(from: OrderStatus, to: OrderStatus) {
  if (!canMove(from, to)) {
    throw new BadRequestException(
      coded(
        'ORDER_STATUS_INVALID',
        `An order that is ${from.replace('_', ' ')} cannot be moved to ${to.replace('_', ' ')}.`,
      ),
    );
  }
}
