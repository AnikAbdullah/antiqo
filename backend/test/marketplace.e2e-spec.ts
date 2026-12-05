import request from 'supertest';
import {
  Actor,
  addAddress,
  addToCart,
  call,
  checkout,
  createCategory,
  createProduct,
  deliver,
  fails,
  ok,
  Seller,
  signUp,
  signUpAdmin,
  signUpSeller,
} from './support/api';
import { startApp, TestApp } from './support/test-app';

interface OrderDetail {
  id: number;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  total: string;
  items: { productId: number; quantity: number; unitPrice: string }[];
  payments: { status: string; tranId: string }[];
  refunds: { status: string; method: string; amountPaisa: number }[];
}

interface ReturnRow {
  id: number;
  status: string;
  refundAmount: string | null;
}

// The whole marketplace through the HTTP API, on a real database: an account
// becomes a seller, lists an item, a buyer orders and pays for it, the seller
// delivers it, and the buyer returns it for a refund.
describe('Marketplace flow (e2e)', () => {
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

  const stockOf = async (productId: number) =>
    (await ok<{ stock: number }>(call(t, 'get', `/products/${productId}`)))
      .stock;
  const orderOf = (buyer: Actor, id: number) =>
    ok<OrderDetail>(call(t, 'get', `/orders/${id}`, { token: buyer.token }));

  it('turns an approved applicant into a seller with an open shop', async () => {
    const me = await ok<{ role: string }>(
      call(t, 'get', '/auth/me', { token: seller.token }),
    );
    expect(me.role).toBe('seller');
    const shop = await ok<{ approvalStatus: string }>(
      call(t, 'get', '/shops/me', { token: seller.token }),
    );
    expect(shop.approvalStatus).toBe('approved');
    await ok(call(t, 'get', `/shops/${seller.shopId}`));
  });

  it('runs an online order from cart to a refunded return', async () => {
    const product = await createProduct(t, seller, categoryId, {
      price: 1500,
      stock: 3,
    });
    const buyer = await signUp(t, 'buyer');
    const address = await addAddress(t, buyer);

    await addToCart(t, buyer, product.id, 2);
    const cart = await ok<{ itemsTotal: string }>(
      call(t, 'get', '/cart', { token: buyer.token }),
    );
    expect(cart.itemsTotal).toBe('3000.00');

    // Checkout reserves the stock and opens a gateway session.
    const placed = await checkout(t, buyer, address.id, 'online');
    expect(placed).toMatchObject({
      status: 'awaiting_payment',
      paymentStatus: 'unpaid',
      total: '3060.00',
    });
    expect(placed.payment?.gatewayUrl).toContain(placed.payment?.tranId);
    expect(await stockOf(product.id)).toBe(1);
    const emptied = await ok<{ items: unknown[] }>(
      call(t, 'get', '/cart', { token: buyer.token }),
    );
    expect(emptied.items).toHaveLength(0);
    // An unpaid order is not the seller's business yet.
    await fails(
      call(t, 'get', `/seller/orders/${placed.id}`, { token: seller.token }),
      404,
    );

    // The buyer pays on the gateway and is sent back to our success URL.
    const fields = t.gateway.pay(placed.payment!.tranId);
    const back = await request(t.http)
      .post('/v1/payments/sslcommerz/success')
      .type('form')
      .send(fields)
      .expect(200);
    expect(back.text).toContain(`Order #${placed.id}`);

    const paid = await orderOf(buyer, placed.id);
    expect(paid).toMatchObject({ status: 'pending', paymentStatus: 'paid' });
    expect(paid.payments.map((p) => p.status)).toEqual(['succeeded']);
    expect(t.mail.to(buyer.email, 'order-confirmation')).toHaveLength(1);
    const sellerNews = await ok<{ type: string }[]>(
      call(t, 'get', '/notifications', { token: seller.token }),
    );
    expect(sellerNews.map((n) => n.type)).toContain('order.placed');

    await deliver(t, seller, placed.id);
    expect((await orderOf(buyer, placed.id)).status).toBe('delivered');

    // Return: requested by the buyer, inspected and refunded by an admin.
    const requested = await ok<ReturnRow>(
      call(t, 'post', '/returns', {
        token: buyer.token,
        body: { orderId: placed.id, reason: 'The leg wobbles.' },
      }),
      201,
    );
    expect(requested.status).toBe('requested');
    await ok(
      call(t, 'patch', `/returns/${requested.id}/inspect`, {
        token: admin.token,
        body: { resaleFit: true },
      }),
    );
    const refunded = await ok<ReturnRow>(
      call(t, 'patch', `/returns/${requested.id}/refund`, {
        token: admin.token,
        body: { amount: 3060 },
      }),
    );
    expect(refunded).toMatchObject({
      status: 'refunded',
      refundAmount: '3060.00',
    });

    // The money went back through the gateway, against the original charge.
    expect(t.gateway.refunds).toEqual([
      expect.objectContaining({ amountPaisa: 306000, bankTranId: 'BANK-1' }),
    ]);
    const closed = await orderOf(buyer, placed.id);
    expect(closed.paymentStatus).toBe('refunded');
    expect(closed.refunds).toEqual([
      expect.objectContaining({ status: 'succeeded', method: 'gateway' }),
    ]);
    // Fit for resale, so the items are back on sale.
    expect(await stockOf(product.id)).toBe(3);
    expect(
      t.mail.to(buyer.email, 'return-update').map((m) => m.status),
    ).toEqual(['inspected', 'refunded']);
  });

  it('runs a cash-on-delivery order to a partial manual refund', async () => {
    const product = await createProduct(t, seller, categoryId, {
      price: 800,
      stock: 2,
    });
    const buyer = await signUp(t, 'buyer');
    const address = await addAddress(t, buyer);
    await addToCart(t, buyer, product.id, 1);

    const placed = await checkout(t, buyer, address.id);
    expect(placed).toMatchObject({
      status: 'pending',
      paymentMethod: 'cod',
      paymentStatus: 'cod_pending',
      total: '860.00',
    });
    await deliver(t, seller, placed.id);
    const collected = await ok<{
      paymentStatus: string;
      commission: string;
      sellerEarnings: string;
    }>(
      call(t, 'patch', `/orders/${placed.id}/record-cod`, {
        token: seller.token,
      }),
    );
    // 10% commission on the items, not on the delivery fee.
    expect(collected).toMatchObject({
      paymentStatus: 'cod_collected',
      commission: '80.00',
      sellerEarnings: '720.00',
    });

    const requested = await ok<ReturnRow>(
      call(t, 'post', '/returns', {
        token: buyer.token,
        body: { orderId: placed.id, reason: 'Scratched.' },
      }),
      201,
    );
    await ok(
      call(t, 'patch', `/returns/${requested.id}/inspect`, {
        token: admin.token,
        body: { resaleFit: false },
      }),
    );
    await ok(
      call(t, 'patch', `/returns/${requested.id}/refund`, {
        token: admin.token,
        body: { amount: 500 },
      }),
    );

    const closed = await orderOf(buyer, placed.id);
    expect(closed.paymentStatus).toBe('refunded');
    expect(closed.refunds).toEqual([
      expect.objectContaining({
        method: 'manual',
        status: 'succeeded',
        amountPaisa: 50000,
      }),
    ]);
    expect(t.gateway.refunds).toHaveLength(1); // only the online one above
    // Not fit for resale: the stock stays down.
    expect(await stockOf(product.id)).toBe(1);
  });
});
