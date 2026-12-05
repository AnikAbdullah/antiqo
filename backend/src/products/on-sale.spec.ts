import { ApprovalStatus } from '../common/enums/approval-status.enum';
import { ProductStatus } from '../common/enums/product-status.enum';
import { UserStatus } from '../common/enums/user-status.enum';
import { isOnSale, isShopOpen } from './on-sale';

const openShop = {
  approvalStatus: ApprovalStatus.APPROVED,
  deletedAt: null,
  seller: { status: UserStatus.ACTIVE },
};
const product = { status: ProductStatus.ACTIVE, deletedAt: null };

describe('what is on sale', () => {
  it('is an active product in an approved, open shop of an active seller', () => {
    expect(isShopOpen(openShop)).toBe(true);
    expect(isOnSale(product, openShop)).toBe(true);
  });

  it.each([
    ['pending', { approvalStatus: ApprovalStatus.PENDING }],
    ['rejected', { approvalStatus: ApprovalStatus.REJECTED }],
    ['closed', { deletedAt: new Date() }],
    ['run by a suspended seller', { seller: { status: UserStatus.SUSPENDED } }],
  ])('is nothing in a shop that is %s', (_why, change) => {
    const shop = { ...openShop, ...change };
    expect(isShopOpen(shop)).toBe(false);
    expect(isOnSale(product, shop)).toBe(false);
  });

  it('is not a hidden or deleted product', () => {
    expect(
      isOnSale({ ...product, status: ProductStatus.HIDDEN }, openShop),
    ).toBe(false);
    expect(isOnSale({ ...product, deletedAt: new Date() }, openShop)).toBe(
      false,
    );
  });
});
