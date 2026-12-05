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
  idempotencyKey,
  ok,
  PASSWORD,
  ProductRow,
  Seller,
  signUp,
  signUpAdmin,
  signUpSeller,
} from './support/api';
import { startApp, TestApp } from './support/test-app';

// Every 409 the API gives for a request that clashes with the current state
// (the ones that need two requests racing are in concurrency.e2e-spec.ts),
// plus the rule that only what is on sale can be bought.
describe('Conflicts (e2e)', () => {
  let t: TestApp;
  let admin: Actor;
  let seller: Seller;
  let buyer: Actor;
  let categoryId: number;
  let addressId: number;

  beforeAll(async () => {
    t = await startApp();
    admin = await signUpAdmin(t);
    seller = await signUpSeller(t, admin);
    buyer = await signUp(t, 'buyer');
    categoryId = (await createCategory(t, admin)).id;
    addressId = (await addAddress(t, buyer)).id;
  });

  afterAll(() => t.close());

  const product = (details: Record<string, unknown> = {}) =>
    createProduct(t, seller, categoryId, details);

  // A delivered cash order of one item, for reviews and returns.
  async function deliveredOrder(customer: Actor = buyer) {
    const item = await product();
    const address =
      customer === buyer ? addressId : (await addAddress(t, customer)).id;
    await addToCart(t, customer, item.id);
    const order = await checkout(t, customer, address);
    await deliver(t, seller, order.id);
    return order;
  }

  describe('accounts', () => {
    it('EMAIL_TAKEN for a second sign-up or account with the same email', async () => {
      const body = { name: 'Again', email: buyer.email, password: PASSWORD };
      await fails(
        call(t, 'post', '/auth/register', { body }),
        409,
        'EMAIL_TAKEN',
      );
      await fails(
        call(t, 'post', '/users', {
          token: admin.token,
          body: { ...body, role: 'seller' },
        }),
        409,
        'EMAIL_TAKEN',
      );
    });

    it('UNFINISHED_BUSINESS when deleting an account with an order in progress', async () => {
      const customer = await signUp(t, 'buyer');
      const address = await addAddress(t, customer);
      await addToCart(t, customer, (await product()).id);
      await checkout(t, customer, address.id);
      await fails(
        call(t, 'delete', '/users/me', {
          token: customer.token,
          body: { password: PASSWORD },
        }),
        409,
        'UNFINISHED_BUSINESS',
      );
    });

    it('ACCOUNT_DELETED when suspending a deleted account', async () => {
      const leaving = await signUp(t, 'buyer');
      await ok(
        call(t, 'delete', '/users/me', {
          token: leaving.token,
          body: { password: PASSWORD },
        }),
      );
      await fails(
        call(t, 'patch', `/users/${leaving.id}/suspend`, {
          token: admin.token,
        }),
        409,
        'ACCOUNT_DELETED',
      );
    });
  });

  describe('shops', () => {
    it('SHOP_PENDING while an application is under review, SHOP_EXISTS after approval', async () => {
      const applicant = await signUp(t, 'buyer');
      const body = { name: 'Second Hand Rose' };
      const shop = await ok<{ id: number }>(
        call(t, 'post', '/shops/apply', { token: applicant.token, body }),
        201,
      );
      await fails(
        call(t, 'post', '/shops/apply', { token: applicant.token, body }),
        409,
        'SHOP_PENDING',
      );
      await ok(
        call(t, 'patch', `/shops/${shop.id}/approve`, { token: admin.token }),
      );
      await fails(
        call(t, 'post', '/shops/apply', { token: applicant.token, body }),
        409,
        'SHOP_EXISTS',
      );
    });

    it('UNFINISHED_BUSINESS when closing a shop with an order in progress', async () => {
      const busy = await signUpSeller(t, admin);
      const item = await createProduct(t, busy, categoryId);
      const customer = await signUp(t, 'buyer');
      const address = await addAddress(t, customer);
      await addToCart(t, customer, item.id);
      await checkout(t, customer, address.id);
      await fails(
        call(t, 'delete', '/shops/me', { token: busy.token }),
        409,
        'UNFINISHED_BUSINESS',
      );
    });

    it('SHOP_CLOSED for anything done to a closed shop', async () => {
      const closing = await signUpSeller(t, admin);
      await ok(call(t, 'delete', '/shops/me', { token: closing.token }));
      await fails(
        call(t, 'delete', '/shops/me', { token: closing.token }),
        409,
        'SHOP_CLOSED',
      );
      await fails(
        call(t, 'patch', '/shops/me', {
          token: closing.token,
          body: { description: 'Back soon' },
        }),
        409,
        'SHOP_CLOSED',
      );
      await fails(
        call(t, 'post', '/products', {
          token: closing.token,
          body: {
            categoryId,
            title: 'Clock',
            price: 10,
            stock: 1,
            condition: 'good',
          },
        }),
        409,
        'SHOP_CLOSED',
      );
      await fails(
        call(t, 'patch', `/shops/${closing.shopId}/approve`, {
          token: admin.token,
        }),
        409,
        'SHOP_CLOSED',
      );
    });
  });

  describe('categories and products', () => {
    it('CATEGORY_NAME_TAKEN for a duplicate name, new or renamed', async () => {
      const first = await createCategory(t, admin);
      const second = await createCategory(t, admin);
      const taken = await ok<{ name: string }>(
        call(t, 'get', `/categories/${first.slug}`),
      );
      await fails(
        call(t, 'post', '/categories', {
          token: admin.token,
          body: { name: taken.name },
        }),
        409,
        'CATEGORY_NAME_TAKEN',
      );
      await fails(
        call(t, 'patch', `/categories/${second.id}`, {
          token: admin.token,
          body: { name: taken.name },
        }),
        409,
        'CATEGORY_NAME_TAKEN',
      );
    });

    it('CATEGORY_IN_USE while products or subcategories use it', async () => {
      const withProduct = await createCategory(t, admin);
      await createProduct(t, seller, withProduct.id);
      await fails(
        call(t, 'delete', `/categories/${withProduct.id}`, {
          token: admin.token,
        }),
        409,
        'CATEGORY_IN_USE',
      );

      const parent = await createCategory(t, admin);
      await ok(
        call(t, 'post', '/categories', {
          token: admin.token,
          body: { name: 'Pocket Watches', parentId: parent.id },
        }),
        201,
      );
      await fails(
        call(t, 'delete', `/categories/${parent.id}`, { token: admin.token }),
        409,
        'CATEGORY_IN_USE',
      );

      // A deleted product keeps its category for order history.
      const history = await createCategory(t, admin);
      const gone = await createProduct(t, seller, history.id);
      await ok(
        call(t, 'delete', `/products/${gone.id}`, { token: seller.token }),
      );
      await fails(
        call(t, 'delete', `/categories/${history.id}`, { token: admin.token }),
        409,
        'CATEGORY_IN_USE',
      );
    });

    it('PRODUCT_IN_ACTIVE_ORDERS when deleting a product someone is waiting for', async () => {
      const item = await product();
      await addToCart(t, buyer, item.id);
      await checkout(t, buyer, addressId);
      await fails(
        call(t, 'delete', `/products/${item.id}`, { token: seller.token }),
        409,
        'PRODUCT_IN_ACTIVE_ORDERS',
      );
    });

    it('PRODUCT_DELETED when an admin hides or restores a deleted product', async () => {
      const item = await product();
      await ok(
        call(t, 'delete', `/products/${item.id}`, { token: seller.token }),
      );
      for (const action of ['hide', 'restore']) {
        await fails(
          call(t, 'patch', `/products/${item.id}/${action}`, {
            token: admin.token,
          }),
          409,
          'PRODUCT_DELETED',
        );
      }
    });
  });

  describe('buying', () => {
    it('OFFER_ALREADY_OPEN for a second offer on the same product', async () => {
      const item = await product({ price: 1000 });
      const body = { productId: item.id, quantity: 1, price: 800 };
      await ok(call(t, 'post', '/offers', { token: buyer.token, body }), 201);
      await fails(
        call(t, 'post', '/offers', { token: buyer.token, body }),
        409,
        'OFFER_ALREADY_OPEN',
      );
    });

    it('STOCK_INSUFFICIENT at checkout when the stock fell after carting', async () => {
      const customer = await signUp(t, 'buyer');
      const address = await addAddress(t, customer);
      const item = await product({ stock: 3 });
      await addToCart(t, customer, item.id, 3);
      await ok(
        call(t, 'patch', `/products/${item.id}`, {
          token: seller.token,
          body: { stock: 2 },
        }),
      );
      await fails(
        call(t, 'post', '/orders/checkout', {
          token: customer.token,
          body: { addressId: address.id },
          headers: idempotencyKey(),
        }),
        409,
        'STOCK_INSUFFICIENT',
      );
    });

    it('PRODUCT_UNAVAILABLE at checkout when the product was hidden after carting', async () => {
      const customer = await signUp(t, 'buyer');
      const address = await addAddress(t, customer);
      const item = await product();
      await addToCart(t, customer, item.id);
      await ok(
        call(t, 'patch', `/products/${item.id}/hide`, { token: admin.token }),
      );
      await fails(
        call(t, 'post', '/orders/checkout', {
          token: customer.token,
          body: { addressId: address.id },
          headers: idempotencyKey(),
        }),
        409,
        'PRODUCT_UNAVAILABLE',
      );
    });
  });

  describe('after delivery', () => {
    it('REVIEW_EXISTS for a second review of an order', async () => {
      const order = await deliveredOrder();
      const body = { orderId: order.id, rating: 5, body: 'Lovely chair.' };
      await ok(call(t, 'post', '/reviews', { token: buyer.token, body }), 201);
      await fails(
        call(t, 'post', '/reviews', { token: buyer.token, body }),
        409,
        'REVIEW_EXISTS',
      );
    });

    it('RETURN_EXISTS for a second return of an order', async () => {
      const order = await deliveredOrder();
      const body = { orderId: order.id, reason: 'It is cracked at the back.' };
      await ok(call(t, 'post', '/returns', { token: buyer.token, body }), 201);
      await fails(
        call(t, 'post', '/returns', { token: buyer.token, body }),
        409,
        'RETURN_EXISTS',
      );
    });
  });

  describe('reports', () => {
    it('ALREADY_REPORTED for a second report of a product or a comment', async () => {
      const item = await product();
      const body = { productId: item.id, reason: 'This is a modern copy.' };
      await ok(call(t, 'post', '/reports', { token: buyer.token, body }), 201);
      await fails(
        call(t, 'post', '/reports', { token: buyer.token, body }),
        409,
        'ALREADY_REPORTED',
      );

      const question = await ok<{ id: number }>(
        call(t, 'post', `/products/${item.id}/comments`, {
          token: seller.token,
          body: { body: 'Ask me anything about it.' },
        }),
        201,
      );
      const report = { reason: 'Advertising, not a question.' };
      await ok(
        call(t, 'post', `/comments/${question.id}/report`, {
          token: buyer.token,
          body: report,
        }),
        201,
      );
      await fails(
        call(t, 'post', `/comments/${question.id}/report`, {
          token: buyer.token,
          body: report,
        }),
        409,
        'ALREADY_REPORTED',
      );
    });

    it('REPORT_RESOLVED when resolving a report twice', async () => {
      const item = await product();
      const report = await ok<{ id: number }>(
        call(t, 'post', '/reports', {
          token: buyer.token,
          body: { productId: item.id, reason: 'Wrong era in the title.' },
        }),
        201,
      );
      const body = { outcome: 'dismissed' };
      await ok(
        call(t, 'patch', `/admin/reports/${report.id}/resolve`, {
          token: admin.token,
          body,
        }),
      );
      await fails(
        call(t, 'patch', `/admin/reports/${report.id}/resolve`, {
          token: admin.token,
          body,
        }),
        409,
        'REPORT_RESOLVED',
      );
    });
  });

  describe('only what is on sale can be bought', () => {
    let pendingSeller: Actor;
    let suspendedItem: ProductRow;

    beforeAll(async () => {
      // An account an admin made a seller, whose shop is not approved yet.
      const email = 'pending.seller@e2e.test';
      await ok(
        call(t, 'post', '/users', {
          token: admin.token,
          body: {
            name: 'Pending Seller',
            email,
            password: PASSWORD,
            role: 'seller',
          },
        }),
        201,
      );
      const session = await ok<{ accessToken: string }>(
        call(t, 'post', '/auth/login', { body: { email, password: PASSWORD } }),
      );
      pendingSeller = {
        id: 0,
        name: 'Pending Seller',
        email,
        token: session.accessToken,
        refreshToken: '',
      };
      await ok(
        call(t, 'post', '/users/me/email/verify-request', {
          token: pendingSeller.token,
        }),
      );
      await ok(
        call(t, 'post', '/users/email/verify', {
          body: { token: t.mail.tokenFor(email, 'verify-email') },
        }),
      );
      await ok(
        call(t, 'post', '/shops/apply', {
          token: pendingSeller.token,
          body: { name: 'Not Yet Open' },
        }),
        201,
      );

      const suspended = await signUpSeller(t, admin);
      suspendedItem = await createProduct(t, suspended, categoryId);
      await ok(
        call(t, 'patch', `/users/${suspended.id}/suspend`, {
          token: admin.token,
        }),
      );
    });

    it('needs an approved shop to list products', async () => {
      await fails(
        call(t, 'post', '/products', {
          token: pendingSeller.token,
          body: {
            categoryId,
            title: 'Lamp',
            price: 100,
            stock: 1,
            condition: 'good',
          },
        }),
        400,
        'SHOP_REQUIRED',
      );
    });

    it("refuses a suspended seller's products, though the id is known", async () => {
      await fails(call(t, 'get', `/products/${suspendedItem.id}`), 404);
      await fails(
        call(t, 'post', '/cart', {
          token: buyer.token,
          body: { productId: suspendedItem.id, quantity: 1 },
        }),
        400,
        'PRODUCT_UNAVAILABLE',
      );
      await fails(
        call(t, 'post', '/offers', {
          token: buyer.token,
          body: { productId: suspendedItem.id, quantity: 1, price: 10 },
        }),
        400,
        'PRODUCT_UNAVAILABLE',
      );
      await fails(
        call(t, 'post', `/wishlists/${suspendedItem.id}`, {
          token: buyer.token,
        }),
        404,
        'NOT_FOUND',
      );
    });

    it('stops a checkout when the seller is suspended after carting', async () => {
      const shady = await signUpSeller(t, admin);
      const item = await createProduct(t, shady, categoryId);
      const customer = await signUp(t, 'buyer');
      const address = await addAddress(t, customer);
      await addToCart(t, customer, item.id);
      await ok(
        call(t, 'patch', `/users/${shady.id}/suspend`, { token: admin.token }),
      );
      await fails(
        call(t, 'post', '/orders/checkout', {
          token: customer.token,
          body: { addressId: address.id },
          headers: idempotencyKey(),
        }),
        409,
        'PRODUCT_UNAVAILABLE',
      );
      await fails(
        call(t, 'patch', `/cart/${item.id}`, {
          token: customer.token,
          body: { quantity: 1 },
        }),
        400,
        'PRODUCT_UNAVAILABLE',
      );
    });
  });
});
