import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Server } from 'node:http';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { AI_PROVIDER } from '../../src/ai/providers/ai-provider.interface';
import { configureApp } from '../../src/configure-app';
import { MailService } from '../../src/mail/mail.service';
import { PAYMENT_PROVIDER } from '../../src/payments/providers/payment-provider.interface';
import { createDatabase, dropDatabase, withServer } from './database';
import { removeQueueKeys } from './queue-keys';
import { FakeGateway } from './fake-gateway';
import { FakeMail } from './fake-mail';
import { ScriptedAi } from './scripted-ai';

export interface TestApp {
  app: NestExpressApplication;
  http: Server;
  // Base URL of the listening server, for Socket.IO clients.
  url: string;
  db: DataSource;
  mail: FakeMail;
  gateway: FakeGateway;
  ai: ScriptedAi;
  close(): Promise<void>;
}

// The real AppModule on a database and job queues of its own. Only the
// outside world is replaced: email, the payment gateway and the AI vendor.
export async function startApp(): Promise<TestApp> {
  const template = process.env.E2E_TEMPLATE_DB;
  const database = process.env.E2E_DATABASE;
  const queuePrefix = process.env.QUEUE_PREFIX;
  if (!template || !database || !queuePrefix) {
    throw new Error(
      'Run the e2e tests with `npm run test:e2e`; its setup prepares the database.',
    );
  }
  await withServer((server) => createDatabase(server, database, template));

  const mail = new FakeMail();
  const gateway = new FakeGateway();
  const ai = new ScriptedAi();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(MailService)
    .useValue(mail)
    .overrideProvider(PAYMENT_PROVIDER)
    .useValue(gateway)
    .overrideProvider(AI_PROVIDER)
    .useValue(ai)
    .compile();
  // Quiet by default: several tests make things fail on purpose. Set
  // E2E_LOGS=1 to see the server's logs.
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    logger: process.env.E2E_LOGS ? ['log', 'warn', 'error'] : false,
  });
  configureApp(app);
  await app.listen(0, '127.0.0.1');

  return {
    app,
    http: app.getHttpServer(),
    url: await app.getUrl(),
    db: app.get(DataSource),
    mail,
    gateway,
    ai,
    async close() {
      await app.close();
      await removeQueueKeys(queuePrefix);
      await withServer((server) => dropDatabase(server, database));
    },
  };
}
