import { getQueueToken } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import request from 'supertest';
import { Order } from '../src/orders/entities/order.entity';
import {
  EXPIRE_ORDER_JOB,
  PaymentsService,
} from '../src/payments/payments.service';
import { PAYMENTS_QUEUE } from '../src/queue/queues';
import {
  Actor,
  addAddress,
  addToCart,
  call,
  checkout,
  createCategory,
  createProduct,
  deliver,
  eventually,
  fails,
  ok,
  PlacedOrder,
  Seller,
  signUp,
  signUpAdmin,
  signUpSeller,
} from './support/api';
import { startApp, TestApp } from './support/test-app';

interface OrderDetail {
  status: string;
  paymentStatus: string;
  cancelledBy: string | null;
  payments: { status: string }[];
  refunds: { status: string; method: string; amountPaisa: number }[];
}

// Online payment against an in-memory gateway (test/support/fake-gateway.ts)
// that answers like SSLCommerz: the browser's redirect is never trusted, the
// validation API is.
describe('Online payments (e2e)', () => {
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

  // A buyer with one unpaid online order for 2 of a fresh product.
  async function unpaidOrder() {
    const product = await createProduct(t, seller, categoryId, {
      price: 500,
      stock: 2,
    });
    const buyer = await signUp(t, 'buyer');
    const address = await addAddress(t, buyer);
    await addToCart(t, buyer, product.id, 2);
    const order = await checkout(t, buyer, address.id, 'online');
    return {
      buyer,
      product,
      order,
      tranId: order.payment!.tranId,
    };
  }

  const detail = (buyer: Actor, order: PlacedOrder) =>
    ok<OrderDetail>(
      call(t, 'get', `/orders/${order.id}`, { token: buyer.token }),
    );
  const stockOf = async (productId: number) =>
    (await ok<{ stock: number }>(call(t, 'get', `/products/${productId}`)))
      .stock;
  const backFromGateway = (fields: Record<string, string>) =>
    request(t.http)
      .post('/v1/payments/sslcommerz/success')
      .type('form')
      .send(fields);
  const ipn = (fields: Record<string, string>) =>
    request(t.http)
      .post('/v1/payments/sslcommerz/ipn')
      .type('form')
      .send(fields);

  describe('validation', () => {
    it('counts a payment only once the gateway confirms it', async () => {
      const { buyer, order, tranId } = await unpaidOrder();
      const fields = t.gateway.pay(tranId);
      const page = await backFromGateway(fields).expect(200);
      expect(page.text).toContain('Payment received');
      expect(await detail(buyer, order)).toMatchObject({
        status: 'pending',
        paymentStatus: 'paid',
        payments: [{ status: 'succeeded' }],
      });
    });

    it('accepts the gateway’s own IPN when the buyer never comes back', async () => {
      const { buyer, order, tranId } = await unpaidOrder();
      await ok(ipn(t.gateway.pay(tranId)), 200);
      expect((await detail(buyer, order)).paymentStatus).toBe('paid');
    });

    it('lets the buyer start again after a failed or cancelled attempt', async () => {
      const { buyer, order, tranId } = await unpaidOrder();
      await request(t.http)
        .post('/v1/payments/sslcommerz/cancel')
        .type('form')
        .send({ tran_id: tranId })
        .expect(400);
      const again = await ok<{ tranId: string }>(
        call(t, 'post', `/orders/${order.id}/pay`, {
          token: buyer.token,
          headers: { 'Idempotency-Key': `pay-again-${order.id}` },
        }),
      );
      expect(again.tranId).not.toBe(tranId);
      await backFromGateway(t.gateway.pay(again.tranId)).expect(200);
      const paid = await detail(buyer, order);
      expect(paid.paymentStatus).toBe('paid');
      expect(paid.payments.map((p) => p.status)).toEqual([
        'cancelled',
        'succeeded',
      ]);
    });
  });

  describe('tampered redirects', () => {
    it('ignores a made-up validation id', async () => {
      const { buyer, order, tranId } = await unpaidOrder();
      await backFromGateway({
        tran_id: tranId,
        val_id: 'VAL-FORGED',
        status: 'VALID',
      }).expect(400);
      expect((await detail(buyer, order)).status).toBe('awaiting_payment');
    });

    it('ignores a real validation id sent for another order', async () => {
      const first = await unpaidOrder();
      const second = await unpaidOrder();
      // Pays the second order, then claims that payment for the first.
      const paidForSecond = t.gateway.pay(second.tranId);
      await backFromGateway({ ...paidForSecond, tran_id: first.tranId }).expect(
        400,
      );
      expect((await detail(first.buyer, first.order)).status).toBe(
        'awaiting_payment',
      );
      expect((await detail(second.buyer, second.order)).status).toBe(
        'awaiting_payment',
      );
    });

    it('refuses a payment for less than the order total', async () => {
      const { buyer, order, tranId } = await unpaidOrder();
      const page = await backFromGateway(
        t.gateway.pay(tranId, { amountPaisa: 100 }),
      ).expect(400);
      expect(page.text).toContain('did not match');
      const after = await detail(buyer, order);
      expect(after.status).toBe('awaiting_payment');
      expect(after.payments.map((p) => p.status)).toEqual(['failed']);
    });

    it('refuses an incomplete redirect', async () => {
      await backFromGateway({ status: 'VALID' }).expect(400);
    });
  });

  describe('duplicate notifications', () => {
    it('applies a payment once however often the gateway reports it', async () => {
      const { buyer, order, tranId } = await unpaidOrder();
      const fields = t.gateway.pay(tranId);
      await ok(ipn(fields), 200);
      await ok(ipn(fields), 200);
      await backFromGateway(fields).expect(200);
      await Promise.all([ok(ipn(fields), 200), ok(ipn(fields), 200)]);

      const paid = await detail(buyer, order);
      expect(paid.payments.map((p) => p.status)).toEqual(['succeeded']);
      expect(t.mail.to(buyer.email, 'order-confirmation')).toHaveLength(1);
      const sellerNews = await ok<{ data: { orderId: number } }[]>(
        call(t, 'get', '/notifications?limit=50', { token: seller.token }),
      );
      expect(
        sellerNews.filter((n) => n.data.orderId === order.id),
      ).toHaveLength(1);
      expect(t.gateway.refunds).toHaveLength(0);
    });
  });

  describe('expiry', () => {
    const service = () => t.app.get(PaymentsService);
    const overdue = (orderId: number, minutes = 1) =>
      t.db.getRepository(Order).update(orderId, {
        paymentDueAt: new Date(Date.now() - minutes * 60_000),
      });

    it('cancels an unpaid order when its delayed job runs and puts the stock back', async () => {
      const { buyer, product, order } = await unpaidOrder();
      expect(await stockOf(product.id)).toBe(0);

      // The checkout scheduled a job for the deadline; run it now.
      await overdue(order.id);
      const queue = t.app.get<Queue>(getQueueToken(PAYMENTS_QUEUE));
      const job = await queue.getJob(`${EXPIRE_ORDER_JOB}-${order.id}`);
      expect(job).toBeDefined();
      await job!.promote();

      const cancelled = await eventually(async () => {
        const now = await detail(buyer, order);
        return now.status === 'cancelled' ? now : null;
      });
      expect(cancelled.cancelledBy).toBe('system');
      expect(cancelled.payments.map((p) => p.status)).toEqual(['expired']);
      expect(await stockOf(product.id)).toBe(2);
      await fails(
        call(t, 'post', `/orders/${order.id}/pay`, {
          token: buyer.token,
          headers: { 'Idempotency-Key': `late-payment-${order.id}` },
        }),
        400,
        'ORDER_STATUS_INVALID',
      );
    });

    it('asks the gateway first and keeps an order the buyer did pay', async () => {
      const { buyer, order, tranId } = await unpaidOrder();
      t.gateway.pay(tranId); // paid, but neither the browser nor the IPN arrived
      await overdue(order.id);
      await expect(service().expireOrder(order.id)).resolves.toBe('paid');
      expect((await detail(buyer, order)).paymentStatus).toBe('paid');
    });

    it('waits while the gateway cannot be asked, then gives up after an hour', async () => {
      const { buyer, order } = await unpaidOrder();
      t.gateway.lookupFails = true;
      try {
        await overdue(order.id);
        await expect(service().expireOrder(order.id)).resolves.toBe('retry');
        expect((await detail(buyer, order)).status).toBe('awaiting_payment');
        await overdue(order.id, 61);
        await expect(service().expireOrder(order.id)).resolves.toBe('expired');
        expect((await detail(buyer, order)).status).toBe('cancelled');
      } finally {
        t.gateway.lookupFails = false;
      }
    });

    it('refunds money that arrives after the order expired', async () => {
      const { buyer, order, tranId } = await unpaidOrder();
      await overdue(order.id);
      await expect(service().expireOrder(order.id)).resolves.toBe('expired');

      const page = await backFromGateway(t.gateway.pay(tranId)).expect(400);
      expect(page.text).toContain('refunded');
      const after = await detail(buyer, order);
      expect(after.status).toBe('cancelled');
      expect(after.refunds).toEqual([
        expect.objectContaining({
          status: 'succeeded',
          method: 'gateway',
          amountPaisa: 106000,
        }),
      ]);
    });
  });

  describe('refunds', () => {
    async function paidOrder() {
      const placed = await unpaidOrder();
      await backFromGateway(t.gateway.pay(placed.tranId)).expect(200);
      return placed;
    }

    it('refunds a paid order its buyer cancels', async () => {
      const { buyer, order, product } = await paidOrder();
      const cancelled = await ok<{ status: string; paymentStatus: string }>(
        call(t, 'patch', `/orders/${order.id}/cancel`, { token: buyer.token }),
      );
      expect(cancelled).toMatchObject({
        status: 'cancelled',
        paymentStatus: 'refunded',
      });
      expect(await stockOf(product.id)).toBe(2);
    });

    // A delivered, paid order with an inspected return and one refund the
    // gateway refused. Returns the ids involved.
    async function refusedReturnRefund() {
      const { buyer, order } = await paidOrder();
      await deliver(t, seller, order.id);
      const ret = await ok<{ id: number }>(
        call(t, 'post', '/returns', {
          token: buyer.token,
          body: { orderId: order.id, reason: 'Not as described.' },
        }),
        201,
      );
      await ok(
        call(t, 'patch', `/returns/${ret.id}/inspect`, {
          token: admin.token,
          body: { resaleFit: false },
        }),
      );
      t.gateway.refuseRefunds = true;
      try {
        const refused = await fails(
          call(t, 'patch', `/returns/${ret.id}/refund`, {
            token: admin.token,
            body: { amount: 1060 },
          }),
          502,
          'GATEWAY_REFUND_FAILED',
        );
        const refundId = Number(
          /refund #(\d+)/.exec(String(refused.message))?.[1],
        );
        return { buyer, order, returnId: ret.id, refundId };
      } finally {
        t.gateway.refuseRefunds = false;
      }
    }

    it('will not retry a refund once its return was refunded another way', async () => {
      const { buyer, order, returnId, refundId } = await refusedReturnRefund();
      // The admin simply tries the return again, and this time it works.
      await ok(
        call(t, 'patch', `/returns/${returnId}/refund`, {
          token: admin.token,
          body: { amount: 1060 },
        }),
      );
      const sentBefore = t.gateway.refunds.length;
      await fails(
        call(t, 'post', `/admin/refunds/${refundId}/retry`, {
          token: admin.token,
        }),
        409,
        'REFUND_EXISTS',
      );
      expect(t.gateway.refunds).toHaveLength(sentBefore);
      const after = await detail(buyer, order);
      expect(after.refunds.map((r) => r.status).sort()).toEqual([
        'failed',
        'succeeded',
      ]);
    });

    it('closes a return once an admin retries its refused refund', async () => {
      const { buyer, order, returnId, refundId } = await refusedReturnRefund();
      await ok(
        call(t, 'post', `/admin/refunds/${refundId}/retry`, {
          token: admin.token,
        }),
      );
      const returns = await ok<
        { id: number; status: string; refundAmount: string | null }[]
      >(call(t, 'get', '/returns?limit=50', { token: admin.token }));
      expect(returns.find((r) => r.id === returnId)).toMatchObject({
        status: 'refunded',
        refundAmount: '1060.00',
      });
      expect((await detail(buyer, order)).paymentStatus).toBe('refunded');
      expect(
        t.mail.to(buyer.email, 'return-update').map((m) => m.status),
      ).toEqual(['inspected', 'refunded']);
      // And it cannot be refunded a second time.
      await fails(
        call(t, 'patch', `/returns/${returnId}/refund`, {
          token: admin.token,
          body: { amount: 1060 },
        }),
        400,
        'RETURN_STATUS_INVALID',
      );
    });
  });
});
