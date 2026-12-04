import { EntityManager } from 'typeorm';
import { OfferStatus } from '../common/enums/offer-status.enum';
import { OrderStatus } from '../common/enums/order-status.enum';
import { Offer } from '../offers/entities/offer.entity';
import { Product } from '../products/entities/product.entity';
import { CancelledBy, Order } from './entities/order.entity';
import { OrderItem } from './entities/order-item.entity';
import { assertCanMove } from './order-state';

// Puts an order's items back on the shelf and re-opens any offers it used.
// Call inside a transaction that already holds a lock on the order.
export async function restoreOrderStock(
  manager: EntityManager,
  orderId: number,
) {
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

// Cancels a locked order and releases its stock exactly once.
export async function cancelLockedOrder(
  manager: EntityManager,
  order: Order,
  by: CancelledBy,
) {
  assertCanMove(order.status, OrderStatus.CANCELLED);
  await restoreOrderStock(manager, order.id);
  order.status = OrderStatus.CANCELLED;
  order.cancelledAt = new Date();
  order.cancelledBy = by;
  order.paymentDueAt = null;
  return manager.save(order);
}
