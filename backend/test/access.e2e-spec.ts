import request from 'supertest';
import { buildSwaggerDocument } from '../src/swagger';
import {
  Actor,
  call,
  createCategory,
  createProduct,
  fails,
  idempotencyKey,
  login,
  ok,
  PASSWORD,
  Seller,
  signUp,
  signUpAdmin,
  signUpSeller,
} from './support/api';
import { startApp, TestApp } from './support/test-app';

type Role = 'buyer' | 'seller' | 'admin';
const ROLES: Role[] = ['buyer', 'seller', 'admin'];

// Who may call what. This table is the specification: the first test checks
// that the routes declare exactly these rules (so a forgotten @Roles or
// @Public fails here), the others that the guards enforce them.
const PUBLIC = [
  'GET /',
  'GET /health',
  'GET /health/ready',
  'GET /health/live',
  'POST /v1/auth/register',
  'POST /v1/auth/login',
  'POST /v1/auth/refresh',
  'POST /v1/auth/logout',
  'POST /v1/auth/password-reset/request',
  'POST /v1/auth/password-reset/confirm',
  'GET /v1/auth/providers',
  'GET /v1/auth/google',
  'GET /v1/auth/github',
  'POST /v1/auth/oauth/exchange',
  'POST /v1/users/email/verify',
  'GET /v1/categories',
  'GET /v1/categories/{key}',
  'GET /v1/shops/{id}',
  'GET /v1/products',
  'GET /v1/products/{id}',
  'GET /v1/products/{id}/comments',
  'GET /v1/reviews',
  'GET /v1/assistant/status',
];

const ROLE_RULES: Record<string, Role[]> = {
  'POST /v1/users': ['admin'],
  'PATCH /v1/users/{id}/suspend': ['admin'],
  'PATCH /v1/users/{id}/reactivate': ['admin'],
  'POST /v1/categories': ['admin'],
  'PATCH /v1/categories/{id}': ['admin'],
  'DELETE /v1/categories/{id}': ['admin'],
  'PATCH /v1/shops/{id}/approve': ['admin'],
  'PATCH /v1/shops/{id}/reject': ['admin'],
  'POST /v1/products': ['seller'],
  'PATCH /v1/products/{id}': ['seller'],
  'DELETE /v1/products/{id}': ['seller'],
  'PATCH /v1/products/{id}/hide': ['admin'],
  'PATCH /v1/products/{id}/restore': ['admin'],
  'POST /v1/products/{id}/images': ['seller'],
  'PATCH /v1/products/{id}/images/order': ['seller'],
  'DELETE /v1/products/{id}/images/{imageId}': ['seller'],
  'GET /v1/seller/products': ['seller'],
  'POST /v1/seller/products/ai-draft': ['seller'],
  'POST /v1/cart': ['buyer'],
  'GET /v1/cart': ['buyer'],
  'PATCH /v1/cart/{productId}': ['buyer'],
  'DELETE /v1/cart/{productId}': ['buyer'],
  'POST /v1/orders/checkout': ['buyer'],
  'GET /v1/orders': ['buyer'],
  'GET /v1/orders/{id}': ['buyer'],
  'POST /v1/orders/{id}/pay': ['buyer'],
  'PATCH /v1/orders/{id}/cancel': ['buyer'],
  'PATCH /v1/orders/{id}/confirm': ['seller'],
  'PATCH /v1/orders/{id}/reject': ['seller'],
  'PATCH /v1/orders/{id}/ship': ['seller'],
  'PATCH /v1/orders/{id}/deliver': ['seller'],
  'PATCH /v1/orders/{id}/record-cod': ['seller'],
  'GET /v1/seller/orders': ['seller'],
  'GET /v1/seller/orders/{id}': ['seller'],
  'GET /v1/admin/delivery-fee': ['admin'],
  'PATCH /v1/admin/delivery-fee': ['admin'],
  'GET /v1/admin/payments': ['admin'],
  'GET /v1/admin/refunds': ['admin'],
  'POST /v1/admin/refunds/{id}/retry': ['admin'],
  'POST /v1/offers': ['buyer'],
  'GET /v1/offers/mine': ['buyer'],
  'PATCH /v1/offers/{id}/accept': ['seller'],
  'PATCH /v1/offers/{id}/reject': ['seller'],
  'PATCH /v1/offers/{id}/use': ['buyer'],
  'GET /v1/seller/offers': ['seller'],
  'POST /v1/wishlists/{productId}': ['buyer'],
  'DELETE /v1/wishlists/{productId}': ['buyer'],
  'GET /v1/wishlists': ['buyer'],
  'POST /v1/reviews': ['buyer'],
  'PATCH /v1/reviews/{id}/moderate': ['admin'],
  'PATCH /v1/reviews/{id}/restore': ['admin'],
  'GET /v1/admin/reports': ['admin'],
  'PATCH /v1/admin/reports/{id}/resolve': ['admin'],
  'GET /v1/returns': ['admin'],
  'POST /v1/returns': ['buyer'],
  'PATCH /v1/returns/{id}/inspect': ['admin'],
  'PATCH /v1/returns/{id}/refund': ['admin'],
  'GET /v1/admin/audit-logs': ['admin'],
  'POST /v1/conversations': ['buyer'],
  'POST /v1/support/tickets': ['buyer', 'seller'],
  'PATCH /v1/support/tickets/{id}/reopen': ['buyer', 'seller'],
  'GET /v1/admin/support': ['admin'],
  'PATCH /v1/admin/support/{id}/assign': ['admin'],
  'PATCH /v1/admin/support/{id}/status': ['admin'],
  'PATCH /v1/comments/{id}/hide': ['admin', 'seller'],
  'PATCH /v1/comments/{id}/unhide': ['admin', 'seller'],
  'GET /v1/admin/dashboard': ['admin'],
  'GET /v1/admin/users': ['admin'],
  'GET /v1/admin/shops': ['admin'],
  'GET /v1/admin/orders': ['admin'],
  'GET /v1/admin/products': ['admin'],
};

