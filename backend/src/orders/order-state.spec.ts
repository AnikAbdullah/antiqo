import { BadRequestException } from '@nestjs/common';
import { OrderStatus } from '../common/enums/order-status.enum';
import { assertCanMove, canMove } from './order-state';

describe('order state machine', () => {
  it('lets an unpaid order become pending or cancelled only', () => {
    expect(canMove(OrderStatus.AWAITING_PAYMENT, OrderStatus.PENDING)).toBe(
      true,
    );
    expect(canMove(OrderStatus.AWAITING_PAYMENT, OrderStatus.CANCELLED)).toBe(
      true,
    );
    expect(canMove(OrderStatus.AWAITING_PAYMENT, OrderStatus.SHIPPED)).toBe(
      false,
    );
  });

  it('follows pending -> confirmed -> shipped -> delivered', () => {
    expect(canMove(OrderStatus.PENDING, OrderStatus.CONFIRMED)).toBe(true);
    expect(canMove(OrderStatus.CONFIRMED, OrderStatus.SHIPPED)).toBe(true);
    expect(canMove(OrderStatus.SHIPPED, OrderStatus.DELIVERED)).toBe(true);
    expect(canMove(OrderStatus.PENDING, OrderStatus.DELIVERED)).toBe(false);
  });

  it('never leaves a final state', () => {
    for (const to of Object.values(OrderStatus)) {
      expect(canMove(OrderStatus.DELIVERED, to)).toBe(false);
      expect(canMove(OrderStatus.CANCELLED, to)).toBe(false);
    }
  });

  it('throws a readable error for a bad move', () => {
    expect(() =>
      assertCanMove(OrderStatus.CONFIRMED, OrderStatus.CANCELLED),
    ).toThrow(BadRequestException);
  });
});
