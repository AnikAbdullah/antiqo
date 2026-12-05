import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { refusal } from '../test/unit/errors';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { QueueHealthService } from './queue/queue-health.service';
import { ShutdownState } from './shutdown-state';

describe('AppController', () => {
  let appController: AppController;
  let databaseUp: boolean;
  let queueUp: boolean;
  let shutdown: ShutdownState;

  beforeEach(async () => {
    databaseUp = true;
    queueUp = true;
    shutdown = new ShutdownState();
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        {
          provide: getDataSourceToken(),
          useValue: {
            query: () =>
              databaseUp
                ? Promise.resolve([{ '?column?': 1 }])
                : Promise.reject(new Error('connection refused')),
          },
        },
        { provide: ShutdownState, useValue: shutdown },
        {
          provide: QueueHealthService,
          useValue: { isUp: () => Promise.resolve(queueUp) },
        },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('describes the API on the root route', () => {
    expect(appController.getHello()).toContain('Antiqo API is running');
  });

  it('reports readiness with status, uptime and timestamp', async () => {
    const health = await appController.getReadiness();
    expect(health).toMatchObject({
      status: 'ok',
      database: 'up',
      queue: 'up',
    });
    expect(health.uptime).toBeGreaterThanOrEqual(0);
    expect(Number.isNaN(Date.parse(health.timestamp))).toBe(false);
  });

  it('is degraded without Redis and down without the database', async () => {
    queueUp = false;
    await expect(appController.getReadiness()).resolves.toMatchObject({
      status: 'degraded',
      queue: 'down',
    });
    databaseUp = false;
    await expect(refusal(appController.getReadiness())).resolves.toBe(
      '503 DATABASE_DOWN',
    );
  });

  it('stops being ready once shutdown begins, while staying alive', async () => {
    shutdown.begin();
    await expect(refusal(appController.getReadiness())).resolves.toBe(
      '503 SHUTTING_DOWN',
    );
    expect(appController.getLiveness()).toMatchObject({ status: 'ok' });
  });

  it('stays alive without the database', () => {
    databaseUp = false;
    expect(appController.getLiveness().status).toBe('ok');
  });
});
