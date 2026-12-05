import { EntityManager } from 'typeorm';
import { OrderStatus } from '../common/enums/order-status.enum';
import { ReturnStatus } from '../common/enums/return-status.enum';
import { Return } from '../returns/entities/return.entity';
import { Order } from './entities/order.entity';

// Orders that still need someone to act: paid or unpaid, not yet delivered
// or cancelled.
export const LIVE_ORDER_STATUSES = [
  OrderStatus.AWAITING_PAYMENT,
  OrderStatus.PENDING,
  OrderStatus.CONFIRMED,
  OrderStatus.SHIPPED,
];

// Returns the seller or the team still has to finish.
export const OPEN_RETURN_STATUSES = [
  ReturnStatus.REQUESTED,
  ReturnStatus.INSPECTED,
];

export interface BusinessScope {
  buyerId?: number;
  shopId?: number;
  productIds?: number[];
}

// Counts the unfinished orders and returns for a buyer, a shop or some
// products. Deleting an account, closing a shop or deleting a product is
// refused while any are left, so nobody is left without their item or
// their money.
export async function openBusiness(
  manager: EntityManager,
  scope: BusinessScope,
): Promise<{ orders: number; returns: number }> {
  const orders = manager
    .getRepository(Order)
    .createQueryBuilder('o')
    .where('o.status IN (:...live)', { live: LIVE_ORDER_STATUSES });
  const returns = manager
    .getRepository(Return)
    .createQueryBuilder('r')
    .innerJoin(Order, 'o', 'o.id = r.orderId')
    .where('r.status IN (:...open)', { open: OPEN_RETURN_STATUSES });

  for (const qb of [orders, returns]) {
    if (scope.buyerId !== undefined) {
      qb.andWhere('o.buyerId = :buyerId', { buyerId: scope.buyerId });
    }
    if (scope.shopId !== undefined) {
      qb.andWhere('o.shopId = :shopId', { shopId: scope.shopId });
    }
    if (scope.productIds !== undefined) {
      qb.andWhere(
        'EXISTS (SELECT 1 FROM order_items oi WHERE oi."orderId" = o.id AND oi."productId" IN (:...productIds))',
        { productIds: scope.productIds.length ? scope.productIds : [0] },
      );
    }
  }
  const [orderCount, returnCount] = await Promise.all([
    orders.getCount(),
    returns.getCount(),
  ]);
  return { orders: orderCount, returns: returnCount };
}
