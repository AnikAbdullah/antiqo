import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { ShutdownState } from './../src/shutdown-state';
import { buildSwaggerDocument } from './../src/swagger';
import { startApp, TestApp } from './support/test-app';

interface Envelope<T> {
  success: boolean;
  message: string | string[];
  data: T;
  meta: { total: number; page: number; limit: number } | null;
}

interface ErrorBody {
  success: false;
  code: string;
  message: string | string[];
  errors?: { field: string; messages: string[] }[];
  requestId: string;
}

describe('Antiqo API (e2e)', () => {
  let t: TestApp;
  let app: NestExpressApplication;

  beforeAll(async () => {
    t = await startApp();
    app = t.app;
  });

  afterAll(async () => {
    await t.close();
  });

  it('GET / returns the API description in the envelope', async () => {
    const res = await request(app.getHttpServer()).get('/').expect(200);
    const body = res.body as Envelope<string>;
    expect(body.success).toBe(true);
    expect(body.data).toContain('Antiqo API is running');
  });

  it('GET /health and /health/ready report ok; /health/live answers', async () => {
    for (const path of ['/health', '/health/ready']) {
      const res = await request(app.getHttpServer()).get(path).expect(200);
      const body = res.body as Envelope<{ status: string; database: string }>;
      expect(body.data).toMatchObject({ status: 'ok', database: 'up' });
    }
    const live = await request(app.getHttpServer())
      .get('/health/live')
      .expect(200);
    expect((live.body as Envelope<{ status: string }>).data.status).toBe('ok');
  });

  it('routes live under /v1; the unversioned path is gone', async () => {
    await request(app.getHttpServer()).get('/products').expect(404);
    await request(app.getHttpServer()).get('/v1/health').expect(404);
  });

  it('GET /v1/products is public and paginated', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/products')
      .expect(200);
    const body = res.body as Envelope<unknown[]>;
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.meta).toMatchObject({ page: 1 });
  });

  it('protected routes reject a missing token with 401', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/auth/me')
      .expect(401);
    const body = res.body as ErrorBody;
    expect(body.success).toBe(false);
    expect(body.code).toBe('UNAUTHORIZED');
  });

  it('invalid input is rejected with 400 and errors by field', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/auth/register')
      .send({ email: 'not-an-email' })
      .expect(400);
    const body = res.body as ErrorBody;
    expect(body.code).toBe('VALIDATION_FAILED');
    expect(Array.isArray(body.message)).toBe(true);
    expect(body.errors?.map((e) => e.field)).toEqual(
      expect.arrayContaining(['name', 'email', 'password']),
    );
  });

  it('echoes a caller request id and puts it in error bodies', async () => {
    const res = await request(app.getHttpServer())
      .get('/v1/products/999999')
      .set('X-Request-Id', 'e2e-trace-0001')
      .expect(404);
    expect(res.headers['x-request-id']).toBe('e2e-trace-0001');
    expect((res.body as ErrorBody).requestId).toBe('e2e-trace-0001');
  });

  it('documents a success body and the error body for every route', () => {
    const document = buildSwaggerDocument(app);
    // Gateway redirects are hidden; these answer with a redirect, SSE or text.
    const noJson = [
      '/',
      '/v1/assistant/chat/stream',
      '/v1/auth/google',
      '/v1/auth/github',
    ];
    const missing: string[] = [];
    for (const [path, item] of Object.entries(document.paths)) {
      for (const [method, operation] of Object.entries(item)) {
        const op = operation as {
          responses?: Record<string, { content?: Record<string, unknown> }>;
        };
        const responses = op.responses ?? {};
        const success = Object.entries(responses).find(([status]) =>
          /^2\d\d$/.test(status),
        );
        if (!noJson.includes(path) && !success?.[1].content) {
          missing.push(`${method.toUpperCase()} ${path}`);
        }
        if (!responses['4XX'] || !responses['5XX']) {
          missing.push(`${method.toUpperCase()} ${path} (errors)`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  // Last: it leaves the app shutting down.
  it('stops being ready once shutdown begins, but stays alive', async () => {
    app.get(ShutdownState).begin();
    const res = await request(app.getHttpServer())
      .get('/health/ready')
      .expect(503);
    expect((res.body as ErrorBody).code).toBe('SHUTTING_DOWN');
    await request(app.getHttpServer()).get('/health/live').expect(200);
  });
});
