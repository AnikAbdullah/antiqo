import { ConflictException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { openBusiness } from '../orders/open-business';
import { retireProducts } from '../products/retire-products';
import { Shop } from './entities/shop.entity';
import { coded } from '../common/errors/error-codes';

// Closes a shop inside the caller's transaction: refused while orders or
// returns are unfinished, otherwise every product is soft-deleted and the
// shop is marked closed. The row stays for order history and reviews.
export async function closeShop(manager: EntityManager, shop: Shop) {
  const open = await openBusiness(manager, { shopId: shop.id });
  if (open.orders || open.returns) {
    throw new ConflictException(
      coded(
        'UNFINISHED_BUSINESS',
        `The shop still has ${unfinished(open)}. Finish them before closing it.`,
      ),
    );
  }
  const retired = await retireProducts(manager, { shopId: shop.id });
  await manager.update(Shop, { id: shop.id }, { deletedAt: () => 'now()' });
  return { productsRemoved: retired.length };
}

// "2 orders in progress and 1 open return"
export function unfinished(open: { orders: number; returns: number }) {
  const parts: string[] = [];
  if (open.orders) {
    parts.push(
      `${open.orders} order${open.orders === 1 ? '' : 's'} in progress`,
    );
  }
  if (open.returns) {
    parts.push(`${open.returns} open return${open.returns === 1 ? '' : 's'}`);
  }
  return parts.join(' and ');
}
