import { ApprovalStatus } from '../common/enums/approval-status.enum';
import { OfferStatus } from '../common/enums/offer-status.enum';
import { ProductStatus } from '../common/enums/product-status.enum';
import { UserStatus } from '../common/enums/user-status.enum';
import { NotificationsService } from '../notifications/notifications.service';
import { Product } from '../products/entities/product.entity';
import { asRepo, mockRepo } from '../../test/unit/mocks';
import { refusal } from '../../test/unit/errors';
import { OffersService } from './offers.service';

const SELLER = 20;
const BUYER = 7;
const product = (change: Partial<Product> = {}) =>
  ({
    id: 3,
    shopId: 1,
    title: 'Brass Lamp',
    price: '1000.00',
    stock: 2,
    status: ProductStatus.ACTIVE,
    deletedAt: null,
    shop: {
      sellerId: SELLER,
      approvalStatus: ApprovalStatus.APPROVED,
      deletedAt: null,
      seller: { status: UserStatus.ACTIVE },
    },
    ...change,
  }) as Product;

function setup() {
  const offers = mockRepo();
  const products = mockRepo();
  const shops = mockRepo();
  const cartItems = mockRepo();
  const notify = jest.fn().mockResolvedValue(undefined);
  const service = new OffersService(
    asRepo(offers),
    asRepo(products),
    asRepo(shops),
    asRepo(cartItems),
    { notify } as unknown as NotificationsService,
  );
  products.findOne.mockResolvedValue(product());
  shops.findOne.mockResolvedValue({ id: 1, sellerId: SELLER });
  return { service, offers, products, shops, cartItems, notify };
}

const submit = (s: OffersService, price: number, quantity = 1, buyer = BUYER) =>
  s.submit(buyer, { productId: 3, quantity, price });

describe('OffersService', () => {
  describe('making an offer', () => {
    it('saves an offer below the list price and tells the seller', async () => {
      const { service, offers, notify } = setup();
      await expect(refusal(submit(service, 800))).resolves.toBe('allowed');
      expect(offers.save).toHaveBeenCalledWith(
        expect.objectContaining({ buyerId: BUYER, price: '800.00' }),
      );
      expect(notify).toHaveBeenCalledWith(SELLER, expect.anything());
    });

    it.each([
      ['at the list price', 1000, 1, '400 OFFER_PRICE_INVALID'],
      ['above the list price', 1200, 1, '400 OFFER_PRICE_INVALID'],
      ['of nothing', 0, 1, '400 OFFER_PRICE_INVALID'],
      ['for more than is in stock', 500, 3, '400 STOCK_INSUFFICIENT'],
    ])('refuses an offer %s', async (_what, price, quantity, expected) => {
      const { service } = setup();
      await expect(refusal(submit(service, price, quantity))).resolves.toBe(
        expected,
      );
    });

    it('refuses an offer on your own product', async () => {
      const { service } = setup();
      await expect(refusal(submit(service, 500, 1, SELLER))).resolves.toBe(
        '400 SELF_NOT_ALLOWED',
      );
    });

    it('refuses a product that is not on sale', async () => {
      const { service, products } = setup();
      products.findOne.mockResolvedValue(
        product({ status: ProductStatus.HIDDEN }),
      );
      await expect(refusal(submit(service, 500))).resolves.toBe(
        '400 PRODUCT_UNAVAILABLE',
      );
    });

    it('allows one open offer per product, but a new one after it expired', async () => {
      const { service, offers } = setup();
      offers.findOne.mockResolvedValueOnce({
        status: OfferStatus.PENDING,
        expiresAt: null,
      });
      await expect(refusal(submit(service, 500))).resolves.toBe(
        '409 OFFER_ALREADY_OPEN',
      );
      offers.findOne.mockResolvedValueOnce({
        status: OfferStatus.ACCEPTED,
        expiresAt: new Date(Date.now() - 1000),
      });
      await expect(refusal(submit(service, 500))).resolves.toBe('allowed');
    });
  });

  describe('answering an offer', () => {
    const pending = () => ({
      id: 9,
      buyerId: BUYER,
      status: OfferStatus.PENDING,
      product: { shopId: 1, title: 'Brass Lamp' },
    });

    it('accepts a pending offer for 48 hours', async () => {
      const { service, offers } = setup();
      offers.findOne.mockResolvedValue(pending());
      const saved = (await service.accept(SELLER, 9)) as { expiresAt: Date };
      const hours = (saved.expiresAt.getTime() - Date.now()) / 3_600_000;
      expect(Math.round(hours)).toBe(48);
    });

    it('only answers a pending offer', async () => {
      const { service, offers } = setup();
      offers.findOne.mockResolvedValue({
        ...pending(),
        status: OfferStatus.ACCEPTED,
      });
      await expect(refusal(service.accept(SELLER, 9))).resolves.toBe(
        '400 OFFER_NOT_PENDING',
      );
      await expect(refusal(service.reject(SELLER, 9))).resolves.toBe(
        '400 OFFER_NOT_PENDING',
      );
    });

    it("refuses another shop's offer", async () => {
      const { service, offers, shops } = setup();
      offers.findOne.mockResolvedValue(pending());
      shops.findOne.mockResolvedValue({ id: 2, sellerId: 99 });
      await expect(refusal(service.accept(99, 9))).resolves.toBe(
        '403 NOT_OWNER',
      );
    });
  });

  describe('using an accepted offer', () => {
    it('marks a lapsed offer expired instead of using it', async () => {
      const { service, offers, cartItems } = setup();
      offers.findOne.mockResolvedValue({
        id: 9,
        buyerId: BUYER,
        productId: 3,
        quantity: 1,
        status: OfferStatus.ACCEPTED,
        expiresAt: new Date(Date.now() - 1000),
        product: product(),
      });
      await expect(refusal(service.applyToCart(BUYER, 9))).resolves.toBe(
        '400 OFFER_EXPIRED',
      );
      expect(offers.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: OfferStatus.EXPIRED }),
      );
      expect(cartItems.save).not.toHaveBeenCalled();
    });

    it('puts the offer quantity in the cart at the offer price', async () => {
      const { service, offers, cartItems } = setup();
      offers.findOne.mockResolvedValue({
        id: 9,
        buyerId: BUYER,
        productId: 3,
        quantity: 2,
        price: '750.00',
        status: OfferStatus.ACCEPTED,
        expiresAt: new Date(Date.now() + 1000),
        product: product(),
      });
      const line = await service.applyToCart(BUYER, 9);
      expect(cartItems.save).toHaveBeenCalledWith(
        expect.objectContaining({ quantity: 2, offerId: 9 }),
      );
      expect(line).toMatchObject({ unitPrice: '750.00', listPrice: '1000.00' });
    });
  });
});
