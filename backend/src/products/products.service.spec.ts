import { ApprovalStatus } from '../common/enums/approval-status.enum';
import { ProductCondition } from '../common/enums/product-condition.enum';
import { asRepo, mockRepo } from '../../test/unit/mocks';
import { refusal } from '../../test/unit/errors';
import { ImageStorageService } from './image-storage.service';
import { ProductSearchService } from './product-search.service';
import { ProductsService } from './products.service';

const SELLER = 20;

function setup() {
  const products = mockRepo();
  const shops = mockRepo();
  const categories = mockRepo();
  const images = mockRepo();
  const service = new ProductsService(
    asRepo(products),
    asRepo(shops),
    asRepo(categories),
    asRepo(images),
    {} as ImageStorageService,
    {} as ProductSearchService,
  );
  categories.findOne.mockResolvedValue({ id: 1 });
  return { service, products, shops };
}

const listing = {
  categoryId: 1,
  title: 'Teak Chair',
  price: 1000,
  stock: 2,
  condition: ProductCondition.GOOD,
};

describe('ProductsService', () => {
  it('lists a product for a seller with an approved shop', async () => {
    const { service, shops, products } = setup();
    shops.findOne.mockResolvedValue({
      id: 1,
      approvalStatus: ApprovalStatus.APPROVED,
      deletedAt: null,
    });
    await service.create(SELLER, listing);
    expect(products.save).toHaveBeenCalledWith(
      expect.objectContaining({ shopId: 1, price: '1000.00' }),
    );
  });

  it.each([
    ['no shop', null, '400 SHOP_REQUIRED'],
    [
      'a shop under review',
      { approvalStatus: ApprovalStatus.PENDING, deletedAt: null },
      '400 SHOP_REQUIRED',
    ],
    [
      'a rejected shop',
      { approvalStatus: ApprovalStatus.REJECTED, deletedAt: null },
      '400 SHOP_REQUIRED',
    ],
    [
      'a closed shop',
      { approvalStatus: ApprovalStatus.APPROVED, deletedAt: new Date() },
      '409 SHOP_CLOSED',
    ],
  ])('refuses a seller with %s', async (_what, shop, expected) => {
    const { service, shops, products } = setup();
    shops.findOne.mockResolvedValue(shop);
    await expect(refusal(service.create(SELLER, listing))).resolves.toBe(
      expected,
    );
    expect(products.save).not.toHaveBeenCalled();
  });

  it("refuses to change another seller's product", async () => {
    const { service, shops, products } = setup();
    products.findOne.mockResolvedValue({ id: 3, shopId: 2 });
    shops.findOne.mockResolvedValue({ id: 1 });
    await expect(
      refusal(service.update(SELLER, 3, { price: 10 })),
    ).resolves.toBe('403 NOT_OWNER');
    await expect(refusal(service.remove(SELLER, 3))).resolves.toBe(
      '403 NOT_OWNER',
    );
  });

  it('does not hide or restore a product its seller deleted', async () => {
    const { service, products } = setup();
    products.findOne.mockResolvedValue({ id: 3, deletedAt: new Date() });
    await expect(refusal(service.hide(3))).resolves.toBe('409 PRODUCT_DELETED');
    await expect(refusal(service.restore(3))).resolves.toBe(
      '409 PRODUCT_DELETED',
    );
  });
});
