import { EntityManager } from 'typeorm';
import { PaymentStatus } from '../common/enums/payment-status.enum';
import { ReturnStatus } from '../common/enums/return-status.enum';
import { fromPaisa } from '../common/utils/money.util';
import { NotificationType } from '../notifications/notification-types';
import { OrderItem } from '../orders/entities/order-item.entity';
import { Order } from '../orders/entities/order.entity';
import { Product } from '../products/entities/product.entity';
import { Return } from './entities/return.entity';

// Closes a return whose refund went through, inside the transaction that
// records the refund: the amount is noted, the order shows refunded, and
// items fit for resale go back on sale. Whichever attempt succeeds does
// this, the first one or an admin's retry of a refused one. Returns null
// when the return is not waiting for its refund (already closed).
export async function closeRefundedReturn(
  manager: EntityManager,
  returnId: number,
  refundPaisa: number,
): Promise<Return | null> {
  const record = await manager.findOne(Return, {
    where: { id: returnId },
    lock: { mode: 'pessimistic_write' },
  });
  if (!record || record.status !== ReturnStatus.INSPECTED) {
    return null;
  }
  const order = await manager.findOneOrFail(Order, {
    where: { id: record.orderId },
    lock: { mode: 'pessimistic_write' },
  });

  if (record.resaleFit) {
    const items = await manager.find(OrderItem, {
      where: { orderId: order.id },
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
    }
  }

  record.refundAmount = fromPaisa(refundPaisa);
  record.status = ReturnStatus.REFUNDED;
  order.paymentStatus = PaymentStatus.REFUNDED;
  await manager.save(order);
  return manager.save(record);
}

// The buyer's in-app notice when a return moves on.
export function returnUpdateNotice(
  orderId: number,
  returnId: number,
  status: ReturnStatus,
) {
  return {
    type: NotificationType.RETURN_UPDATE,
    title: `Return #${returnId} ${status}`,
    body:
      status === ReturnStatus.REFUNDED
        ? 'Your refund has been sent.'
        : 'We have inspected the item you sent back.',
    link: `/orders/${orderId}`,
    data: { returnId, orderId, status },
  };
}
