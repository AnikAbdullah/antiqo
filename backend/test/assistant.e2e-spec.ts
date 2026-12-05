import request from 'supertest';
import { AiBusyError } from '../src/ai/providers/ai-provider.interface';
import {
  Actor,
  addAddress,
  addToCart,
  call,
  checkout,
  createCategory,
  createProduct,
  fails,
  ok,
  Seller,
  signUp,
  signUpAdmin,
  signUpSeller,
} from './support/api';
import { callTool, say, toolResults } from './support/scripted-ai';
import { startApp, TestApp } from './support/test-app';

interface Reply {
  conversationId: number;
  message: {
    role: string;
    content: string;
    toolCalls: { name: string; args: Record<string, unknown> }[];
  };
}

// The assistant end to end: a scripted model (test/support/scripted-ai.ts)
// asks for tools, and the real tools run against the real database, so the
// scoping and argument checks are tested without an API key or quota.
describe('AI assistant (e2e)', () => {
  let t: TestApp;
  let admin: Actor;
  let seller: Seller;
  let buyer: Actor;
  let categoryId: number;

  beforeAll(async () => {
    t = await startApp();
    admin = await signUpAdmin(t);
    seller = await signUpSeller(t, admin);
    buyer = await signUp(t, 'buyer');
    categoryId = (await createCategory(t, admin)).id;
  });

  afterAll(() => t.close());

  afterEach(() => expect(t.ai.remaining).toBe(0));

  const ask = (who: Actor, message: string, conversationId?: number) =>
    ok<Reply>(
      call(t, 'post', '/assistant/chat', {
        token: who.token,
        body: { message, conversationId },
      }),
    );
  // What the tools answered on the model's latest round.
  const lastToolResult = () =>
    toolResults(t.ai.requests[t.ai.requests.length - 1])[0].response;

  it('is switched off without a model, and says so', async () => {
    expect(t.ai.configured).toBe(false);
    await expect(
      ok<{ enabled: boolean }>(call(t, 'get', '/assistant/status')),
    ).resolves.toMatchObject({ enabled: false });
    await fails(
      call(t, 'post', '/assistant/chat', {
        token: buyer.token,
        body: { message: 'Hello?' },
      }),
      503,
    );
  });

  it('searches only what is on sale and saves the answer', async () => {
    const lamp = await createProduct(t, seller, categoryId, {
      title: 'Brass Desk Lamp',
      price: 2500,
    });
    const hidden = await createProduct(t, seller, categoryId, {
      title: 'Brass Floor Lamp',
    });
    await ok(
      call(t, 'patch', `/products/${hidden.id}/hide`, { token: admin.token }),
    );

    t.ai.play(callTool('search_products', { query: 'brass lamp' }), (req) => {
      const found = toolResults(req)[0].response as {
        products: { title: string }[];
      };
      return say(`I found: ${found.products.map((p) => p.title).join(', ')}.`);
    });
    const reply = await ask(buyer, 'Do you have a brass lamp?');

    expect(reply.message).toMatchObject({
      role: 'assistant',
      content: 'I found: Brass Desk Lamp.',
      toolCalls: [{ name: 'search_products', args: { query: 'brass lamp' } }],
    });
    expect(lastToolResult()).toMatchObject({
      count: 1,
      products: [{ id: lamp.id, price: '2500.00' }],
    });

    const saved = await ok<{ messages: { role: string; content: string }[] }>(
      call(t, 'get', `/assistant/conversations/${reply.conversationId}`, {
        token: buyer.token,
      }),
    );
    expect(saved.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
  });

  it("only ever sees the caller's own orders", async () => {
    const other = await signUp(t, 'buyer');
    const address = await addAddress(t, other);
    await addToCart(t, other, (await createProduct(t, seller, categoryId)).id);
    const theirs = await checkout(t, other, address.id);

    // The model tries someone else's order id: it is told there is none.
    t.ai.play(callTool('get_order_status', { orderId: theirs.id }), say('ok'));
    await ask(buyer, `Where is order ${theirs.id}?`);
    expect(lastToolResult()).toEqual({
      error: `There is no order #${theirs.id} in your account.`,
    });

    // The owner gets it; the user comes from the session, never the model.
    t.ai.play(callTool('get_order_status', { orderId: theirs.id }), say('ok'));
    await ask(other, 'Where is my order?');
    expect(lastToolResult()).toMatchObject({
      id: theirs.id,
      status: 'pending',
    });

    t.ai.play(callTool('list_my_orders', { buyerId: other.id }), say('ok'));
    await ask(buyer, 'List my orders');
    expect(lastToolResult()).toMatchObject({ count: 0, orders: [] });
  });

  it('hands bad arguments back to the model to correct', async () => {
    t.ai.play(
      callTool('get_product', { productId: 'DROP TABLE products' }),
      callTool('delete_everything', {}),
      say('Sorry, I could not do that.'),
    );
    const reply = await ask(buyer, 'Do something odd');
    const [first, second] = t.ai.requests
      .slice(-2)
      .map((r) => toolResults(r)[0].response);
    expect(first).toEqual({
      error: 'productId must be a positive whole number.',
    });
    expect(second).toEqual({
      error: 'There is no tool called delete_everything.',
    });
    expect(reply.message.content).toBe('Sorry, I could not do that.');
  });

  it('keeps conversations private', async () => {
    t.ai.play(say('Hello!'));
    const reply = await ask(buyer, 'Hi');
    const other = await signUp(t, 'buyer');
    await fails(
      call(t, 'get', `/assistant/conversations/${reply.conversationId}`, {
        token: other.token,
      }),
      404,
    );
    // Refused before the model is asked.
    await fails(
      call(t, 'post', '/assistant/chat', {
        token: other.token,
        body: { message: 'Continue', conversationId: reply.conversationId },
      }),
      404,
    );
  });

  it('streams the reply as server-sent events', async () => {
    t.ai.play(
      callTool('get_policies', { topic: 'delivery' }),
      say('Delivery is ৳60.'),
    );
    const res = await request(t.http)
      .post('/v1/assistant/chat/stream')
      .set('Authorization', `Bearer ${buyer.token}`)
      .send({ message: 'How much is delivery?' })
      .buffer(true)
      .parse((response, done) => {
        let text = '';
        response.on('data', (chunk: Buffer) => (text += chunk.toString()));
        response.on('end', () => done(null, text));
      })
      .expect(200)
      .expect('Content-Type', /text\/event-stream/);
    const events = [...(res.body as string).matchAll(/^event: (\w+)$/gm)].map(
      (m) => m[1],
    );
    expect(events).toEqual(['start', 'tool', 'delta', 'done']);
    expect(res.body).toContain('Delivery is ৳60.');
  });

  it('streams a failure with the same code a REST error has', async () => {
    t.ai.play(new AiBusyError('quota'));
    const res = await request(t.http)
      .post('/v1/assistant/chat/stream')
      .set('Authorization', `Bearer ${buyer.token}`)
      .send({ message: 'Anything new?' })
      .buffer(true)
      .parse((response, done) => {
        let text = '';
        response.on('data', (chunk: Buffer) => (text += chunk.toString()));
        response.on('end', () => done(null, text));
      });
    const error = /event: error\ndata: (.*)\n/.exec(res.body as string)?.[1];
    expect(JSON.parse(error ?? '{}')).toMatchObject({
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
    });
  });

  it('drafts a listing for a seller from rough notes', async () => {
    t.ai.answerJson({
      title: 'Brass Desk Lamp, 1960s',
      description:
        'A solid brass desk lamp from the 1960s with its original shade. Works well; light wear on the base.',
      tags: ['brass', 'lamp', 'desk', 'mid-century'],
      era: '1960s',
      materials: ['brass'],
      categoryId,
    });
    const draft = await ok<{ title: string; category: { id: number } | null }>(
      call(t, 'post', '/seller/products/ai-draft', {
        token: seller.token,
        body: {
          title: 'old brass lamp',
          condition: 'good',
          notes: '60s, works',
        },
      }),
    );
    expect(draft).toMatchObject({
      title: 'Brass Desk Lamp, 1960s',
      category: { id: categoryId },
    });
  });
});
