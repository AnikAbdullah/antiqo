import { ApprovalStatus } from '../common/enums/approval-status.enum';
import { OfferStatus } from '../common/enums/offer-status.enum';
import { ProductStatus } from '../common/enums/product-status.enum';
import { UserStatus } from '../common/enums/user-status.enum';
import { Product } from '../products/entities/product.entity';
import { asRepo, mockRepo } from '../../test/unit/mocks';
import { refusal } from '../../test/unit/errors';
import { CartService } from './cart.service';

const product = (change: Partial<Product> = {}) =>
  ({
    id: 3,
    shopId: 1,
    title: 'Teak Chair',
    price: '1000.00',
    stock: 2,
    status: ProductStatus.ACTIVE,
    deletedAt: null,
    shop: {
      approvalStatus: ApprovalStatus.APPROVED,
      deletedAt: null,
      seller: { status: UserStatus.ACTIVE },
    },
    ...change,
  }) as Product;

function setup() {
  const cartItems = mockRepo();
  const products = mockRepo();
  const cart = new CartService(asRepo(cartItems), asRepo(products));
  return { cart, cartItems, products };
}

describe('CartService', () => {
  it('adds an item that is on sale and in stock', async () => {
    const { cart, cartItems, products } = setup();
    products.findOne.mockResolvedValue(product());
    await cart.add(7, { productId: 3, quantity: 2 });
    expect(cartItems.save).toHaveBeenCalledWith({
      buyerId: 7,
      productId: 3,
      quantity: 2,
    });
  });

  it('counts what is already in the cart against the stock', async () => {
    const { cart, cartItems, products } = setup();
    products.findOne.mockResolvedValue(product());
    cartItems.findOne
      .mockResolvedValueOnce(null) // any item from another shop?
      .mockResolvedValueOnce({ productId: 3, quantity: 1, offer: null });
    await expect(
      refusal(cart.add(7, { productId: 3, quantity: 2 })),
    ).resolves.toBe('400 STOCK_INSUFFICIENT');
  });

  it('keeps a cart to one shop', async () => {
    const { cart, cartItems, products } = setup();
    products.findOne.mockResolvedValue(product());
    cartItems.findOne.mockResolvedValueOnce({ product: { shopId: 2 } });
    await expect(
      refusal(cart.add(7, { productId: 3, quantity: 1 })),
    ).resolves.toBe('400 CART_SINGLE_SHOP');
  });

  it.each([
    ['hidden', { status: ProductStatus.HIDDEN }],
    ['deleted', { deletedAt: new Date() }],
    [
      'from a pending shop',
      {
        shop: {
          approvalStatus: ApprovalStatus.PENDING,
          deletedAt: null,
          seller: { status: UserStatus.ACTIVE },
        },
      },
    ],
  ])('refuses a product that is %s', async (_why, change) => {
    const { cart, products } = setup();
    products.findOne.mockResolvedValue(product(change as Partial<Product>));
    await expect(
      refusal(cart.add(7, { productId: 3, quantity: 1 })),
    ).resolves.toBe('400 PRODUCT_UNAVAILABLE');
  });

  it('caps a line bought with an offer at the offer quantity', async () => {
    const { cart, cartItems } = setup();
    cartItems.findOne.mockResolvedValue({
      productId: 3,
      quantity: 1,
      product: product({ stock: 10 }),
      offer: { quantity: 1 },
    });
    await expect(refusal(cart.changeQuantity(7, 3, 2))).resolves.toBe(
      '400 OFFER_QUANTITY_EXCEEDED',
    );
  });

  it('prices a line at the accepted offer, otherwise at the list price', async () => {
    const { cart, cartItems } = setup();
    cartItems.find.mockResolvedValue([
      {
        quantity: 2,
        product: product({ price: '1000.00' }),
        offer: { status: OfferStatus.ACCEPTED, price: '750.50' },
      },
      {
        quantity: 1,
        product: product({ price: '300.00' }),
        offer: { status: OfferStatus.EXPIRED, price: '100.00' },
      },
    ]);
    const view = await cart.viewCart(7);
    expect(view.items.map((i) => i.lineTotal)).toEqual(['1501.00', '300.00']);
    expect(view.itemsTotal).toBe('1801.00');
  });
});