const VERIFIED_EMAIL = [
  'POST /v1/shops/apply',
  'POST /v1/orders/checkout',
  'POST /v1/products/{id}/comments',
];

interface Route {
  key: string;
  method: 'get' | 'post' | 'patch' | 'put' | 'delete';
  path: string;
  public: boolean;
  roles: string[];
  verifiedEmail: boolean;
}

// Path parameters filled with an id; the guards answer before anything
// looks the id up.
const concrete = (path: string) => path.replace(/\{[^}]+\}/g, '1');

describe('Access rules (e2e)', () => {
  let t: TestApp;
  let routes: Route[];
  let tokens: Record<Role, string>;
  let admin: Actor;
  let seller: Seller;
  let buyer: Actor;

  beforeAll(async () => {
    t = await startApp();
    admin = await signUpAdmin(t);
    seller = await signUpSeller(t, admin);
    buyer = await signUp(t, 'buyer');
    tokens = { buyer: buyer.token, seller: seller.token, admin: admin.token };

    const document = buildSwaggerDocument(t.app);
    routes = Object.entries(document.paths).flatMap(([path, item]) =>
      Object.entries(item as Record<string, Record<string, unknown>>).map(
        ([method, op]) => ({
          key: `${method.toUpperCase()} ${path}`,
          method: method as Route['method'],
          path,
          public: Array.isArray(op.security) && op.security.length === 0,
          roles: (op['x-roles'] as string[] | undefined) ?? [],
          verifiedEmail: op['x-verified-email'] === true,
        }),
      ),
    );
  });

  afterAll(() => t.close());

  it('declares exactly the rules in this file', () => {
    expect(routes.length).toBeGreaterThan(100);
    expect(
      routes
        .filter((r) => r.public)
        .map((r) => r.key)
        .sort(),
    ).toEqual([...PUBLIC].sort());
    const declared = Object.fromEntries(
      routes
        .filter((r) => r.roles.length > 0)
        .map((r) => [r.key, [...r.roles].sort()]),
    );
    const expected = Object.fromEntries(
      Object.entries(ROLE_RULES).map(([key, roles]) => [
        key,
        [...roles].sort(),
      ]),
    );
    expect(declared).toEqual(expected);
    expect(
      routes
        .filter((r) => r.verifiedEmail)
        .map((r) => r.key)
        .sort(),
    ).toEqual([...VERIFIED_EMAIL].sort());
  });

  it('answers 401 UNAUTHORIZED on every other route without a valid token', async () => {
    const wrong: string[] = [];
    for (const route of routes.filter((r) => !r.public)) {
      for (const auth of [undefined, 'Bearer not-a-jwt']) {
        let req = request(t.http)[route.method](concrete(route.path));
        if (auth) {
          req = req.set('Authorization', auth);
        }
        const res = await req;
        const code = (res.body as { code?: string }).code;
        if (res.status !== 401 || code !== 'UNAUTHORIZED') {
          wrong.push(
            `${route.key} (${auth ? 'bad token' : 'no token'}): ${res.status} ${code}`,
          );
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('answers 403 FORBIDDEN to every role a route does not allow', async () => {
    const wrong: string[] = [];
    let checked = 0;
    for (const [key, allowed] of Object.entries(ROLE_RULES)) {
      const [method, path] = key.split(' ');
      for (const role of ROLES.filter((r) => !allowed.includes(r))) {
        const res = await request(t.http)
          [method.toLowerCase() as Route['method']](concrete(path))
          .set('Authorization', `Bearer ${tokens[role]}`);
        checked++;
        const code = (res.body as { code?: string }).code;
        if (res.status !== 403 || code !== 'FORBIDDEN') {
          wrong.push(`${key} as ${role}: ${res.status} ${code}`);
        }
      }
    }
    expect(checked).toBeGreaterThan(100);
    expect(wrong).toEqual([]);
  });

  it('asks an unverified account to verify its email first', async () => {
    const unverified = await signUp(t, 'buyer', { verified: false });
    for (const key of VERIFIED_EMAIL) {
      const [method, path] = key.split(' ');
      await fails(
        request(t.http)
          [method.toLowerCase() as Route['method']](concrete(path))
          .set('Authorization', `Bearer ${unverified.token}`)
          .set(idempotencyKey())
          .send({}),
        403,
        'EMAIL_NOT_VERIFIED',
      );
    }
  });

  it('ends old sessions when the password changes or the account is suspended', async () => {
    const person = await signUp(t, 'buyer');
    await ok(
      call(t, 'patch', '/users/me/password', {
        token: person.token,
        body: { currentPassword: PASSWORD, newPassword: 'Password456!' },
      }),
    );
    await fails(
      call(t, 'get', '/auth/me', { token: person.token }),
      401,
      'SESSION_EXPIRED',
    );

    const fresh = await login(t, person.email, 'Password456!');
    await ok(call(t, 'get', '/auth/me', { token: fresh.token }));
    await ok(
      call(t, 'patch', `/users/${person.id}/suspend`, { token: admin.token }),
    );
    await fails(call(t, 'get', '/auth/me', { token: fresh.token }), 401);
    await fails(
      call(t, 'post', '/auth/login', {
        body: { email: person.email, password: 'Password456!' },
      }),
      403,
      'ACCOUNT_SUSPENDED',
    );
  });

  describe('404 NOT_FOUND', () => {
    let product: { id: number };
    let otherBuyer: Actor;

    beforeAll(async () => {
      const category = await createCategory(t, admin);
      product = await createProduct(t, seller, category.id);
      otherBuyer = await signUp(t, 'buyer');
    });

    const MISSING = 999999;
    type Case = [
      string,
      Role | null,
      'get' | 'post' | 'patch' | 'delete',
      string,
      unknown?,
    ];
    const cases = (): Case[] => [
      ['a product', null, 'get', `/products/${MISSING}`],
      ['a shop', null, 'get', `/shops/${MISSING}`],
      ['a category', null, 'get', '/categories/no-such-category'],
      [
        'questions on a missing product',
        null,
        'get',
        `/products/${MISSING}/comments`,
      ],
      [
        'a product to edit',
        'seller',
        'patch',
        `/products/${MISSING}`,
        { price: 10 },
      ],
      ['a product to hide', 'admin', 'patch', `/products/${MISSING}/hide`],
      [
        'an image to remove',
        'seller',
        'delete',
        `/products/${product.id}/images/${MISSING}`,
      ],
      [
        'a category to rename',
        'admin',
        'patch',
        `/categories/${MISSING}`,
        { name: 'Clocks' },
      ],
      ['a shop to approve', 'admin', 'patch', `/shops/${MISSING}/approve`],
      ['a user to suspend', 'admin', 'patch', `/users/${MISSING}/suspend`],
      [
        'a product to add to the cart',
        'buyer',
        'post',
        '/cart',
        { productId: MISSING, quantity: 1 },
      ],
      ['a cart line', 'buyer', 'patch', `/cart/${MISSING}`, { quantity: 1 }],
      ['a cart line to remove', 'buyer', 'delete', `/cart/${MISSING}`],
      ['a product to wish for', 'buyer', 'post', `/wishlists/${MISSING}`],
      [
        'an address',
        'buyer',
        'patch',
        `/addresses/${MISSING}`,
        { city: 'Khulna' },
      ],
      ['an order', 'buyer', 'get', `/orders/${MISSING}`],
      ['an order to cancel', 'buyer', 'patch', `/orders/${MISSING}/cancel`],
      ['an order to pay', 'buyer', 'post', `/orders/${MISSING}/pay`],
      ['a seller order', 'seller', 'get', `/seller/orders/${MISSING}`],
      ['an order to confirm', 'seller', 'patch', `/orders/${MISSING}/confirm`],
      [
        'a product to make an offer on',
        'buyer',
        'post',
        '/offers',
        { productId: MISSING, quantity: 1, price: 10 },
      ],
      ['an offer to accept', 'seller', 'patch', `/offers/${MISSING}/accept`],
      ['an offer to use', 'buyer', 'patch', `/offers/${MISSING}/use`],
      [
        'an order to review',
        'buyer',
        'post',
        '/reviews',
        { orderId: MISSING, rating: 5, body: 'Lovely.' },
      ],
      [
        'a review to moderate',
        'admin',
        'patch',
        `/reviews/${MISSING}/moderate`,
      ],
      [
        'an order to return',
        'buyer',
        'post',
        '/returns',
        { orderId: MISSING, reason: 'It arrived broken.' },
      ],
      [
        'a return to inspect',
        'admin',
        'patch',
        `/returns/${MISSING}/inspect`,
        { resaleFit: true },
      ],
      [
        'a return to refund',
        'admin',
        'patch',
        `/returns/${MISSING}/refund`,
        { amount: 10 },
      ],
      ['a refund to retry', 'admin', 'post', `/admin/refunds/${MISSING}/retry`],
      [
        'a product to report',
        'buyer',
        'post',
        '/reports',
        { productId: MISSING, reason: 'It is a fake.' },
      ],
      [
        'a report to resolve',
        'admin',
        'patch',
        `/admin/reports/${MISSING}/resolve`,
        { outcome: 'dismissed' },
      ],
      ['a notification', 'buyer', 'patch', `/notifications/${MISSING}/read`],
      [
        'a shop to chat with',
        'buyer',
        'post',
        '/conversations',
        { shopId: MISSING, message: 'Hello' },
      ],
      ['a conversation', 'buyer', 'get', `/conversations/${MISSING}`],
      [
        'a ticket to assign',
        'admin',
        'patch',
        `/admin/support/${MISSING}/assign`,
        {},
      ],
      [
        'a product to ask about',
        'buyer',
        'post',
        `/products/${MISSING}/comments`,
        { body: 'Is it teak?' },
      ],
      [
        'a comment to edit',
        'buyer',
        'patch',
        `/comments/${MISSING}`,
        { body: 'Is it oak?' },
      ],
      [
        'a comment to report',
        'buyer',
        'post',
        `/comments/${MISSING}/report`,
        { reason: 'Spam, plainly.' },
      ],
      [
        'an assistant conversation',
        'buyer',
        'get',
        `/assistant/conversations/${MISSING}`,
      ],
    ];

    it('answers 404 for every kind of missing thing', async () => {
      const wrong: string[] = [];
      for (const [what, role, method, path, body] of cases()) {
        const res = await call(t, method, path, {
          token: role ? tokens[role] : undefined,
          body,
          headers: idempotencyKey(),
        });
        const code = (res.body as { code?: string }).code;
        if (res.status !== 404 || code !== 'NOT_FOUND') {
          wrong.push(
            `${what} (${method.toUpperCase()} ${path}): ${res.status} ${code}`,
          );
        }
      }
      expect(wrong).toEqual([]);
    });

    it("hides other people's things as missing", async () => {
      const address = await ok<{ id: number }>(
        call(t, 'post', '/addresses', {
          token: buyer.token,
          body: {
            recipientName: 'Ben',
            phone: '01712345678',
            line1: 'Road 1',
            city: 'Dhaka',
            postalCode: '1205',
          },
        }),
        201,
      );
      await fails(
        call(t, 'patch', `/addresses/${address.id}`, {
          token: otherBuyer.token,
          body: { city: 'Khulna' },
        }),
        404,
        'NOT_FOUND',
      );
      const ticket = await ok<{ id: number }>(
        call(t, 'post', '/support/tickets', {
          token: buyer.token,
          body: { subject: 'Delivery', message: 'Where is my order?' },
        }),
        201,
      );
      await fails(
        call(t, 'get', `/conversations/${ticket.id}`, {
          token: otherBuyer.token,
        }),
        404,
        'NOT_FOUND',
      );
    });
  });
});
