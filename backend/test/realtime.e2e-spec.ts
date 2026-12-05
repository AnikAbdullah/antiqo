import type { Socket } from 'socket.io-client';
import {
  Actor,
  call,
  createCategory,
  createProduct,
  ok,
  Seller,
  signUp,
  signUpAdmin,
  signUpSeller,
} from './support/api';
import {
  closeSockets,
  connect,
  connectFor,
  emit,
  next,
  refusal,
  silence,
} from './support/sockets';
import { startApp, TestApp } from './support/test-app';

interface Message {
  id: number;
  conversationId: number;
  senderId: number;
  body: string;
}

// Socket.IO chat and notifications against the running app, with real
// clients connected over WebSocket.
describe('Realtime (e2e)', () => {
  let t: TestApp;
  let admin: Actor;
  let seller: Seller;
  let buyer: Actor;
  let stranger: Actor;
  let conversationId: number;
  let buyerSocket: Socket;
  let sellerSocket: Socket;

  beforeAll(async () => {
    t = await startApp();
    admin = await signUpAdmin(t);
    seller = await signUpSeller(t, admin);
    buyer = await signUp(t, 'buyer');
    stranger = await signUp(t, 'buyer');
    const category = await createCategory(t, admin);
    const product = await createProduct(t, seller, category.id);
    const started = await ok<{ conversation: { id: number } }>(
      call(t, 'post', '/conversations', {
        token: buyer.token,
        body: { shopId: seller.shopId, productId: product.id, message: 'Hi!' },
      }),
      201,
    );
    conversationId = started.conversation.id;
    buyerSocket = await connect(t, '/chat', buyer.token);
    sellerSocket = await connect(t, '/chat', seller.token);
  });

  afterAll(async () => {
    closeSockets();
    await t.close();
  });

  it('refuses a connection without a valid token', async () => {
    for (const namespace of ['/chat', '/notifications']) {
      await expect(refusal(t, namespace)).resolves.toMatchObject({
        statusCode: 401,
        code: 'UNAUTHORIZED',
      });
      await expect(refusal(t, namespace, 'not-a-jwt')).resolves.toMatchObject({
        code: 'UNAUTHORIZED',
      });
    }
  });

  it('lets the two participants join and exchange messages', async () => {
    const joined = await emit<{ conversationId: number; online: number[] }>(
      buyerSocket,
      'conversation:join',
      { conversationId },
    );
    expect(joined).toMatchObject({ success: true, data: { conversationId } });
    const sellerJoined = await emit<{ online: number[] }>(
      sellerSocket,
      'conversation:join',
      { conversationId },
    );
    expect(sellerJoined.data?.online).toContain(buyer.id);

    const toSeller = next<Message>(sellerSocket, 'message:new');
    const sent = await emit<Message>(buyerSocket, 'message:send', {
      conversationId,
      body: 'Is it solid teak?',
    });
    expect(sent.data).toMatchObject({
      body: 'Is it solid teak?',
      senderId: buyer.id,
    });
    expect(await toSeller).toEqual(sent.data);

    const toBuyer = next<Message>(buyerSocket, 'message:new');
    const typing = next<{ userId: number; typing: boolean }>(
      buyerSocket,
      'typing',
    );
    await emit(sellerSocket, 'typing', { conversationId, typing: true });
    expect(await typing).toMatchObject({ userId: seller.id, typing: true });
    await emit(sellerSocket, 'message:send', {
      conversationId,
      body: 'Yes, solid.',
    });
    expect((await toBuyer).senderId).toBe(seller.id);

    const read = next<{ readerId: number }>(sellerSocket, 'message:read');
    await emit(buyerSocket, 'message:read', { conversationId });
    expect((await read).readerId).toBe(buyer.id);

    // The same messages are in the REST history.
    const history = await ok<Message[]>(
      call(t, 'get', `/conversations/${conversationId}/messages`, {
        token: buyer.token,
      }),
    );
    expect(history.map((m) => m.body)).toEqual(
      expect.arrayContaining(['Hi!', 'Is it solid teak?', 'Yes, solid.']),
    );
  });

  it('refuses a non-participant and keeps the room private', async () => {
    const outsider = await connect(t, '/chat', stranger.token);
    for (const event of ['conversation:join', 'message:read']) {
      await expect(
        emit(outsider, event, { conversationId }),
      ).resolves.toMatchObject({
        success: false,
        statusCode: 404,
        code: 'NOT_FOUND',
      });
    }
    await expect(
      emit(outsider, 'message:send', { conversationId, body: 'Let me in' }),
    ).resolves.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      emit(outsider, 'typing', { conversationId, typing: true }),
    ).resolves.toMatchObject({ code: 'NOT_JOINED' });

    const quiet = silence(outsider, 'message:new');
    await emit(buyerSocket, 'message:send', {
      conversationId,
      body: 'Private',
    });
    await quiet;
  });

  it('validates payloads like the REST API does', async () => {
    const tooLong = await emit(buyerSocket, 'message:send', {
      conversationId,
      body: 'x'.repeat(2001),
    });
    expect(tooLong).toMatchObject({
      success: false,
      code: 'VALIDATION_FAILED',
    });
    expect(tooLong.errors?.[0].field).toBe('body');
    await expect(
      emit(buyerSocket, 'message:send', {
        conversationId,
        body: 'hi',
        admin: true,
      }),
    ).resolves.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(
      emit(buyerSocket, 'message:send', 'hello'),
    ).resolves.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
  });

  it('pushes notifications to the user they are for, as they happen', async () => {
    const [sellerInbox, before] = await connectFor<{ count: number }>(
      t,
      '/notifications',
      seller.token,
      'notification:unread',
    );
    const strangerInbox = await connect(t, '/notifications', stranger.token);

    const notice = next<{ type: string; data: { offerId: number } }>(
      sellerInbox,
      'notification:new',
    );
    const unread = next<{ count: number }>(sellerInbox, 'notification:unread');
    const quiet = silence(strangerInbox, 'notification:new');
    const category = await createCategory(t, admin);
    const item = await createProduct(t, seller, category.id, { price: 900 });
    const offer = await ok<{ id: number }>(
      call(t, 'post', '/offers', {
        token: buyer.token,
        body: { productId: item.id, quantity: 1, price: 700 },
      }),
      201,
    );
    expect(await notice).toMatchObject({
      type: 'offer.new',
      data: { offerId: offer.id },
    });
    expect((await unread).count).toBe(before.count + 1);
    await quiet;
  });
});
