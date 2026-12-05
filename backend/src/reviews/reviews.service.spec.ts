import { OrderStatus } from '../common/enums/order-status.enum';
import { asRepo, mockManager, mockRepo } from '../../test/unit/mocks';
import { refusal } from '../../test/unit/errors';
import { ReviewsService } from './reviews.service';

function setup() {
  const reviews = mockRepo();
  const orders = mockRepo();
  const manager = mockManager();
  Object.assign(reviews, {
    manager: { transaction: (work: (m: unknown) => unknown) => work(manager) },
  });
  const service = new ReviewsService(asRepo(reviews), asRepo(orders));
  return { service, reviews, orders, manager };
}

const review = (s: ReviewsService) =>
  s.create(7, { orderId: 5, rating: 4, body: '  Lovely chair.  ' });

describe('ReviewsService', () => {
  it('reviews a delivered order once and refreshes the shop rating', async () => {
    const { service, reviews, orders, manager } = setup();
    orders.findOne.mockResolvedValue({
      id: 5,
      shopId: 1,
      status: OrderStatus.DELIVERED,
    });
    await review(service);
    expect(orders.findOne).toHaveBeenCalledWith({
      where: { id: 5, buyerId: 7 },
    });
    expect(reviews.save).toHaveBeenCalledWith(
      expect.objectContaining({ shopId: 1, rating: 4, body: 'Lovely chair.' }),
    );
    expect(manager.query).toHaveBeenCalledTimes(2); // lock the shop, recount
  });

  it.each([
    ['an order that is not yours (or missing)', null, null, '404'],
    [
      'an order not delivered yet',
      { status: OrderStatus.SHIPPED },
      null,
      '400 REVIEW_NOT_ALLOWED',
    ],
    [
      'an order already reviewed',
      { status: OrderStatus.DELIVERED },
      { id: 1 },
      '409 REVIEW_EXISTS',
    ],
  ])('refuses %s', async (_what, order, existing, expected) => {
    const { service, reviews, orders } = setup();
    orders.findOne.mockResolvedValue(order && { id: 5, shopId: 1, ...order });
    reviews.findOne.mockResolvedValue(existing);
    await expect(refusal(review(service))).resolves.toBe(expected);
    expect(reviews.save).not.toHaveBeenCalled();
  });
});
