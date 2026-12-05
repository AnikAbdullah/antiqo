import request from 'supertest';
import type { Response, Test } from 'supertest';
import { UserRole } from '../../src/common/enums/user-role.enum';
import { User } from '../../src/users/entities/user.entity';
import type { TestApp } from './test-app';

export const PASSWORD = 'Password123!';

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

export interface CallOptions {
  token?: string;
  body?: unknown;
  headers?: Record<string, string>;
}

export interface ErrorBody {
  success: false;
  statusCode: number;
  code: string;
  message: string | string[];
  errors?: { field: string; messages: string[] }[];
  path: string;
  requestId: string;
}

// A request to /v1<path>. Await it for the raw response, or pass it to
// ok() / fails() below.
export function call(
  t: TestApp,
  method: Method,
  path: string,
  { token, body, headers = {} }: CallOptions = {},
): Test {
  let req = request(t.http)[method](`/v1${path}`);
  if (token) {
    req = req.set('Authorization', `Bearer ${token}`);
  }
  for (const [name, value] of Object.entries(headers)) {
    req = req.set(name, value);
  }
  return body === undefined ? req : req.send(body as object);
}

function describe(res: Response) {
  return `${res.status} ${JSON.stringify(res.body).slice(0, 400)}`;
}

// Expects a 2xx (or the given status) and returns `data` from the envelope.
export async function ok<T = unknown>(req: Test, status?: number): Promise<T> {
  const res = await req;
  const good = status ? res.status === status : res.status < 300;
  if (!good) {
    throw new Error(`Expected ${status ?? '2xx'}, got ${describe(res)}`);
  }
  return (res.body as { data: T }).data;
}

// Expects an error with this status and code; returns the error body.
export async function fails(
  req: Test,
  status: number,
  code?: string,
): Promise<ErrorBody> {
  const res = await req;
  const body = res.body as ErrorBody;
  if (res.status !== status || (code && body.code !== code)) {
    throw new Error(
      `Expected ${status}${code ? ` ${code}` : ''}, got ${describe(res)}`,
    );
  }
  return body;
}

export function idempotencyKey(): Record<string, string> {
  return { 'Idempotency-Key': `e2e-${Math.random().toString(36).slice(2)}` };
}

// ---------- people

export interface Actor {
  id: number;
  name: string;
  email: string;
  token: string;
  refreshToken: string;
}

let people = 0;

export async function login(
  t: TestApp,
  email: string,
  password = PASSWORD,
): Promise<{ token: string; refreshToken: string }> {
  const session = await ok<{ accessToken: string; refreshToken: string }>(
    call(t, 'post', '/auth/login', { body: { email, password } }),
  );
  return { token: session.accessToken, refreshToken: session.refreshToken };
}

// Signs up through the API and, unless told otherwise, verifies the email
// with the token from the verification email.
export async function signUp(
  t: TestApp,
  label = 'buyer',
  { verified = true } = {},
): Promise<Actor> {
  const n = ++people;
  const name = `${label[0].toUpperCase()}${label.slice(1)} ${n}`;
  const email = `${label}.${n}@e2e.test`;
  const session = await ok<{ accessToken: string; refreshToken: string }>(
    call(t, 'post', '/auth/register', {
      body: { name, email, password: PASSWORD },
    }),
    201,
  );
  const token = session.accessToken;
  const me = await ok<{ id: number }>(call(t, 'get', '/auth/me', { token }));
  if (verified) {
    await ok(call(t, 'post', '/users/me/email/verify-request', { token }));
    await ok(
      call(t, 'post', '/users/email/verify', {
        body: { token: t.mail.tokenFor(email, 'verify-email') },
      }),
    );
  }
  return { id: me.id, name, email, token, refreshToken: session.refreshToken };
}

// The first admin is made the way `npm run create-admin` makes one: an
// existing account promoted in the database. It then signs in again.
export async function signUpAdmin(t: TestApp): Promise<Actor> {
  const person = await signUp(t, 'admin');
  const users = t.db.getRepository(User);
  const user = await users.findOneByOrFail({ id: person.id });
  await users.update(
    { id: person.id },
    { role: UserRole.ADMIN, tokenVersion: user.tokenVersion + 1 },
  );
  return { ...person, ...(await login(t, person.email)) };
}

export interface Seller extends Actor {
  shopId: number;
}

// register -> apply for a shop -> an admin approves it (the account becomes
// a seller).
export async function signUpSeller(t: TestApp, admin: Actor): Promise<Seller> {
  const person = await signUp(t, 'seller');
  const shop = await ok<{ id: number }>(
    call(t, 'post', '/shops/apply', {
      token: person.token,
      body: { name: `${person.name}'s Antiques`, description: 'Old things' },
    }),
    201,
  );
  await ok(
    call(t, 'patch', `/shops/${shop.id}/approve`, { token: admin.token }),
  );
  return { ...person, shopId: shop.id };
}

// ---------- things

let names = 0;

export async function createCategory(t: TestApp, admin: Actor) {
  return ok<{ id: number; slug: string }>(
    call(t, 'post', '/categories', {
      token: admin.token,
      body: { name: `Category ${++names}` },
    }),
    201,
  );
}

export interface ProductRow {
  id: number;
  title: string;
  price: string;
  stock: number;
  shopId: number;
  status: string;
}

export async function createProduct(
  t: TestApp,
  seller: Actor,
  categoryId: number,
  details: Record<string, unknown> = {},
) {
  return ok<ProductRow>(
    call(t, 'post', '/products', {
      token: seller.token,
      body: {
        categoryId,
        title: `Teak Chair ${++names}`,
        price: 1000,
        stock: 5,
        condition: 'good',
        ...details,
      },
    }),
    201,
  );
}

export async function addAddress(t: TestApp, buyer: Actor) {
  return ok<{ id: number }>(
    call(t, 'post', '/addresses', {
      token: buyer.token,
      body: {
        recipientName: buyer.name,
        phone: '01712345678',
        line1: 'House 1, Road 2',
        city: 'Dhaka',
        postalCode: '1205',
      },
    }),
    201,
  );
}

export async function addToCart(
  t: TestApp,
  buyer: Actor,
  productId: number,
  quantity = 1,
) {
  return ok(
    call(t, 'post', '/cart', {
      token: buyer.token,
      body: { productId, quantity },
    }),
    201,
  );
}

export interface PlacedOrder {
  id: number;
  status: string;
  paymentStatus: string;
  total: string;
  payment?: { tranId: string; gatewayUrl: string } | null;
}

export async function checkout(
  t: TestApp,
  buyer: Actor,
  addressId: number,
  paymentMethod: 'cod' | 'online' = 'cod',
) {
  return ok<PlacedOrder>(
    call(t, 'post', '/orders/checkout', {
      token: buyer.token,
      body: { addressId, paymentMethod },
      headers: idempotencyKey(),
    }),
    201,
  );
}

// pending -> confirmed -> shipped -> delivered, as the seller.
export async function deliver(t: TestApp, seller: Actor, orderId: number) {
  for (const step of ['confirm', 'ship', 'deliver']) {
    await ok(
      call(t, 'patch', `/orders/${orderId}/${step}`, { token: seller.token }),
    );
  }
}

// Polls until check() returns something truthy (for work done by queue
// workers in the background).
export async function eventually<T>(
  check: () => Promise<T>,
  timeoutMs = 10_000,
): Promise<NonNullable<T>> {
  const until = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value) {
      return value;
    }
    if (Date.now() > until) {
      throw new Error('Timed out waiting for a background job.');
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
