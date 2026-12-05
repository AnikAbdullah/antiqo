import { Test, TestingModule } from '@nestjs/testing';
import { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { configureApp } from './../src/configure-app';

interface Envelope<T> {
  success: boolean;
  message: string | string[];
  data: T;
  meta: { total: number; page: number; limit: number } | null;
}

describe('Antiqo API (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET / returns the API description in the envelope', async () => {
    const res = await request(app.getHttpServer()).get('/').expect(200);
    const body = res.body as Envelope<string>;
    expect(body.success).toBe(true);
    expect(body.data).toContain('Antiqo API is running');
  });

  it('GET /health reports ok', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    const body = res.body as Envelope<{ status: string }>;
    expect(body.data.status).toBe('ok');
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
    const body = res.body as Envelope<null>;
    expect(body.success).toBe(false);
  });

  it('invalid input is rejected with 400 and field messages', async () => {
    const res = await request(app.getHttpServer())
      .post('/v1/auth/register')
      .send({})
      .expect(400);
    const body = res.body as Envelope<null>;
    expect(Array.isArray(body.message)).toBe(true);
    expect(body.message.length).toBeGreaterThan(0);
  });
});
