import { EntityManager, In, IsNull } from 'typeorm';
import { CartItem } from '../cart/entities/cart-item.entity';
import { OfferStatus } from '../common/enums/offer-status.enum';
import { ProductStatus } from '../common/enums/product-status.enum';
import { Offer } from '../offers/entities/offer.entity';
import { Wishlist } from '../wishlists/entities/wishlist.entity';
import { Product } from './entities/product.entity';

// Soft-deletes products inside the caller's transaction: the rows stay for
// order history, but they are hidden for good, taken out of every cart and
// wishlist, and any offer not yet used expires. Photos are kept because past
// orders still show them. Returns the ids that were retired.
export async function retireProducts(
  manager: EntityManager,
  where: { ids: number[] } | { shopId: number },
): Promise<number[]> {
  const rows = await manager.getRepository(Product).find({
    select: { id: true },
    where: {
      ...('ids' in where ? { id: In(where.ids) } : { shopId: where.shopId }),
      deletedAt: IsNull(),
    },
    lock: { mode: 'pessimistic_write' },
  });
  const ids = rows.map((p) => p.id);
  if (ids.length === 0) {
    return ids;
  }
  await manager.update(
    Product,
    { id: In(ids) },
    { status: ProductStatus.HIDDEN, deletedAt: () => 'now()' },
  );
  await manager.delete(CartItem, { productId: In(ids) });
  await manager.delete(Wishlist, { productId: In(ids) });
  await manager.update(
    Offer,
    {
      productId: In(ids),
      status: In([OfferStatus.PENDING, OfferStatus.ACCEPTED]),
    },
    { status: OfferStatus.EXPIRED },
  );
  return ids;
}
