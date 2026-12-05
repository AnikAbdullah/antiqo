import { OrderItem } from '../src/orders/entities/order-item.entity';
import { Order } from '../src/orders/entities/order.entity';
import { Refund } from '../src/payments/entities/refund.entity';
import {
  Actor,
  addAddress,
  addToCart,
  call,
  checkout,
  createCategory,
  createProduct,
  deliver,
  ok,
  Seller,
  signUp,
  signUpAdmin,
  signUpSeller,
} from './support/api';
import { startApp, TestApp } from './support/test-app';

const statuses = (responses: { status: number }[]) =>
  responses.map((r) => r.status).sort();

// Requests that race each other on the same row. The database locks decide
// the winner; the loser gets a clean 4xx, never a 500 or a double effect.
describe('Concurrency (e2e)', () => {
  let t: TestApp;
  let admin: Actor;
  let seller: Seller;
  let categoryId: number;

  beforeAll(async () => {
    t = await startApp();
    admin = await signUpAdmin(t);
    seller = await signUpSeller(t, admin);
    categoryId = (await createCategory(t, admin)).id;
  });

  afterAll(() => t.close());

  async function buyerWithAddress() {
    const buyer = await signUp(t, 'buyer');
    return { buyer, addressId: (await addAddress(t, buyer)).id };
  }

  it('sells the last unit to exactly one of the buyers racing for it', async () => {
    for (let round = 0; round < 5; round++) {
      const last = await createProduct(t, seller, categoryId, { stock: 1 });
      const buyers = await Promise.all([1, 2, 3].map(() => buyerWithAddress()));
      for (const { buyer } of buyers) {
        await addToCart(t, buyer, last.id);
      }

      const responses = await Promise.all(
        buyers.map(({ buyer, addressId }, i) =>
          call(t, 'post', '/orders/checkout', {
            token: buyer.token,
            body: { addressId },
            headers: { 'Idempotency-Key': `race-${round}-${i}-${last.id}` },
          }),
        ),
      );

      expect(statuses(responses)).toEqual([201, 409, 409]);
      for (const lost of responses.filter((r) => r.status === 409)) {
        expect((lost.body as { code: string }).code).toBe('STOCK_INSUFFICIENT');
      }
      const product = await ok<{ stock: number }>(
        call(t, 'get', `/products/${last.id}`),
      );
      expect(product.stock).toBe(0);
      const sold = await t.db
        .getRepository(OrderItem)
        .countBy({ productId: last.id });
      expect(sold).toBe(1);
    }
  });

  it('places one order for a checkout sent twice with the same key', async () => {
    const { buyer, addressId } = await buyerWithAddress();
    const item = await createProduct(t, seller, categoryId, { stock: 5 });
    await addToCart(t, buyer, item.id, 2);
    const send = () =>
      call(t, 'post', '/orders/checkout', {
        token: buyer.token,
        body: { addressId },
        headers: { 'Idempotency-Key': `double-click-${item.id}` },
      });

    const [first, second] = await Promise.all([send(), send()]);
    // Either the second waited its turn and replays the first answer, or it
    // arrived while the first was running and is told so.
    const outcomes = [first, second]
      .map((r) =>
        r.status === 201
          ? `201 order ${(r.body as { data: { id: number } }).data.id}`
          : `${r.status} ${(r.body as { code: string }).code}`,
      )
      .sort();
    const orderId = outcomes[0].split(' ')[2];
    expect([
      [`201 order ${orderId}`, `201 order ${orderId}`],
      [`201 order ${orderId}`, '409 IDEMPOTENCY_IN_PROGRESS'],
    ]).toContainEqual(outcomes);
    const placed = await t.db
      .getRepository(Order)
      .countBy({ buyerId: buyer.id });
    expect(placed).toBe(1);
    const stock = await ok<{ stock: number }>(
      call(t, 'get', `/products/${item.id}`),
    );
    expect(stock.stock).toBe(3);
  });

  it('moves an order on once when the seller clicks twice', async () => {
    const { buyer, addressId } = await buyerWithAddress();
    await addToCart(t, buyer, (await createProduct(t, seller, categoryId)).id);
    const order = await checkout(t, buyer, addressId);
    const confirm = () =>
      call(t, 'patch', `/orders/${order.id}/confirm`, { token: seller.token });

    const responses = await Promise.all([confirm(), confirm()]);
    expect(statuses(responses)[0]).toBe(200);
    const loser = responses.find((r) => r.status !== 200)!;
    expect([400, 409]).toContain(loser.status);
    expect(['ORDER_CHANGED', 'ORDER_STATUS_INVALID']).toContain(
      (loser.body as { code: string }).code,
    );
    const buyerNews = await ok<
      { data: { orderId?: number; status?: string } }[]
    >(call(t, 'get', '/notifications', { token: buyer.token }));
    expect(
      buyerNews.filter(
        (n) => n.data.orderId === order.id && n.data.status === 'confirmed',
      ),
    ).toHaveLength(1);
  });

  it('refunds a return once when two admins refund it at the same moment', async () => {
    const other = await signUpAdmin(t);
    const { buyer, addressId } = await buyerWithAddress();
    await addToCart(t, buyer, (await createProduct(t, seller, categoryId)).id);
    const order = await checkout(t, buyer, addressId);
    await deliver(t, seller, order.id);
    await ok(
      call(t, 'patch', `/orders/${order.id}/record-cod`, {
        token: seller.token,
      }),
    );
    const ret = await ok<{ id: number }>(
      call(t, 'post', '/returns', {
        token: buyer.token,
        body: { orderId: order.id, reason: 'Arrived with a crack.' },
      }),
      201,
    );
    await ok(
      call(t, 'patch', `/returns/${ret.id}/inspect`, {
        token: admin.token,
        body: { resaleFit: true },
      }),
    );

    const refund = (who: Actor) =>
      call(t, 'patch', `/returns/${ret.id}/refund`, {
        token: who.token,
        body: { amount: 500 },
      });
    const responses = await Promise.all([refund(admin), refund(other)]);
    expect(statuses(responses)[0]).toBe(200);
    const loser = responses.find((r) => r.status !== 200)!;
    expect(['REFUND_EXISTS', 'RETURN_STATUS_INVALID']).toContain(
      (loser.body as { code: string }).code,
    );
    expect(await t.db.getRepository(Refund).countBy({ returnId: ret.id })).toBe(
      1,
    );
  });
});
