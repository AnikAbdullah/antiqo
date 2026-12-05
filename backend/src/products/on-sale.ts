import { ApprovalStatus } from '../common/enums/approval-status.enum';
import { ProductStatus } from '../common/enums/product-status.enum';
import { UserStatus } from '../common/enums/user-status.enum';
import { Shop } from '../shops/entities/shop.entity';
import { User } from '../users/entities/user.entity';
import { Product } from './entities/product.entity';

// Relations to load with a product so isOnSale() can be asked.
export const ON_SALE_RELATIONS = { shop: { seller: true } } as const;

type SaleShop = Pick<Shop, 'approvalStatus' | 'deletedAt'> & {
  seller: Pick<User, 'status'>;
};

// A shop is open for business once approved, until it is closed or its
// seller is suspended.
export function isShopOpen(shop: SaleShop): boolean {
  return (
    shop.approvalStatus === ApprovalStatus.APPROVED &&
    !shop.deletedAt &&
    shop.seller.status === UserStatus.ACTIVE
  );
}

// Whether a product can be carted, offered on or ordered. The same rule as
// the public catalogue (ProductSearchService), so nothing the public cannot
// see can be bought by knowing its id.
export function isOnSale(
  product: Pick<Product, 'status' | 'deletedAt'>,
  shop: SaleShop,
): boolean {
  return (
    product.status === ProductStatus.ACTIVE &&
    !product.deletedAt &&
    isShopOpen(shop)
  );
}
